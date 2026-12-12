import { cinemas } from './theatres.js';
import { lineup, previousLineup } from './lineup.js';

const archivedMovies = [
  { id: 'metropolis', title: 'Metropolis', year: 1927, genre: 'Sci-fi', duration: 148, director: 'Fritz Lang', art: 'metropolis.jpg', description: 'In a city divided between workers and the elite, the son of its ruler meets a woman who could change its future.' },
  { id: 'general', title: 'The General', year: 1926, genre: 'Adventure', duration: 78, director: 'Buster Keaton & Clyde Bruckman', art: 'general.png', description: 'A railroad engineer gives chase when his beloved locomotive is stolen.' },
  { id: 'kid', title: 'The Kid', year: 1921, genre: 'Comedy drama', duration: 68, director: 'Charles Chaplin', art: 'kid.jpg', description: 'The Tramp takes an abandoned child under his wing, forming an unlikely family.' },
  { id: 'sherlock', title: 'Sherlock Jr.', year: 1924, genre: 'Comedy', duration: 45, director: 'Buster Keaton', art: 'sherlock.jpg', description: 'A projectionist who dreams of becoming a detective steps into the screen to solve the case of his life.' },
  { id: 'caligari', title: 'The Cabinet of Dr. Caligari', year: 1920, genre: 'Horror', duration: 77, director: 'Robert Wiene', art: 'caligari.jpg', upcoming: true, description: 'A hypnotist and a mysterious sleepwalker arrive in a town where the streets twist as strangely as the story itself.' },
];
export const movies = lineup;
export const getMovie = (id) => movies.find((movie) => movie.id === id)
  || previousLineup.find((movie) => movie.id === id) || archivedMovies.find((movie) => movie.id === id);
export const isBookableMovie = (id) => movies.some((movie) => movie.id === id && !movie.upcoming);
const dateFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });
const slots = ['08:00', '11:15', '14:30', '17:45', '21:00'];
const archivedSlots = ['08:00', '10:45', '13:30', '16:15', '19:00', '21:45'];

export function bookingDates(now = Date.now()) {
  return Array.from({ length: 5 }, (_, index) => {
    const parts = Object.fromEntries(dateFormatter.formatToParts(now + index * 86400000).map(({ type, value }) => [type, value]));
    return [parts.year, parts.month, parts.day].join('-');
  });
}

export function showtimesFor(movieId, cinema, date) {
  const previous = previousLineup.some((movie) => movie.id === movieId);
  const classic = !previous && !isBookableMovie(movieId);
  const programme = classic ? archivedMovies : previous ? previousLineup : movies;
  const times = classic ? archivedSlots : slots;
  const movieIndex = programme.findIndex((movie) => movie.id === movieId && !movie.upcoming);
  if (movieIndex < 0 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return [];
  const showDate = new Date(date + 'T00:00:00Z');
  if (Number.isNaN(+showDate) || showDate.toISOString().slice(0, 10) !== date) return [];
  const roomCount = cinema.auditoriums.length;
  const filmCount = programme.filter((entry) => !entry.upcoming).length;
  const today = bookingDates()[0];
  const upcomingTimes = date === today ? times.filter((time) => Date.parse(date + 'T' + time + ':00+05:30') > Date.now()) : times;
  const scheduleTimes = upcomingTimes.length ? upcomingTimes : times;
  // The demo catalogue has more films than screens, so a capacity-only
  // allocation can round to zero and leave every cinema unbookable.
  const showCount = Math.min(3, scheduleTimes.length);
  return Array.from({ length: showCount }, (_, index) => {
    const timeIndex = (movieIndex + index * 2) % scheduleTimes.length;
    const auditoriumIndex = (movieIndex + index) % roomCount;
    const slot = timeIndex * roomCount + auditoriumIndex;
    const auditorium = cinema.auditoriums[auditoriumIndex];
    const time = scheduleTimes[timeIndex];
    const format = !classic && programme[movieIndex].premium && slot % roomCount === 1 ? 'Premium 2D' : '2D';
    return { id: [movieId, cinema.id, date, index].join('~'), movieId, cinemaId: cinema.id, auditoriumId: typeof auditorium === 'string' ? auditorium : auditorium.id, date, time, format };
  }).sort((a, b) => a.time.localeCompare(b.time));
}

export function getShowtime(id) {
  const [movieId, cinemaId, date] = String(id).split('~');
  const cinema = cinemas.find((item) => item.id === cinemaId);
  return cinema && showtimesFor(movieId, cinema, date).find((show) => show.id === id);
}

export function isUpcomingShowtime(showtime, now = Date.now()) {
  return Date.parse(showtime.date + 'T' + showtime.time + ':00+05:30') > now;
}
