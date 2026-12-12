import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { request } from '../api.js';
import { dateLabel, Icon, money, Page } from '../components/Shared.jsx';

const languages = new Intl.DisplayNames(['en'], { type: 'language' });

function useFeed(path) {
  const [state, setState] = useState({});
  useEffect(() => {
    const controller = new AbortController();
    setState({ path });
    request(path, { signal: controller.signal }).then((result) => setState({ path, ...result })).catch((error) => {
      if (!controller.signal.aborted) setState({ path, error: error.message });
    });
    return () => controller.abort();
  }, [path]);
  return state.path === path ? state : {};
}

function Status({ feed, empty }) {
  if (feed.error) return <p className="panel muted" role="status">{feed.error}</p>;
  if (!feed.data) return <p className="muted" role="status">Loading…</p>;
  if (Array.isArray(feed.data) && !feed.data.length) return <p className="panel muted">{empty}</p>;
  return feed.lastSyncedAt && <p className="muted feed-time">Synced {new Date(feed.lastSyncedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST · {feed.source}</p>;
}

function BookingLink({ url, children }) {
  if (!url) return null;
  return <a className="primary" href={url}>{children} <Icon name="arrow" size={16} /></a>;
}

function languageName(code) {
  return /^[a-z]{2,3}$/.test(code || '') ? languages.of(code) : code || 'Language unavailable';
}

function LivePoster({ movie, className = '' }) {
  const [failed, setFailed] = useState(false);
  if (!movie.poster || failed) return <span className={'missing-poster ' + className}>{movie.title}</span>;
  return <img className={className} src={movie.poster} alt={className ? movie.title + ' poster' : ''} loading="lazy" onError={() => setFailed(true)} />;
}

function ReleaseGrid({ upcoming = false }) {
  const feed = useFeed('/movies/' + (upcoming ? 'upcoming' : 'releases'));
  const [query] = useSearchParams();
  const search = query.get('q')?.trim().toLocaleLowerCase() || '';
  const [language, setLanguage] = useState('');
  const list = feed.data ?? [];
  const options = [...new Set(list.map((movie) => movie.language).filter(Boolean))];
  const filtered = list.filter((movie) => (!language || movie.language === language) &&
    (!search || movie.title.toLocaleLowerCase().includes(search)));

  return <>
    {options.length > 0 && <div className="filter-row"><label className="format-filter">Original language
      <select value={language} onChange={(event) => setLanguage(event.target.value)}>
        <option value="">All languages</option>{options.map((code) => <option value={code} key={code}>{languageName(code)}</option>)}
      </select>
    </label></div>}
    <Status feed={feed} empty="TMDB returned no Indian releases for this period." />
    {list.length > 0 && !filtered.length && <p className="panel muted">No releases match your filters.</p>}
    <div className="movie-grid">{filtered.map((movie) => <article className="movie-card" key={movie.id}>
      <Link className="poster" to={'/movies/' + movie.id} aria-label={movie.title + ' details'}>
        <LivePoster movie={movie} />
      </Link>
      <div className="movie-card-body">
        <h3><Link to={'/movies/' + movie.id}>{movie.title}</Link></h3>
        <p>{languageName(movie.language)}{movie.releaseDate && ' · ' + dateLabel(movie.releaseDate, { day: 'numeric', month: 'short', year: 'numeric' })}</p>
        <Link className="movie-action" to={'/movies/' + movie.id}>Movie details <Icon name="arrow" size={15} /></Link>
      </div>
    </article>)}</div>
  </>;
}

export function LiveHome() {
  return <div className="wrap home">
    <section className="promotion">
      <img className="promotion-image" src="/art/cinema-banner.jpg" alt="" />
      <div className="promotion-copy"><p className="promo-kicker">Bengaluru cinema</p><h1>Make it a movie night.</h1>
        <p>Explore the Bengaluru showtimes page or try the interactive auditorium demo.</p>
        <Link className="primary" to="/showtimes">Bengaluru showtimes <Icon name="arrow" size={16} /></Link>
      </div>
    </section>
    <section className="home-section"><div className="section-head"><h2>Recent Indian releases</h2><Link to="/coming-soon" className="text-link">Upcoming releases <Icon name="arrow" size={16} /></Link></div>
      <p className="muted">Indian theatrical release dates from TMDB. Bengaluru showtimes are listed separately.</p>
      <ReleaseGrid />
    </section>
    <section className="home-section preview-banner">
      <div><span className="preview-icon"><Icon name="cube" /></span><h2>Explore the 3D auditorium</h2>
        <p>Compare seat views in a clearly labeled interactive demo.</p><a className="outline" href="/demo/#seat-preview">Open 3D demo <Icon name="arrow" size={16} /></a>
      </div><img src="/art/auditorium-preview.jpg" alt="Rendered seats in the sample auditorium" loading="lazy" />
    </section>
  </div>;
}

export function LiveMovies({ upcoming = false }) {
  return <Page title={upcoming ? 'Upcoming Indian releases' : 'Recent Indian releases'} description="Indian theatrical release dates from TMDB. Check the cinema schedule for confirmed Bengaluru screenings.">
    <ReleaseGrid key={String(upcoming)} upcoming={upcoming} />
  </Page>;
}

export function LiveMovie() {
  const { id } = useParams();
  const feed = useFeed('/movies/' + encodeURIComponent(id));
  const movie = feed.data;
  return <Page title={movie?.title || 'Movie details'} back={{ to: '/now-showing', label: 'Indian releases' }}>
    <Status feed={feed} />
    {movie && <>
      {movie.backdrop && <img className="movie-backdrop" src={movie.backdrop} alt="" />}
      <div className="film-detail panel">
        <LivePoster movie={movie} className="detail-poster" />
        <div>
          <p className="muted">{[languageName(movie.language), movie.duration && movie.duration + ' min', ...movie.genres].filter(Boolean).join(' · ')}</p>
          <p className="description">{movie.overview}</p>
          <div className="actions">
            {movie.trailer && <a href={movie.trailer} className="outline">Watch trailer</a>}
            <Link className="outline" to="/showtimes">Bengaluru showtimes</Link>
          </div>
        </div>
      </div>
    </>}
  </Page>;
}

export function LiveCinemas() {
  const { id } = useParams();
  const feed = useFeed('/cinemas' + (id ? '/' + encodeURIComponent(id) : ''));
  const venues = id ? (feed.data ? [feed.data] : []) : feed.data ?? [];
  const published = feed.scope === 'published_directory';
  return <Page title={id && feed.data ? feed.data.name : 'Bengaluru cinemas'} description={published ? 'PVR and INOX venues from the published participating-cinema directory. Live schedules require a cinema feed.' : 'Cinema listings from the configured Bengaluru provider.'}>
    <Status feed={feed} empty="No Bengaluru cinemas were returned." />
    {published && <p><a className="text-link" href={feed.sourceUrl}>Directory source <Icon name="arrow" size={16} /></a></p>}
    <div className="venue-grid">{venues.map((venue) => <article className="panel" key={venue.id}>
      {!id && <h2><Link to={'/cinemas/' + venue.id}>{venue.name}</Link></h2>}
      {venue.address && <p>{venue.address}</p>}
      {!published && <Link className="text-link space-top" to={'/showtimes?cinema=' + encodeURIComponent(venue.id)}>See showtimes <Icon name="arrow" size={16} /></Link>}
    </article>)}</div>
  </Page>;
}

export function LiveShowtimes() {
  const [query] = useSearchParams();
  const cinema = query.get('cinema');
  const [date, setDate] = useState('');
  const [language, setLanguage] = useState('');
  const [format, setFormat] = useState('');
  const params = new URLSearchParams();
  if (date) params.set('date', date);
  if (cinema) params.set('cinema', cinema);
  const feed = useFeed('/showtimes?' + params);
  const shows = feed.data ?? [];
  const filtered = shows.filter((show) => (!language || show.language === language) && (!format || show.format === format));
  const dateOptions = Array.from({ length: 5 }, (_, index) => new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(Date.now() + index * 86400000));
  const venues = new Map();
  for (const show of filtered) {
    if (!venues.has(show.cinemaName)) venues.set(show.cinemaName, []);
    venues.get(show.cinemaName).push(show);
  }
  return <Page title="Bengaluru showtimes" description="Book directly with the cinema operator. Prices and seat availability can change before checkout.">
    <div className="show-selects space-top">
      <label>Date<select value={date || dateOptions[0]} onChange={(event) => { setDate(event.target.value); setLanguage(''); setFormat(''); }}>
        {dateOptions.map((value) => <option value={value} key={value}>{dateLabel(value)}</option>)}
      </select></label>
      <label>Language<select value={language} onChange={(event) => setLanguage(event.target.value)}><option value="">All languages</option>
        {[...new Set(shows.map((show) => show.language).filter(Boolean))].map((value) => <option value={value} key={value}>{languageName(value)}</option>)}
      </select></label>
      <label>Format<select value={format} onChange={(event) => setFormat(event.target.value)}><option value="">All formats</option>
        {[...new Set(shows.map((show) => show.format).filter(Boolean))].map((value) => <option key={value}>{value}</option>)}
      </select></label>
    </div>
    <Status feed={feed} empty="No verified showtimes were returned for this date." />
    {shows.length > 0 && !filtered.length && <p className="panel muted">No showtimes match your filters.</p>}
    <div className="stack space-top">{[...venues].map(([name, sessions]) => <section className="panel" key={name}><h2>{name}</h2>
      {sessions.map((show) => <div className="show-row live-show" key={show.id}>
        <div><h3>{show.title}</h3><p>{[show.language, show.format, show.screen, show.timeLabel, show.priceMin !== null && 'From ' + money(show.priceMin)].filter(Boolean).join(' · ')}</p></div>
        <div className="actions">
          {show.seatsAvailable && <Link className="outline" to={'/showtimes/' + show.id + '/seats?date=' + show.date}>Check seats</Link>}
          <BookingLink url={show.bookingUrl}>Book on operator site</BookingLink>
        </div>
      </div>)}</section>)}</div>
  </Page>;
}

export function LiveSeats() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const [revision, setRevision] = useState(0);
  const date = params.get('date');
  const query = new URLSearchParams({ refresh: String(revision) });
  if (date) query.set('date', date);
  const feed = useFeed('/showtimes/' + encodeURIComponent(id) + '/seats?' + query);
  return <Page title="Check seat availability" description="This view can display a provider’s seat identifiers. The cinema operator confirms availability and payment.">
    <Status feed={feed} />
    {feed.data && <>
      <button className="outline" onClick={() => setRevision(revision + 1)}>Refresh availability</button>
      <div className="live-seat-map" aria-label="Seat rows in provider order">
        {feed.data.seatRows.map((row, index) => <ul className="live-seat-list" key={index}>
          {row.map((seat, column) => seat ? <li key={seat.id}>{seat.label} <span>{seat.state}</span></li>
            : <li className="aisle-gap" key={'gap-' + column} aria-hidden="true" />)}
        </ul>)}
      </div>
      {feed.data.categories.length > 0 && <ul className="live-seat-list" aria-label="Reported seat prices">
        {feed.data.categories.map((item, index) => <li key={index}>{item.label ? item.label + ' · ' : ''}{money(item.price)}</li>)}
      </ul>}
      <BookingLink url={feed.data.bookingUrl}>Continue to cinema operator</BookingLink>
    </>}
  </Page>;
}

export function LiveCredits() {
  return <Page title="Data and artwork credits">
    <p className="description">This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
    <a className="text-link" href="https://www.themoviedb.org/"><img width="70" height="50" alt="The Movie Database" src="https://www.themoviedb.org/assets/v4/logos/v2/blue_square_2-d537fb228cf3ded904ef09b136fe3fec72548ebc1fea3fbbd1ad9e36364db38b.svg" /></a>
  </Page>;
}
