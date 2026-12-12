import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { demoMode } from '../api.js';

const paths = {
  ticket: <><path d="M4 5h16v4a3 3 0 0 0 0 6v4H4v-4a3 3 0 0 0 0-6z"/><path d="M14 5v3m0 2v4m0 2v3"/></>,
  pin: <><path d="M20 10c0 5-8 11-8 11s-8-6-8-11a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></>,
  search: <><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></>,
  arrow: <path d="M4 12h15m-6-6 6 6-6 6"/>,
  left: <path d="m15 5-7 7 7 7"/>,
  right: <path d="m9 5 7 7-7 7"/>,
  cinema: <><path d="M3 20h18M5 20V8l7-4 7 4v12M9 20v-5h6v5"/><path d="M9 10h6"/></>,
  cube: <><path d="m12 2 9 5v10l-9 5-9-5V7l9-5Z"/><path d="m3 7 9 5 9-5m-9 5v10"/></>,
  play: <path d="m8 5 11 7-11 7z"/>,
  user: <><circle cx="12" cy="8" r="3"/><path d="M5 20a7 7 0 0 1 14 0"/></>,
};

export function Icon({ name, size = 18 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

export const money = (amount) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(amount);
export const dateLabel = (date, options = { weekday: 'short', month: 'short', day: 'numeric' }) =>
  new Intl.DateTimeFormat('en-IN', { ...options, timeZone: 'Asia/Kolkata' }).format(new Date(date + 'T00:00:00+05:30'));
export const timeLabel = (time) => {
  const [hour, minute] = time.split(':').map(Number);
  return (hour % 12 || 12) + ':' + String(minute).padStart(2, '0') + (hour < 12 ? ' AM' : ' PM');
};

function Brand() {
  return <Link className="brand" to="/" aria-label="Popcorn Time home"><span className="brand-mark"><Icon name="ticket" size={21} /></span><span>popcorn<span className="brand-accent">time</span><b>.</b></span></Link>;
}

export function Shell({ children }) {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  function submit(event) {
    event.preventDefault();
    const query = search.trim();
    navigate(query ? '/now-showing?q=' + encodeURIComponent(query) : '/now-showing');
  }
  return <>
    <a href="#main" className="skip">Skip to content</a>
    <header className="site-header">
      <div className="wrap header-inner">
        <Brand />
        <span className="location"><Icon name="pin" size={16} /> Bengaluru</span>
        <form className="search-form" role="search" onSubmit={submit}>
          <button aria-label="Search movies"><Icon name="search" size={17} /></button>
          <input type="search" aria-label="Search movies" placeholder="Search movies" value={search} onChange={(event) => setSearch(event.target.value)} />
        </form>
        <nav aria-label="Main navigation">
          <NavLink to="/now-showing">Movies</NavLink><NavLink to="/cinemas">Cinemas</NavLink>
          {demoMode ? <NavLink to="/offers">Offers</NavLink> : <NavLink to="/showtimes">Showtimes</NavLink>}
        </nav>
        {demoMode ? <Link className="bookings-link" to="/bookings"><Icon name="ticket" size={17} /> Demo Bookings</Link>
          : <a className="bookings-link" href="/demo/"><Icon name="cube" size={17} /> Demo Mode</a>}
      </div>
    </header>
    {demoMode && <div className="demo-banner"><div className="wrap">Demo mode · Simulated listings, showtimes, and tickets <a href="/live">Open live catalogue →</a></div></div>}
    <main id="main" tabIndex={-1}>{children}</main>
    <footer><div className="wrap footer-inner"><Brand /><span>{demoMode ? 'Demo tickets are for preview only.' : 'Bengaluru · Tickets are issued by the cinema operator.'}</span><div><Link to="/credits">Credits</Link>{demoMode && <Link to="/profile">Profile</Link>}</div></div></footer>
  </>;
}

export function Page({ label, title, description, children, back, className = '' }) {
  return <section className={'page wrap ' + className}>
    {back && <Link className="back-link" to={back.to}><Icon name="left" size={15} /> {back.label}</Link>}
    {label && <p className="eyebrow">{label}</p>}
    <h1>{title}</h1>
    {description && <p className="description">{description}</p>}
    {children}
  </section>;
}

export function Missing({ message = 'This page is unavailable.' }) {
  return <Page title={message}><Link className="primary" to="/">Back to home</Link></Page>;
}

export function MovieArtwork({ movie, alt = '', loading }) {
  const [failed, setFailed] = useState(false);
  if (movie.art && !failed) return <img src={movie.art.startsWith('https://') ? movie.art : '/art/' + movie.art} alt={alt} loading={loading} onError={() => setFailed(true)} />;
  return <div className="poster-unavailable"><span>{movie.title}</span><small>Poster unavailable</small></div>;
}

export function MovieCards({ movies, format = '' }) {
  return <div className="movie-grid">{movies.map((movie) => <article className="movie-card" key={movie.id}>
    <Link className="poster" to={'/movies/' + movie.id} aria-label={movie.title + ' details'}>
      <MovieArtwork movie={movie} loading="lazy" />
      <span className="rating" title={movie.rating ? 'Age certification' : 'Age certification unavailable'}>{movie.rating || 'NR'}</span>
    </Link>
    <div className="movie-card-body">
      <h3><Link to={'/movies/' + movie.id}>{movie.title}</Link></h3>
      <p>{movie.language} <span aria-hidden="true">·</span> {movie.genre}</p>
      {movie.upcoming ? <>{movie.releaseDate && <p className="release-date">Releasing {movie.releaseDate}</p>}<Link className="outline movie-action" to={'/movies/' + movie.id}>View details <Icon name="arrow" size={15} /></Link></> :
        <Link className="movie-action" to={'/showtimes/' + movie.id + (format ? '?format=' + encodeURIComponent(format) : '')} aria-label={'Book Now for ' + movie.title}>Book Now <Icon name="arrow" size={15} /></Link>}
    </div>
  </article>)}</div>;
}
