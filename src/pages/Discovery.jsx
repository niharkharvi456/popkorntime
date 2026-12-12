import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { request } from '../api.js';
import { bookingDates, getMovie, isBookableMovie, isUpcomingShowtime, movies, showtimesFor } from '../data/catalog.js';
import { cinemas, getAuditorium } from '../data/theatres.js';
import { foodMenu } from '../data/food.js';
import { dateLabel, Icon, Missing, money, MovieArtwork, MovieCards, Page, timeLabel } from '../components/Shared.jsx';

const SeatPicker = lazy(() => import('../theatre/SeatPicker.jsx'));
const current = movies.filter((movie) => !movie.upcoming);
const forthcoming = movies.filter((movie) => movie.upcoming);
const languages = [...new Set(current.map((movie) => movie.language))];
const screeningFormats = ['2D', 'Premium 2D'];

const heroMovies = current.filter((movie) => movie.art);
const heroMotions = ['zoom-in', 'pan-horizontal', 'zoom-out', 'diagonal', 'pan-up'];

function PromotionCarousel() {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [visible, setVisible] = useState(false);
  const [tabVisible, setTabVisible] = useState(() => document.visibilityState === 'visible');
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [layers, setLayers] = useState([{ key: heroMovies[0]?.id, movieId: heroMovies[0]?.id, url: '/art/' + heroMovies[0]?.art, motion: heroMotions[0], leaving: false }]);
  const heroRef = useRef(null);
  const posterRefs = useRef(new Map());
  const touchStart = useRef(null);
  const transitionTimer = useRef(null);
  const slide = heroMovies[index];
  const motionByMovie = useMemo(() => heroMovies.map((_, movieIndex) => movieIndex < heroMotions.length
    ? heroMotions[movieIndex]
    : heroMotions[Math.floor(Math.random() * heroMotions.length)]), []);
  const change = (direction) => setIndex((previous) => (previous + direction + heroMovies.length) % heroMovies.length);

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.08 });
    if (heroRef.current) observer.observe(heroRef.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    const update = () => setTabVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);

  useEffect(() => {
    if (!slide) return undefined;
    const url = '/art/' + slide.art;
    let cancelled = false;
    const image = new Image();
    image.decoding = 'async';
    image.src = url;
    const ready = typeof image.decode === 'function' ? image.decode().catch(() => {}) : new Promise((resolve) => { image.onload = resolve; image.onerror = resolve; });
    ready.then(() => {
      if (cancelled) return;
      const key = `${slide.id}-${url}`;
      setLayers((previous) => {
        if (previous.some((layer) => layer.key === key && !layer.leaving)) return previous;
        return [...previous.map((layer) => ({ ...layer, leaving: true })), {
          key, movieId: slide.id, url, motion: motionByMovie[index] || heroMotions[0], leaving: false,
        }].slice(-2);
      });
      clearTimeout(transitionTimer.current);
      transitionTimer.current = setTimeout(() => setLayers((previous) => previous.filter((layer) => layer.key === key)), 1250);
    });
    return () => { cancelled = true; };
  }, [slide?.id, slide?.art, index, motionByMovie]);

  useEffect(() => {
    if (!slide || !visible || !tabVisible || !playing || reducedMotion) return undefined;
    const timer = setTimeout(() => change(1), 8000);
    return () => clearTimeout(timer);
  }, [index, visible, tabVisible, playing, reducedMotion, slide]);

  useEffect(() => {
    if (!slide) return;
    posterRefs.current.get(slide.id)?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'nearest', inline: 'nearest' });
  }, [slide?.id, reducedMotion]);

  useEffect(() => {
    const next = [1, 2].map((offset) => heroMovies[(index + offset) % heroMovies.length]);
    next.forEach((movie) => {
      if (!movie?.art) return;
      const image = new Image();
      image.fetchPriority = 'low';
      image.src = '/art/' + movie.art;
    });
  }, [index]);

  useEffect(() => () => clearTimeout(transitionTimer.current), []);

  if (!slide) return null;
  const handleKeyDown = (event) => {
    if (event.key === 'ArrowLeft') { event.preventDefault(); change(-1); }
    if (event.key === 'ArrowRight') { event.preventDefault(); change(1); }
  };
  const handleTouchEnd = (event) => {
    if (touchStart.current == null) return;
    const delta = touchStart.current - event.changedTouches[0].clientX;
    if (Math.abs(delta) > 55) change(delta > 0 ? 1 : -1);
    touchStart.current = null;
  };
  return <section className={'promotion movie-hero' + (playing && visible && tabVisible && !reducedMotion ? ' is-playing' : '')} ref={heroRef} tabIndex={0} onKeyDown={handleKeyDown} onTouchStart={(event) => { touchStart.current = event.touches[0].clientX; }} onTouchEnd={handleTouchEnd} aria-label="Now showing movies">
    <div className="hero-backgrounds" aria-hidden="true">
      {layers.map((layer) => <div key={layer.key} className={'hero-layer' + (layer.leaving ? ' leaving' : ' current')}>
        <img className="hero-background-fill" src={layer.url} alt="" />
        <img className={'hero-background motion-' + layer.motion} src={layer.url} alt="" fetchPriority={layer.movieId === heroMovies[0]?.id ? 'high' : 'auto'} />
      </div>)}
    </div>
    <div className="promotion-copy" aria-live="polite" aria-atomic="true" key={slide.id + '-copy'}>
      <p className="promo-kicker">Now showing <span>· Bengaluru</span></p>
      <h1>{slide.title}</h1><p>{slide.description || 'Discover this film in Bengaluru cinemas.'}</p>
      <div className="hero-metadata"><span>{slide.rating || 'Rating TBA'}</span><span>{slide.duration ? `${slide.duration} min` : 'Duration TBA'}</span><span>{slide.genre || 'Feature film'}</span><span>{slide.language || 'Language TBA'}</span></div>
      <div className="hero-actions">
        <Link className="primary" to={'/showtimes/' + slide.id}>Book tickets <Icon name="arrow" /></Link>
        {slide.trailer ? <a className="hero-secondary" href={slide.trailer} target="_blank" rel="noreferrer">Watch trailer</a>
          : <Link className="hero-secondary" to={'/movies/' + slide.id}>Movie details</Link>}
      </div>
    </div>
    <div className="hero-controls"><span>{index + 1} / {heroMovies.length}</span>
      <button type="button" aria-label="Previous movie" onClick={() => change(-1)}><Icon name="left" /></button>
      <button type="button" aria-label="Next movie" onClick={() => change(1)}><Icon name="right" /></button>
      <button type="button" aria-label={playing ? 'Pause slideshow' : 'Resume slideshow'} aria-pressed={!playing} onClick={() => setPlaying((value) => !value)}>{playing ? 'Pause' : 'Play'}</button>
    </div>
    <div className="hero-thumbnails" aria-label="Choose a now showing movie">
      {heroMovies.map((movie, movieIndex) => <button type="button" ref={(node) => { if (node) posterRefs.current.set(movie.id, node); else posterRefs.current.delete(movie.id); }} className={movieIndex === index ? 'hero-thumb active' : 'hero-thumb'} key={movie.id} onClick={() => setIndex(movieIndex)} aria-label={`Show ${movie.title}`} aria-pressed={movieIndex === index}>
        <img src={'/art/' + movie.art} alt="" loading={movieIndex < 3 ? 'eager' : 'lazy'} /><span>{movie.title}</span>
      </button>)}
    </div>
    <div className="hero-progress" aria-hidden="true"><span key={index} style={{ animationPlayState: playing && visible && tabVisible && !reducedMotion ? 'running' : 'paused' }} /></div>
    <p className="hero-attribution">Official movie poster artwork</p>
  </section>;
}

function SectionHead({ title, children }) {
  return <div className="section-head"><h2>{title}</h2>{children}</div>;
}

const cinemaExperiences = [
  ['4DX', 'Feel the action with moving seats and in-theatre effects.'],
  ['LASER', 'Bright, sharp picture with laser projection.'],
  ['Dolby Atmos', 'Immersive sound that moves around the auditorium.'],
  ['IMAX', 'A larger screen and powerful, precise sound.'],
  ['INSIGNIA', 'A premium, more intimate cinema experience.'],
  ['GOLD', 'Luxury seating and a premium cinema setting.'],
  ['PXL', 'A larger premium screen for a bigger view.'],
  ['PLAYHOUSE', 'A family-friendly cinema experience for kids.'],
  ['SCREENX', 'A panoramic screen that extends onto side walls.'],
  ['LUXE', 'Relaxed luxury with plush seating.'],
  ['Kiddles', 'A playful first cinema experience for children.'],
  ['ICE', 'Immersive colour and visual effects on screen.'],
];

function ExperienceCards() {
  const labels = cinemaExperiences.map(([name]) => name).join(', ');
  return <div className="experience-brand-strip"><img src="/art/pvr-experience-logo-strip.png" alt={`Cinema formats: ${labels}`} /></div>;
  /*return <div className={'experience-grid' + (compact ? ' compact' : '')}>{cinemaExperiences.map(([name, description]) =>
    <article className="experience-card" key={name}><span className={'experience-mark mark-' + name.toLowerCase().replace(/[^a-z]/g, '')} aria-label={name}>
      {name === 'Dolby Atmos' ? <><b className="dolby-symbol">◖D</b><span className="dolby-word">Dolby<small>ATMOS</small></span></> :
        name === 'INSIGNIA' ? <><small className="experience-sponsor">kotak</small><span>INSIGNIA</span></> :
          name === 'LUXE' ? <><small className="experience-sponsor">kotak</small><span>LUXE</span></> :
            name === 'PXL' ? <><span className="pxl-p">P</span><span>XL</span></> :
              name === 'PLAYHOUSE' ? <>{'PLAY'.split('').map((letter, index) => <i key={index}>{letter}</i>)}<b>HOUSE</b></> :
                name === 'Kiddles' ? <>{'Kiddles'.split('').map((letter, index) => <i key={index}>{letter}</i>)}</> : name}
    </span><p>{description}</p></article>)}</div>;*/
}

function HomeTabs() {
  return <nav className="home-tabs" aria-label="Movie sections">
    <a href="#now-showing">Now Showing</a><Link to="/coming-soon">Coming Soon</Link><Link to="/experiences">Experiences</Link><a href="#trailers">Trailers</a><Link to="/offers">Offers</Link>
  </nav>;
}

function TrailerShowcase() {
  const [language, setLanguage] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [playing, setPlaying] = useState(false);
  const trailers = movies.filter((movie) => movie.trailerVideoId && (!language || movie.language.includes(language)));
  const active = trailers.find((movie) => movie.id === selectedId) || trailers[0];
  const select = (movie) => { setSelectedId(movie.id); setPlaying(false); };
  return <section id="trailers" className="home-section trailer-section">
    <div className="section-head"><h2>Trailers</h2><label className="trailer-language"><span className="sr-only">Filter trailers by language</span><select value={language} onChange={(event) => { setLanguage(event.target.value); setSelectedId(''); setPlaying(false); }}><option value="">All Languages</option>{languages.map((item) => <option key={item} value={item}>{item}</option>)}</select></label></div>
    {!active ? <p className="panel muted">No trailers are available for this language yet.</p> : <div className="trailer-showcase">
      <div className={'trailer-feature' + (playing ? ' is-playing' : '')} style={{ backgroundImage: `linear-gradient(90deg, rgba(12,15,20,.78), rgba(12,15,20,.12)), url('/art/${active.art}')` }}>
        {playing ? <iframe className="trailer-player" src={`https://www.youtube-nocookie.com/embed/${active.trailerVideoId}?autoplay=1&rel=0`} title={`${active.title} official trailer`} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen /> : <>
          <img className="trailer-backdrop" src={`https://img.youtube.com/vi/${active.trailerVideoId}/maxresdefault.jpg`} alt="" onError={(event) => { event.currentTarget.src = `https://img.youtube.com/vi/${active.trailerVideoId}/hqdefault.jpg`; }} />
          <div className="trailer-copy"><h3>{active.title}</h3><p>{active.rating && <><strong>{active.rating}</strong><span> · </span></>}{active.releaseDate ? `Thursday, ${active.releaseDate}, ${active.year}` : `${active.genre} · ${active.year}`}</p><div className="trailer-tags">{active.genre.split(',').map((tag) => <span key={tag}>{tag.trim()}</span>)}<b>{active.language}</b></div></div>
          <button type="button" className="trailer-play" aria-label={`Play ${active.title} trailer`} onClick={() => setPlaying(true)}><Icon name="play" size={30} /></button>
        </>}
      </div>
      <div className="trailer-strip" aria-label="Choose a trailer">{trailers.map((movie) => <button type="button" className={'trailer-thumb' + (movie.id === active.id ? ' selected' : '')} key={movie.id} aria-pressed={movie.id === active.id} onClick={() => select(movie)}>
        <img src={`https://img.youtube.com/vi/${movie.trailerVideoId}/hqdefault.jpg`} alt="" onError={(event) => { event.currentTarget.src = '/art/' + movie.art; }} /><span className="thumb-play"><Icon name="play" size={16} /></span><span className="thumb-title">{movie.title}</span>
      </button>)}</div>
    </div>}
  </section>;
}

function Filters({ language, setLanguage, format, setFormat }) {
  return <div className="filter-row">
    <div className="filter-chips" aria-label="Filter by language">
      {['', ...languages].map((item) => <button type="button" key={item} className="chip" aria-pressed={language === item} onClick={() => setLanguage(item)}>{item || 'All languages'}</button>)}
    </div>
    <label className="format-filter"><span>Format</span><select value={format} onChange={(event) => setFormat(event.target.value)}><option value="">All formats</option>{screeningFormats.map((item) => <option key={item}>{item}</option>)}</select></label>
  </div>;
}

function Programme({ entries, query = '' }) {
  const [language, setLanguage] = useState('');
  const [format, setFormat] = useState('');
  const filtered = entries.filter((movie) =>
    (!language || movie.language === language) &&
    (!format || format === '2D' || movie.premium) &&
    (!query || [movie.title, movie.language, movie.genre].join(' ').toLocaleLowerCase().includes(query.toLocaleLowerCase())));
  return <><Filters {...{ language, setLanguage, format, setFormat }} />
    {filtered.length ? <MovieCards movies={filtered} format={format} /> : <p className="panel muted">No movies match these filters.</p>}
  </>;
}

function VenueCards() {
  return <div className="venue-grid venue-directory">{cinemas.map((cinema) => <Link to={'/cinemas/' + cinema.id} className="panel venue" key={cinema.id}>
    <span className="venue-icon"><Icon name="cinema" size={21} /></span>
    <div><h3>{cinema.name}</h3><p>{cinema.area}</p></div><Icon name="right" size={16} />
  </Link>)}</div>;
}

function SeatPreview({ expanded, setExpanded }) {
  const [selected, setSelected] = useState([]);
  const auditorium = cinemas[0].auditoriums[0];
  const inventory = useMemo(() => Object.fromEntries(auditorium.seats.map((seat) => [seat.id, 'available'])), [auditorium]);
  return <section id="seat-preview" className="home-section">
    <div className="preview-banner">
      <div><span className="preview-icon"><Icon name="cube" size={22} /></span><h2>See it from your seat.</h2>
        <p>Explore a 3D auditorium, pick a seat and check its first-person view.</p>
        <button className="outline" aria-expanded={expanded} aria-controls="preview-playground" onClick={() => setExpanded(!expanded)}>{expanded ? 'Close preview' : 'Try the 3D preview'} <Icon name="arrow" size={17} /></button></div>
      <img src="/art/auditorium-preview.jpg" alt="Rendered seating inside the interactive auditorium" loading="lazy" />
    </div>
    <div className="preview-playground" id="preview-playground" hidden={!expanded}>{expanded && <>
      <p className="muted">Interactive preview · Simulated auditorium</p>
      <Suspense fallback={<p role="status">Loading auditorium…</p>}><SeatPicker auditorium={auditorium} seatStates={inventory} selected={selected} onSelect={(id) => setSelected((previous) => previous.includes(id) ? [] : [id])} /></Suspense>
    </>}</div>
  </section>;
}

export function Home() {
  const [previewOpen, setPreviewOpen] = useState(() => window.location.hash === '#seat-preview');
  useEffect(() => {
    if (window.location.hash !== '#seat-preview') return;
    const frame = requestAnimationFrame(() => document.getElementById('seat-preview')?.scrollIntoView());
    return () => cancelAnimationFrame(frame);
  }, []);
  return <div className="wrap home">
    <PromotionCarousel />
    <HomeTabs />
    <section id="now-showing" className="home-section now-section">
      <SectionHead title="Now Showing"><Link className="text-link" to="/now-showing">View all movies <Icon name="arrow" size={17} /></Link></SectionHead>
      <Programme entries={current} />
    </section>
    <section className="home-section"><SectionHead title="Popular Cinemas"><Link className="text-link" to="/cinemas">All cinemas <Icon name="arrow" size={17} /></Link></SectionHead><VenueCards /></section>
    <SeatPreview expanded={previewOpen} setExpanded={setPreviewOpen} />
    <section id="experiences" className="home-section"><SectionHead title="Cinema Experiences"><Link className="text-link" to="/experiences">Explore formats <Icon name="arrow" size={17} /></Link></SectionHead><ExperienceCards compact /></section>
    <section id="coming-soon" className="home-section upcoming-section"><SectionHead title="Coming Soon"><Link className="text-link" to="/coming-soon">View lineup <Icon name="arrow" size={17} /></Link></SectionHead><MovieCards movies={forthcoming} /></section>
    <TrailerShowcase />
  </div>;
}

export function FilmList({ upcoming = false }) {
  const [params] = useSearchParams();
  const query = params.get('q')?.trim() || '';
  const entries = query ? movies : current;
  return <Page title={query ? 'Search results' : upcoming ? 'Coming Soon' : 'Now Showing'}
    description={query ? 'Results for “' + query + '”' : 'Bengaluru demo programme. Screening times and availability are simulated.'}>
    {upcoming && !query ? <MovieCards movies={forthcoming} /> : <Programme key={query} entries={entries} query={query} />}
  </Page>;
}

export function MovieDetails() {
  const { id } = useParams();
  const movie = movies.find((entry) => entry.id === id);
  if (!movie) return <Missing message="Film unavailable" />;
  return <Page className="detail-page" title={movie.title} back={{ to: movie.upcoming ? '/coming-soon' : '/now-showing', label: 'Movies' }}>
    <div className="film-detail panel"><MovieArtwork movie={movie} alt={movie.title + ' poster'} /><div>
      <div className="metadata"><span>{movie.language}</span><span>{movie.genre}</span><span>{movie.ratingSource ? <a href={movie.ratingSource} aria-label={movie.rating + ' certification source'}>{movie.rating} ↗</a> : movie.rating || 'Rating unavailable'}</span><span>{movie.year}</span></div>
      <p className="description">{movie.description}</p>
      {movie.director && <p className="muted">Directed by {movie.director}</p>}
      {movie.trailer && <a className="outline space-top" href={movie.trailer}>Official trailer <Icon name="arrow" size={15} /></a>}
      {movie.upcoming ? <p className="muted space-top">Coming soon to the demo programme.</p> : <Link className="primary space-top" to={'/showtimes/' + movie.id}>Book Now <Icon name="arrow" /></Link>}
    </div></div>
  </Page>;
}

export function Cinemas() {
  return <Page title="Cinemas in Bengaluru" description="Explore PVR and INOX locations with simulated screenings and configurable auditoriums."><VenueCards /></Page>;
}

export function CinemaDetails() {
  const { id } = useParams();
  const cinema = cinemas.find((item) => item.id === id);
  if (!cinema) return <Missing message="Cinema unavailable" />;
  return <Page title={cinema.name} description={cinema.address} back={{ to: '/cinemas', label: 'All cinemas' }}>
    <SectionHead title="Auditoriums" />
    <div className="venue-grid">{cinema.auditoriums.map((room) => <article className="panel" key={room.id}><h3>{room.screenId}</h3><p>{room.seats.length} seats · Approximate layout</p></article>)}</div>
    <h2 className="space-top">Choose a movie</h2><div className="actions space-top">{current.map((movie) => <Link className="outline" key={movie.id} to={'/showtimes/' + movie.id + '?cinema=' + cinema.id}>{movie.title} <Icon name="arrow" size={15} /></Link>)}</div>
  </Page>;
}

export function Showtimes() {
  const { id } = useParams();
  const movie = getMovie(id);
  const [query] = useSearchParams();
  const dates = bookingDates();
  const [date, setDate] = useState(dates[0]);
  const [venue, setVenue] = useState(() => cinemas.find((cinema) => cinema.id === query.get('cinema'))?.id || '');
  const [count, setCount] = useState(2);
  const [format, setFormat] = useState(() => screeningFormats.includes(query.get('format')) ? query.get('format') : '');
  if (!movie || !isBookableMovie(id)) return <Missing message="Showtimes unavailable" />;
  return <Page title={'Showtimes for ' + movie.title} back={{ to: '/movies/' + id, label: 'Movie details' }}>
    <p className="description">{movie.language} · {movie.genre} · Bengaluru demo screenings</p>
    <div className="show-filters panel">
      <div className="date-strip" aria-label="Show date">{dates.map((day, index) => <button type="button" className="chip date-chip" aria-pressed={date === day} key={day} onClick={() => setDate(day)}>{index === 0 ? 'Today' : dateLabel(day, { weekday: 'short' })}<strong>{dateLabel(day, { day: 'numeric', month: 'short' })}</strong></button>)}</div>
      <div className="show-selects">
        <label>Cinema<select value={venue} onChange={(event) => setVenue(event.target.value)}><option value="">All cinemas</option>{cinemas.map((cinema) => <option key={cinema.id} value={cinema.id}>{cinema.name}</option>)}</select></label>
        <label>Format<select value={format} onChange={(event) => setFormat(event.target.value)}><option value="">All formats</option>{screeningFormats.map((item) => <option key={item}>{item}</option>)}</select></label>
        <label>Tickets<select value={count} onChange={(event) => setCount(Number(event.target.value))}>{[1, 2, 3, 4, 5, 6].map((number) => <option key={number}>{number}</option>)}</select></label>
      </div>
    </div>
    <div className="stack">{cinemas.filter((cinema) => !venue || cinema.id === venue).map((cinema) => {
      const shows = showtimesFor(id, cinema, date).filter((show) => !format || show.format === format);
      return <article className="panel show-row" key={cinema.id}>
        <div><h2>{cinema.name}</h2><p>{cinema.area}</p></div>
        <div className="actions">{shows.length ? shows.map((show) => isUpcomingShowtime(show) ?
          <Link className="showtime" to={'/seats/' + show.id + '?tickets=' + count} key={show.id} aria-label={'Choose seats at ' + timeLabel(show.time)}><strong>{timeLabel(show.time)}</strong><span>{show.format}</span></Link> :
          <span className="showtime departed" key={show.id}><strong>{timeLabel(show.time)}</strong><span>Closed</span></span>) : <p className="muted">No screenings in this format.</p>}</div>
      </article>;
    })}</div>
  </Page>;
}

export function Offers() {
  const combos = foodMenu.filter((item) => /combo/i.test(item.name));
  return <Page title="Offers" description="No live offers are available in the demo. Browse the concession combos available during checkout.">
    <div className="venue-grid">{combos.map((item) => <article className="panel" key={item.id}><h2>{item.name}</h2><p>{item.description}</p><strong>{money(item.price)}</strong></article>)}</div>
    <Link className="primary space-top" to="/now-showing">Browse movies <Icon name="arrow" /></Link>
  </Page>;
}

export function Experiences() {
  return <Page title="Cinema Experiences" description="Choose a cinema format to make movie night your own. Available formats vary by film and location."><ExperienceCards /></Page>;
}

export function Trailers() {
  const featured = movies.filter((movie) => movie.trailer);
  return <Page title="Movie Trailers" description="Watch official trailers for films in our programme."><div className="trailer-grid">{featured.map((movie) => <article className="trailer-card panel" key={movie.id}>
    <Link className="trailer-poster" to={'/movies/' + movie.id} aria-label={movie.title + ' details'}>
      <MovieArtwork movie={movie} alt={movie.title + ' poster'} loading="lazy" />
      <span className="trailer-play-badge" aria-hidden="true"><Icon name="play" size={15} /></span>
    </Link>
    <div className="trailer-card-copy"><h2>{movie.title}</h2><p>{movie.language} &middot; {movie.genre}</p>
      <a className="outline" href={movie.trailer} target="_blank" rel="noreferrer">Watch trailer <Icon name="arrow" size={15} /></a>
    </div>
  </article>)}</div></Page>;
}

export function Credits() {
  const licenseLinks = { 'CC0 1.0': 'https://creativecommons.org/publicdomain/zero/1.0/', 'CC BY-SA 4.0': 'https://creativecommons.org/licenses/by-sa/4.0/', 'CC BY 4.0': 'https://creativecommons.org/licenses/by/4.0/', 'CC BY 3.0': 'https://creativecommons.org/licenses/by/3.0/', 'Public domain': 'https://creativecommons.org/publicdomain/mark/1.0/' };
  return <Page title="Artwork credits" description="Movie artwork is credited to its source. Promotional posters remain the property of their respective studios and distributors. The home banner is original generated artwork.">
    <ul className="credits">{movies.filter((movie) => movie.source).map((movie) => <li key={movie.id}>
      <a href={'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(movie.source)}>{movie.title} poster</a> · {movie.credit} · <a href={licenseLinks[movie.license]}>{movie.license}</a>
    </li>)}{movies.filter((movie) => movie.sourceUrl).map((movie) => <li key={movie.id}>
      <a href={movie.sourceUrl}>{movie.title} poster</a> · {movie.credit} · {movie.license === 'CC BY 4.0' ? <a href="https://creativecommons.org/licenses/by/4.0/">{movie.license}</a> : movie.license}
    </li>)}</ul>
  </Page>;
}
