import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bookingDates, getShowtime, isBookableMovie, isUpcomingShowtime, movies, showtimesFor } from '../src/data/catalog.js';
import { cinemas, getAuditorium } from '../src/data/theatres.js';

test('demo films use distinct auditorium slots and stable showtime IDs', () => {
  const date = '2026-12-11';
  for (const cinema of cinemas) {
    const occupied = new Set();
    for (const movie of movies.filter((entry) => !entry.upcoming)) {
      const shows = showtimesFor(movie.id, cinema, date);
      assert.ok(shows.length > 0);
      for (const show of shows) {
        const slot = show.auditoriumId + ' ' + show.time;
        assert.ok(!occupied.has(slot), slot);
        occupied.add(slot);
        assert.ok(getAuditorium(show.auditoriumId));
        assert.deepEqual(getShowtime(show.id), show);
      }
    }
  }
});

test('booking dates roll over at midnight in Bengaluru', () => {
  assert.equal(bookingDates(Date.parse('2026-12-11T18:29:59Z'))[0], '2026-12-11');
  assert.equal(bookingDates(Date.parse('2026-12-11T18:30:00Z'))[0], '2026-12-12');
});

test('existing tickets keep their original auditorium and start time after a lineup change', () => {
  const show = getShowtime('metropolis~orion~2026-12-11~1');
  assert.equal(show.time, '13:30');
  assert.equal(show.auditoriumId, 'orion-demo-1');
  assert.equal(isBookableMovie(show.movieId), false);
  assert.equal(movies.some((movie) => movie.id === show.movieId), false);
});

test('a demo showtime closes at its Bengaluru start time', () => {
  const showtime = { date: '2026-12-11', time: '13:30' };
  assert.equal(isUpcomingShowtime(showtime, Date.parse('2026-12-11T07:59:59Z')), true);
  assert.equal(isUpcomingShowtime(showtime, Date.parse('2026-12-11T08:00:00Z')), false);
});
