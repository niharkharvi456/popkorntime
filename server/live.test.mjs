import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { createTmdb } from './tmdb.mjs';
import { createAnysite, createFetchbean } from './cinema-providers.mjs';
import { createLiveHandler } from './live-http.mjs';

const now = () => Date.parse('2026-12-11T06:00:00Z');
const date = '2026-12-11';
const film = { id: 41, title: 'Fixture', original_language: 'kn', poster_path: '/p.jpg', backdrop_path: '/b.jpg' };
const venue = { theatreId: 123, name: 'Fixture cinema' };
const rawShow = { encrypted: 'opaque/token', showTime: '18:00', experience: 'IMAX' };

test('TMDB uses Indian theatrical release dates and normalizes details and trailers', async () => {
  const tmdb = createTmdb({ token: 'test-token', now, fetcher: async (url, options) => {
    assert.equal(options.headers.Authorization, 'Bearer test-token');
    const query = new URL(url);
    if (query.pathname.endsWith('/discover/movie')) {
      assert.equal(query.searchParams.get('region'), 'IN');
      assert.equal(query.searchParams.get('with_release_type'), '2|3');
      assert.equal(query.searchParams.get('release_date.gte'), date);
      return Response.json({ total_pages: 2, results: query.searchParams.get('page') === '1'
        ? [film]
        : [film, { ...film, id: 42 }] });
    }
    assert.equal(query.searchParams.get('append_to_response'), 'videos');
    return Response.json({ ...film, videos: { results: [
      { type: 'Trailer', site: 'YouTube', key: 'ABCDEFGHIJK' },
    ] } });
  } });
  const releases = await tmdb.catalogue(true);
  assert.deepEqual(releases.map((movie) => movie.id), ['41', '42']);
  assert.equal(releases[0].poster, 'https://image.tmdb.org/t/p/w500/p.jpg');
  const detail = await tmdb.movie('41');
  assert.equal(detail.trailer, 'https://www.youtube.com/watch?v=ABCDEFGHIJK');
  assert.equal(detail.backdrop, 'https://image.tmdb.org/t/p/w1280/b.jpg');
  await assert.rejects(createTmdb({}).catalogue(false), { status: 503 });
});

test('Fetchbean requests documented Bengaluru operations and keeps seat state and price provenance', async () => {
  const provider = createFetchbean({ key: 'test-key', fetcher: async (url, options) => {
    assert.equal(url, 'https://api.fetchbean.com/v1/run');
    assert.equal(options.headers['X-API-Key'], 'test-key');
    const { provider, endpoint, input } = JSON.parse(options.body);
    assert.equal(provider, 'pvr');
    assert.equal(input.city, 'Bengaluru');
    if (endpoint === '/cinemas') return Response.json({ result: { cinemas: [venue] } });
    if (endpoint === '/showtimes') {
      assert.equal(input.date, date);
      return Response.json({ result: { cinemas: [{ ...venue, movies: [{ title: 'Fixture', language: 'Kannada', shows: [rawShow] }] }] } });
    }
    assert.equal(endpoint, '/seats');
    assert.equal(input.token, rawShow.encrypted);
    return Response.json({ result: { rows: [[{ id: 'system-1', sn: 'A1', s: 1 }, {}, { sn: 'A2', s: 2 }]], priceList: [{ price: 325 }] } });
  } });
  assert.equal((await provider.cinemas())[0].id, '123');
  const [show] = await provider.showtimes(date);
  assert.equal(show.format, 'IMAX');
  assert.equal(show.bookingUrl, 'https://www.pvrcinemas.com/seatlayout/opaque%2Ftoken');
  const result = await provider.seats(show);
  assert.deepEqual(result.seats, [{ id: 'system-1', label: 'A1', state: 'available' }, { id: 'A2', label: 'A2', state: 'taken' }]);
  assert.equal(result.categories[0].price, 325);
  assert.equal(result.layoutVerified, false);
});

test('Anysite sends the India calendar date and respects its published schedule schema', async () => {
  const provider = createAnysite({ key: 'test-key', cinemaCodes: ['TEST'], fetcher: async (url, options) => {
    assert.equal(url, 'https://api.anysite.io/api/bookmyshow/cinemas');
    assert.equal(options.headers['access-token'], 'test-key');
    assert.deepEqual(JSON.parse(options.body), { cinema: 'TEST', city: 'bengaluru', date: Date.parse(date + 'T00:00:00+05:30') / 1000, timeout: 20 });
    return Response.json({ '@type': 'BookMyShowCinemaSchedule', id: 'TEST', name: 'Fixture cinema',
      movies: [{ title: 'Fixture', language: 'Kannada', screen_format: '4DX', shows: [{ session_id: 'abc', price_min: 345 }] }] });
  } });
  const [show] = await provider.showtimes(date);
  assert.equal(show.priceMin, 345);
  assert.equal(show.format, '4DX');
  assert.equal(provider.seats, undefined);
});

test('live routes keep Indian releases separate, cache reads, and reject checkout', async (context) => {
  let requests = 0;
  const handler = createLiveHandler({ now, cinema: null, tmdb: {
    catalogue: async () => { requests++; return [film]; },
  } });
  const server = createServer((req, res) => handler(req, res, () => res.end()));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  context.after(() => new Promise((resolve) => server.close(resolve)));
  const root = 'http://127.0.0.1:' + server.address().port + '/api';
  const a = await fetch(root + '/movies/now-showing').then((r) => r.json());
  const b = await fetch(root + '/movies/releases').then((r) => r.json());
  assert.equal(a.scope, 'india_releases');
  assert.equal(a.lastSyncedAt, b.lastSyncedAt);
  assert.equal(requests, 1);
  assert.equal((await fetch(root + '/showtimes')).status, 503);
  const directory = await fetch(root + '/cinemas').then((response) => response.json());
  assert.equal(directory.scope, 'published_directory');
  assert.equal(directory.data.length, 26);
  const venue = await fetch(root + '/cinemas/' + directory.data[0].id).then((response) => response.json());
  assert.deepEqual(venue.data, directory.data[0]);
  assert.equal((await fetch(root + '/cinemas?city=mumbai')).status, 400);
  assert.equal((await fetch(root + '/bookings', { method: 'POST' })).status, 405);
});
