import { bookingDates, movies } from '../src/data/catalog.js';
import { ProviderError } from './tmdb.mjs';
import { directory, directorySource } from './bengaluru-directory.mjs';

function boundedCache(now) {
  const entries = new Map();
  const running = new Map();
  return async (key, ttl, load) => {
    const existing = entries.get(key);
    if (existing && now() - Date.parse(existing.lastSyncedAt) < ttl) return existing;
    if (running.has(key)) return running.get(key);
    const task = Promise.resolve().then(load).then((data) => {
      const result = { data, lastSyncedAt: new Date(now()).toISOString() };
      entries.delete(key);
      if (entries.size >= 160) entries.delete(entries.keys().next().value);
      entries.set(key, result);
      return result;
    }).finally(() => running.delete(key));
    running.set(key, task);
    return task;
  };
}

function send(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(body));
}

export function createLiveHandler({ tmdb, cinema, now = Date.now, refresh = false }) {
  const cache = boundedCache(now);
  const releases = (upcoming) => cache('tmdb:' + upcoming, 30 * 60_000, () => tmdb.catalogue(upcoming));
  const shows = (date) => cache('shows:' + date, 3 * 60_000, () => cinema.showtimes(date));
  const venues = (date) => cache('cinemas:' + date, 15 * 60_000, () => cinema.cinemas(date));
  const publicShow = ({ seatToken, bookingUrl, ...show }, date) => ({
    ...show, bookingUrl, seatsAvailable: Boolean(seatToken && cinema.seats), date,
  });

  if (refresh) setInterval(() => {
    for (const upcoming of [false, true]) releases(upcoming).catch(() => {});
  }, 30 * 60_000).unref();

  let window = 0;
  const requests = new Map();
  let total = 0;
  return async (request, response, next) => {
    const url = new URL(request.url, 'http://localhost');
    if (!url.pathname.startsWith('/api/')) return next();
    if (request.method !== 'GET') return send(response, 405, { error: 'Live tickets are booked on the cinema operator’s site.' });
    const currentWindow = Math.floor(now() / 60_000);
    if (currentWindow !== window) { requests.clear(); total = 0; window = currentWindow; }
    const address = request.socket.remoteAddress ?? '';
    const count = requests.get(address) ?? 0;
    if (count >= 90 || total >= 300) {
      response.setHeader('Retry-After', '60');
      return send(response, 429, { error: 'Too many requests. Try again in a minute.' });
    }
    requests.set(address, count + 1);
    total++;

    const dates = bookingDates(now());
    const date = url.searchParams.get('date') || dates[0];
    const [, , resource, id, detail, extra] = url.pathname.split('/');
    const respond = (result, source, scope) => send(response, 200, { ...result, source, scope });
    try {
      if (resource === 'hero-artwork' && !id) {
        const result = await cache('hero-artwork', 6 * 60 * 60_000, () => tmdb.heroArtwork(movies.filter((movie) => !movie.upcoming)));
        return respond({ data: result }, 'TMDB', 'now_showing');
      }
      if (extra !== undefined || (url.searchParams.has('city') && url.searchParams.get('city').toLowerCase() !== 'bengaluru')) {
        throw new ProviderError(400, 'Only Bengaluru is supported.');
      }
      if (resource === 'movies' && !detail) {
        if (id === 'now-showing' && cinema) {
          const result = await shows(dates[0]);
          const films = new Map(result.data.map((show) => [show.title, { title: show.title, scope: 'bengaluru' }]));
          return respond({ ...result, data: [...films.values()] }, cinema.source, 'bengaluru');
        }
        if (['now-showing', 'upcoming', 'releases'].includes(id)) {
          return respond(await releases(id === 'upcoming'), 'TMDB', 'india_releases');
        }
        if (/^[1-9][0-9]{0,10}$/.test(id || '')) {
          return respond(await cache('movie:' + id, 6 * 3600_000, () => tmdb.movie(id)), 'TMDB', 'metadata');
        }
      }
      if (['cinemas', 'showtimes'].includes(resource)) {
        if (!dates.includes(date)) throw new ProviderError(400, 'Choose one of the next five Bengaluru dates.');
        if (resource === 'cinemas' && !detail && (!cinema || id?.startsWith('directory-'))) {
          const data = id ? directory.find((venue) => venue.id === id) : directory;
          if (!data) throw new ProviderError(404, 'Cinema unavailable.');
          return respond({ data, sourceUrl: directorySource }, 'SBI Card / PVR INOX', 'published_directory');
        }
        if (!cinema) throw new ProviderError(503, 'A Bengaluru cinema feed is not configured.');
        if (resource === 'cinemas' && !detail) {
          const result = await venues(date);
          const data = id ? result.data.find((venue) => venue.id === id) : result.data;
          if (!data) throw new ProviderError(404, 'Cinema unavailable.');
          return respond({ ...result, data }, cinema.source, 'bengaluru');
        }
        if (resource === 'showtimes' && !id) {
          const result = await shows(date);
          const venue = url.searchParams.get('cinema');
          return respond({ ...result, data: result.data.filter((show) => !venue || show.cinemaId === venue)
            .map((show) => publicShow(show, date)) }, cinema.source, 'bengaluru');
        }
        if (resource === 'showtimes' && /^[a-f0-9]{24}$/.test(id) && detail === 'seats') {
          const show = (await shows(date)).data.find((entry) => entry.id === id);
          if (!show) throw new ProviderError(404, 'Showtime unavailable.');
          if (!show.seatToken || !cinema.seats) throw new ProviderError(501, 'This provider does not expose a seat map.');
          const result = await cache('seats:' + id, 0, () => cinema.seats(show));
          return respond({ ...result, data: { ...result.data, bookingUrl: show.bookingUrl } }, cinema.source, 'bengaluru');
        }
      }
      throw new ProviderError(404, 'This endpoint is unavailable.');
    } catch (error) {
      return send(response, error instanceof ProviderError ? error.status : 502, {
        error: error instanceof ProviderError ? error.message : 'The data provider did not respond successfully.',
      });
    }
  };
}
