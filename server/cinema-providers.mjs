import { createHash } from 'node:crypto';
import { ProviderError } from './tmdb.mjs';

const city = 'Bengaluru';
const pvrSite = 'https://www.pvrcinemas.com/';
const safeId = (value) => /^[\w-]{1,40}$/.test(String(value ?? ''));
const num = (value) => typeof value === 'number' && Number.isFinite(value) ? value : null;

async function post(fetcher, url, headers, input, source) {
  const response = await fetcher(url, {
    method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(input), signal: AbortSignal.timeout(18000), redirect: 'error',
  });
  if (!response.ok) throw new ProviderError(502, source + ' is unavailable or its credential needs attention.');
  const data = await response.json();
  if (!data || data.error) throw new ProviderError(502, source + ' could not return cinema data.');
  return data;
}

function requiredList(value, source) {
  if (!Array.isArray(value)) throw new ProviderError(502, source + ' returned an unrecognized response.');
  return value;
}

function sessionId(cinemaId, session) {
  return createHash('sha256').update(JSON.stringify([cinemaId, session])).digest('hex').slice(0, 24);
}

export function createFetchbean({ key, fetcher = fetch }) {
  const source = 'Fetchbean PVR INOX';
  async function run(endpoint, input) {
    if (!key) throw new ProviderError(503, 'Fetchbean API key is required.');
    const data = await post(fetcher, 'https://api.fetchbean.com/v1/run', { 'X-API-Key': key },
      { provider: 'pvr', endpoint, input: { city, ...input } }, source);
    const payload = data.result ?? data.output ?? data.data ?? data;
    if (!payload || payload.error || payload.status >= 400) throw new ProviderError(502, source + ' could not return cinema data.');
    return payload.output ?? payload;
  }

  function cinema(row) {
    const id = row.theatreId ?? row.cinema_id ?? row.cinemaId ?? row.id;
    const name = row.cinemaName ?? row.name;
    if (!safeId(id) || typeof name !== 'string' || !name) return null;
    return { id: String(id), name, address: typeof row.address === 'string' ? row.address : null, bookingUrl: pvrSite };
  }

  return { source,
    async cinemas() {
      const data = await run('/cinemas', {});
      return requiredList(data.cinemas ?? data, source).map(cinema).filter(Boolean);
    },
    async showtimes(date) {
      const data = await run('/showtimes', { date });
      const cinemas = requiredList(data.cinemas ?? data, source);
      return cinemas.flatMap((block) => {
        const venue = cinema(block);
        if (!venue) throw new ProviderError(502, source + ' returned an unidentified cinema.');
        return requiredList(block.movies ?? block.films, source).flatMap((film) => {
          const title = film.filmName ?? film.movieName ?? film.title ?? film.name;
          return requiredList(film.shows ?? film.sessions ?? film.showtimes, source).flatMap((show) => {
            if (!title || typeof show.encrypted !== 'string' || !show.encrypted) return [];
            return [{
              id: sessionId(venue.id, show.encrypted), cinemaId: venue.id, cinemaName: venue.name, title,
              timeLabel: show.showTime ?? show.timeLabel ?? show.time ?? null,
              language: show.language ?? film.language ?? null, format: show.experience ?? show.format ?? film.format ?? null,
              screen: show.audi ?? show.screen ?? null, priceMin: num(show.priceMin), priceMax: num(show.priceMax),
              bookingUrl: pvrSite + 'seatlayout/' + encodeURIComponent(show.encrypted), seatToken: show.encrypted,
            }];
          });
        });
      });
    },
    async seats(show) {
      const data = await run('/seats', { token: show.seatToken });
      const rows = requiredList(data.rows, source);
      const ids = new Set();
      const seatRows = rows.map((row) => requiredList(Array.isArray(row) ? row : row.seats, source).map((seat) => {
        if (typeof seat?.sn !== 'string' || !seat.sn) return null;
        const id = String(seat.id ?? seat.sn);
        if (ids.has(id)) throw new ProviderError(502, 'The cinema feed returned duplicate seat IDs.');
        ids.add(id);
        return { id, label: seat.sn, state: seat.s === 1 ? 'available' : seat.s === 2 ? 'taken' : 'unknown' };
      }));
      const categories = (Array.isArray(data.priceList) ? data.priceList : []).map((item) => ({
        label: typeof item?.name === 'string' ? item.name : null,
        price: num(item?.price), convenienceFee: num(item?.convenienceFee), gst: num(item?.gst),
      })).filter((item) => item.price !== null);
      return { seats: seatRows.flat().filter(Boolean), seatRows, categories, layoutVerified: false };
    },
  };
}

export function createAnysite({ key, cinemaCodes, fetcher = fetch }) {
  const source = 'Anysite BookMyShow';
  const codes = [...new Set(cinemaCodes.filter(safeId))].slice(0, 10);
  async function load(code, date) {
    if (!key || !codes.length) throw new ProviderError(503, 'Anysite API key and verified Bengaluru cinema codes are required.');
    const result = await post(fetcher, 'https://api.anysite.io/api/bookmyshow/cinemas', { 'access-token': key },
      { city: city.toLowerCase(), cinema: code, date: Date.parse(date + 'T00:00:00+05:30') / 1000, timeout: 20 }, source);
    if (String(result.id).toUpperCase() !== code.toUpperCase() || result['@type'] && result['@type'] !== 'BookMyShowCinemaSchedule') {
      throw new ProviderError(502, source + ' returned an unexpected cinema.');
    }
    return result;
  }

  async function schedules(date) {
    if (!codes.length) throw new ProviderError(503, 'Verified Bengaluru cinema codes are required.');
    const records = [];
    for (const code of codes) records.push(await load(code, date));
    return records;
  }

  return { source,
    async cinemas(date) {
      return (await schedules(date)).map((venue) => ({
        id: String(venue.id), name: venue.name, address: venue.address ?? null,
      }));
    },
    async showtimes(date) {
      return (await schedules(date)).flatMap((venue) => requiredList(venue.movies, source).flatMap((movie) =>
        requiredList(movie.shows, source).filter((show) => show.session_id && movie.title).map((show) => ({
          id: sessionId(venue.id, show.session_id), cinemaId: String(venue.id), cinemaName: venue.name, title: movie.title,
          timeLabel: show.time_label ?? null, startsAt: num(show.starts_at), screen: show.screen ?? null,
          language: movie.language ?? null, format: movie.screen_format ?? null,
          priceMin: num(show.price_min), priceMax: num(show.price_max),
        }))));
    },
  };
}
