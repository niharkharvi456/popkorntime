import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { readStored, request } from '../api.js';
import { dateLabel, Icon, Missing, money, MovieArtwork, Page, timeLabel } from '../components/Shared.jsx';
import { bookingDates, getMovie, getShowtime, isBookableMovie, isUpcomingShowtime } from '../data/catalog.js';
import { foodMenu } from '../data/food.js';
import { cinemas, getAuditorium } from '../data/theatres.js';
import '../theatre/theatre.css';

const SeatPicker = lazy(() => import('../theatre/SeatPicker.jsx'));
const draftKey = 'popcorn.booking';
const profileKey = 'popcorn.profile';

function context(id) {
  const show = getShowtime(id);
  if (!show) return null;
  return { show, movie: getMovie(show.movieId), cinema: cinemas.find((item) => item.id === show.cinemaId), auditorium: getAuditorium(show.auditoriumId) };
}

function ShowSummary({ info }) {
  return <p className="description">{info.movie.title} · {info.cinema.name} · {dateLabel(info.show.date)} · {timeLabel(info.show.time)}</p>;
}

function BookingSteps({ step }) {
  return <ol className="booking-steps" aria-label="Booking progress">
    {['Seats', 'Food & drinks', 'Checkout'].map((label, index) => <li key={label} aria-current={index === step ? 'step' : undefined}><span>{index + 1}</span>{label}</li>)}
  </ol>;
}

export function Seats() {
  const { id } = useParams();
  const [query] = useSearchParams();
  const count = Math.min(6, Math.max(1, Math.floor(Number(query.get('tickets')) || 2)));
  const info = context(id);
  const navigate = useNavigate();
  const stored = readStored(sessionStorage, draftKey, null);
  const activeHold = stored?.showtimeId === id && Date.parse(stored.expiresAt) > Date.now() ? stored : null;
  const validShowtime = Boolean(info && (activeHold || (isBookableMovie(info.movie.id) && bookingDates().includes(info.show.date) && isUpcomingShowtime(info.show))));
  const holdId = activeHold?.holdId;
  const [inventory, setInventory] = useState(null);
  const [selected, setSelected] = useState(() => activeHold?.seats.map((seat) => seat.id).slice(0, count) || []);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const load = useCallback(async (signal) => {
    const query = holdId ? '?holdId=' + encodeURIComponent(holdId) : '';
    const data = await request('/showtimes/' + id + '/seats' + query, { signal });
    setInventory(data.inventory);
    setSelected((previous) => previous.filter((seat) => data.inventory[seat] === 'available'));
  }, [id, holdId]);
  useEffect(() => {
    if (!validShowtime) return;
    const controller = new AbortController();
    const refresh = () => load(controller.signal).catch((failure) => {
      if (failure.name !== 'AbortError') setError(failure.message);
    });
    refresh();
    const timer = window.setInterval(refresh, 10000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [load, validShowtime]);
  if (!info) return <Missing message="Showtime unavailable" />;
  if (!validShowtime) return <Page title="This showtime is closed" back={{ to: '/showtimes/' + info.movie.id, label: 'Other showtimes' }} />;
  const entries = info.auditorium.seats.filter((seat) => selected.includes(seat.id));
  const total = entries.reduce((sum, seat) => sum + seat.price, 0);

  function toggle(seat) {
    const seatId = typeof seat === 'string' ? seat : seat.id;
    if (inventory?.[seatId] !== 'available' || saving) return;
    if (!selected.includes(seatId) && selected.length >= count) {
      setError('Deselect a seat before choosing another.');
      return;
    }
    setError('');
    setSelected((previous) => previous.includes(seatId)
      ? previous.filter((value) => value !== seatId)
      : previous.length < count ? [...previous, seatId] : previous);
  }

  async function hold() {
    if (activeHold?.seats.length === selected.length && activeHold.seats.every((seat) => selected.includes(seat.id))) {
      navigate('/food');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const data = await request('/holds', { method: 'POST', body: {
        showtimeId: id, seatIds: selected,
        ...(holdId && { holdId }),
      } });
      if (stored && stored.showtimeId !== id) request('/holds/' + stored.holdId, { method: 'DELETE' }).catch(() => {});
      sessionStorage.setItem(draftKey, JSON.stringify({ ...data, showtimeId: id, food: activeHold?.food || {} }));
      navigate('/food');
    } catch (failure) {
      setError(failure.message);
      load().catch(() => {});
    } finally {
      setSaving(false);
    }
  }

  return <Page className="seat-page" title="Choose your seats" back={{ to: '/showtimes/' + info.movie.id + '?cinema=' + info.cinema.id, label: 'Showtimes' }}>
    <BookingSteps step={0} />
    <div className="seat-workspace">
      <div>
        {error && <p role="alert" className="error panel">{error}</p>}
        {inventory ? <Suspense fallback={<p role="status">Preparing the auditorium…</p>}>
          <SeatPicker auditorium={info.auditorium} seatStates={inventory} selected={selected} onSelect={toggle} />
        </Suspense> : <p role="status" className="panel">Loading seat availability…</p>}
      </div>
      <aside className="panel seat-summary">
        <div className="seat-film"><MovieArtwork movie={info.movie} /><div><h2>{info.movie.title}</h2><p>{info.movie.language || 'Film'} · {info.show.format}</p></div></div>
        <p className="seat-venue"><strong>{info.cinema.name}</strong><br />{dateLabel(info.show.date)} · {timeLabel(info.show.time)}</p>
        <div className="seat-lines" aria-live="polite">
          <h3>{entries.length} of {count} selected</h3>
          {entries.length ? entries.map((seat) => <div key={seat.id}><span>{seat.id} · {seat.category}</span><strong>{money(seat.price)}</strong></div>) : <p>Choose {count} {count === 1 ? 'seat' : 'seats'} in the auditorium.</p>}
        </div>
        <div className="seat-total"><span>Seat total</span><strong>{money(total)}</strong></div>
        <button className="primary" disabled={entries.length !== count || saving} onClick={hold}>{saving ? 'Holding seats…' : 'Continue'} <Icon name="arrow" size={17} /></button>
        <p className="demo-note">Demo inventory · Approximate auditorium</p>
      </aside>
    </div>
  </Page>;
}

function useDraft() {
  const [draft, setDraft] = useState(() => readStored(sessionStorage, draftKey, null));
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const seconds = draft ? Math.max(0, Math.ceil((Date.parse(draft.expiresAt) - now) / 1000)) : 0;
  function update(next) {
    sessionStorage.setItem(draftKey, JSON.stringify(next));
    setDraft(next);
  }
  return { draft, update, seconds };
}

function HoldTimer({ seconds }) {
  return <p className="eyebrow">Seats held for {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</p>;
}

function Expired({ draft }) {
  const to = draft ? '/seats/' + draft.showtimeId + '?tickets=' + draft.seats.length : '/now-showing';
  return <Page title={draft ? 'Your seat hold expired' : 'Choose seats to continue'}><Link className="primary" to={to}>{draft ? 'Choose seats again' : 'Browse films'} →</Link></Page>;
}

function foodTotal(food) {
  return foodMenu.reduce((total, item) => total + item.price * (food[item.id] || 0), 0);
}

export function Food() {
  const { draft, update, seconds } = useDraft();
  if (!draft || !seconds) return <Expired draft={draft} />;
  return <Page title="Food & beverages" back={{ to: '/seats/' + draft.showtimeId + '?tickets=' + draft.seats.length, label: 'Edit seats' }}>
    <BookingSteps step={1} />
    <HoldTimer seconds={seconds} />
    <div className="venue-grid">{foodMenu.map((item) => <article className="panel" key={item.id}>
      <h2>{item.name}</h2><p>{item.description}</p>
      <div className="food-row"><strong>{money(item.price)}</strong><label>Quantity<select value={draft.food[item.id] || 0} aria-label={item.name + ' quantity'} onChange={(event) => update({ ...draft, food: { ...draft.food, [item.id]: Number(event.target.value) } })}>{Array.from({ length: 9 }, (_, index) => <option key={index}>{index}</option>)}</select></label></div>
    </article>)}</div>
    <div className="selection-bar"><strong>Subtotal · {money(draft.total + foodTotal(draft.food))}</strong><Link className="primary" to="/checkout">Continue to checkout →</Link></div>
  </Page>;
}

export function Checkout() {
  const { draft, seconds } = useDraft();
  const navigate = useNavigate();
  const profile = readStored(localStorage, profileKey, {});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (!draft || (!seconds && !busy)) return <Expired draft={draft} />;
  const info = context(draft.showtimeId);
  if (!info) return <Missing />;
  async function confirm(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const form = new FormData(event.currentTarget);
    try {
      const { booking } = await request('/bookings', { method: 'POST', body: {
        holdId: draft.holdId, name: form.get('name'), email: form.get('email'),
        food: Object.entries(draft.food).filter(([, quantity]) => quantity > 0).map(([id, quantity]) => ({ id, quantity })),
      } });
      sessionStorage.removeItem(draftKey);
      navigate('/confirmation/' + booking.reference, { replace: true });
    } catch (failure) {
      setError(failure.message);
      setBusy(false);
    }
  }
  return <Page title="Checkout" back={{ to: '/food', label: 'Food & beverages' }}>
    <BookingSteps step={2} />
    <ShowSummary info={info} /><HoldTimer seconds={seconds} />
    <div className="checkout-grid">
      <form className="panel stack" onSubmit={confirm}>
        <h2>Ticket details</h2><label>Full name<input name="name" autoComplete="name" defaultValue={profile.name} required maxLength={100} /></label>
        <label>Email<input name="email" type="email" autoComplete="email" defaultValue={profile.email} required maxLength={200} /></label>
        <p className="muted">This checkout simulates payment. Your demo ticket appears here after confirmation.</p>
        {error && <p role="alert" className="error">{error}</p>}
        <button className="primary" disabled={busy || !seconds}>{busy ? 'Confirming…' : 'Confirm demo booking'}</button>
      </form>
      <aside className="panel"><h2>Order summary</h2><dl className="price-lines"><div><dt>Seats {draft.seats.map((seat) => seat.id).join(', ')}</dt><dd>{money(draft.total)}</dd></div><div><dt>Food & beverages</dt><dd>{money(foodTotal(draft.food))}</dd></div><div><dt>Total</dt><dd>{money(draft.total + foodTotal(draft.food))}</dd></div></dl></aside>
    </div>
  </Page>;
}

function useBookingData(path) {
  const [result, setResult] = useState({});
  useEffect(() => {
    const controller = new AbortController();
    request(path, { signal: controller.signal }).then(setResult).catch((failure) => {
      if (failure.name !== 'AbortError') setResult({ error: failure.message });
    });
    return () => controller.abort();
  }, [path]);
  return result;
}

export function Ticket() {
  const { reference } = useParams();
  const { booking, error } = useBookingData('/bookings/' + encodeURIComponent(reference));
  if (error) return <Page title="Ticket unavailable"><p role="alert">{error}</p><Link className="outline" to="/bookings">My bookings</Link></Page>;
  if (!booking) return <Page title="Finding your ticket…"><p role="status">Loading booking</p></Page>;
  const info = context(booking.showtimeId);
  return <Page label="Demo booking confirmed" title="You’re booked.">
    <div className="panel ticket"><div><p className="eyebrow">Booking {booking.reference}</p><h2>{info?.movie.title}</h2>
      {info && <ShowSummary info={info} />}
      <p>Seats {booking.seats.map((seat) => seat.id).join(', ')} · {money(booking.total)}</p>
      <p className="ticket-warning">Demo ticket · Invalid for cinema admission</p>
    </div>{booking.qrCode && <img className="qr" src={booking.qrCode} alt={'Demo booking QR for ' + booking.reference} />}</div>
    <Link className="primary space-top" to="/bookings">My bookings →</Link>
  </Page>;
}

export function Bookings() {
  const { bookings, error } = useBookingData('/bookings');
  return <Page label="Your visits" title="My Bookings">
    {error && <p role="alert" className="error">{error}</p>}
    {!bookings && !error && <p role="status">Loading bookings…</p>}
    {bookings?.length === 0 && <div className="panel"><p>You have no demo bookings yet.</p><Link className="primary" to="/now-showing">Explore films →</Link></div>}
    <div className="stack">{bookings?.map((booking) => {
      const info = context(booking.showtimeId);
      return <article className="panel show-row" key={booking.reference}><div><h2>{info?.movie.title || 'Cinema booking'}</h2>{info && <ShowSummary info={info} />}<p>{booking.reference} · {money(booking.total)}</p></div><Link className="outline" to={'/confirmation/' + booking.reference}>View demo ticket →</Link></article>;
    })}</div>
  </Page>;
}

export function Profile() {
  const profile = readStored(localStorage, profileKey, {});
  const [saved, setSaved] = useState(false);
  function save(event) {
    event.preventDefault();
    const { name, email } = Object.fromEntries(new FormData(event.currentTarget));
    localStorage.setItem(profileKey, JSON.stringify({ name, email }));
    setSaved(true);
  }
  return <Page title="Your profile" description="Save your details in this browser to fill out demo checkout faster.">
    <form className="panel stack profile-form" onSubmit={save} onChange={() => setSaved(false)}>
      <label>Full name<input name="name" autoComplete="name" defaultValue={profile.name} required maxLength={100} /></label>
      <label>Email<input name="email" type="email" autoComplete="email" defaultValue={profile.email} required maxLength={200} /></label>
      <div className="actions"><button className="primary">Save profile</button><Link className="outline" to="/bookings">My bookings</Link></div>
      {saved && <p role="status">Profile saved.</p>}
    </form>
  </Page>;
}
