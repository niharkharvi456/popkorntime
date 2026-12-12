import { bookingDates } from '../src/data/catalog.js';

const api = 'https://api.themoviedb.org/3';
const image = (path, size) => typeof path === 'string' && /^\/[\w.-]+$/.test(path)
  ? 'https://image.tmdb.org/t/p/' + size + path : null;

export class ProviderError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function normalize(movie) {
  const trailer = movie.videos?.results?.find((item) =>
    item.type === 'Trailer' && item.site === 'YouTube' && /^[\w-]{11}$/.test(item.key));
  return {
    id: String(movie.id), title: movie.title, overview: movie.overview || '',
    releaseDate: movie.release_date || null, language: movie.original_language || null,
    poster: image(movie.poster_path, 'w500'), backdrop: image(movie.backdrop_path, 'w1280'),
    duration: movie.runtime || null, genres: movie.genres?.map((genre) => genre.name) ?? [],
    trailer: trailer ? 'https://www.youtube.com/watch?v=' + trailer.key : null,
  };
}

export function createTmdb({ token, fetcher = fetch, now = Date.now }) {
  async function get(path, params) {
    if (!token) throw new ProviderError(503, 'Indian release data requires a TMDB API Read Access Token.');
    const response = await fetcher(api + path + '?' + new URLSearchParams(params), {
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
      redirect: 'error',
    });
    if (response.status === 404) throw new ProviderError(404, 'Movie unavailable.');
    if (!response.ok) throw new ProviderError(502, 'TMDB is temporarily unavailable or its credential needs attention.');
    return response.json();
  }

  return {
    async heroArtwork(movies) {
      const requested = movies.filter((movie) => movie && !movie.upcoming && movie.title);
      const results = new Array(requested.length).fill(null);
      let cursor = 0;
      const worker = async () => {
        while (cursor < requested.length) {
          const index = cursor++;
          const movie = requested[index];
          try {
            const search = await get('/search/movie', {
              query: movie.title,
              include_adult: 'false',
              ...(Number.isInteger(movie.year) ? { primary_release_year: String(movie.year) } : {}),
            });
            const titleKey = (value) => String(value || '').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '');
            const match = (search.results || []).find((candidate) => titleKey(candidate.title) === titleKey(movie.title));
            if (!match) continue;
            const images = await get('/movie/' + match.id + '/images', { include_image_language: 'en,null' });
            const backdrops = (images.backdrops || [])
              .filter((item) => /^\/[\w.-]+$/.test(item.file_path || '') && item.width >= 1280 && item.height >= 600 && item.width / item.height >= 1.5)
              .sort((a, b) => {
                const is4k = (item) => item.width >= 3840 && item.height >= 2160;
                const languagePriority = (item) => item.iso_639_1 == null ? 0 : item.iso_639_1 === 'en' ? 1 : 2;
                return Number(is4k(b)) - Number(is4k(a)) || languagePriority(a) - languagePriority(b) || b.width * b.height - a.width * a.height;
              })
              .map((item) => ({
                original: image(item.file_path, 'original'),
                responsive: image(item.file_path, 'w1280'),
                width: item.width,
                height: item.height,
                language: item.iso_639_1 || null,
              }));
            if (backdrops.length) results[index] = { movieId: movie.id, tmdbId: match.id, backdrops };
          } catch (error) {
            if (error instanceof ProviderError && error.status === 503) throw error;
          }
        }
      };
      await Promise.all(Array.from({ length: Math.min(4, requested.length) }, worker));
      return results.filter(Boolean);
    },
    async catalogue(upcoming) {
      const day = now();
      const date = (offset) => bookingDates(day + offset * 86400000)[0];
      const filters = {
        region: 'IN', with_release_type: '2|3', include_adult: 'false',
        'release_date.gte': date(upcoming ? 0 : -45), 'release_date.lte': date(upcoming ? 90 : 0),
        sort_by: upcoming ? 'primary_release_date.asc' : 'popularity.desc',
      };
      const fetchPage = async (page) => {
        const data = await get('/discover/movie', { ...filters, page });
        if (!Array.isArray(data.results)) throw new ProviderError(502, 'TMDB returned an unexpected catalogue.');
        return data;
      };
      const first = await fetchPage(1);
      const pages = Number.isInteger(first.total_pages) ? Math.min(first.total_pages, 500) : 1;
      const movies = new Map();
      function collect(data) {
        for (const movie of data.results) {
          if (Number.isSafeInteger(movie?.id) && movie.title && !movies.has(movie.id)) movies.set(movie.id, normalize(movie));
        }
      }
      collect(first);
      for (let start = 2; start <= pages; start += 4) {
        const batch = await Promise.all(Array.from({ length: Math.min(4, pages - start + 1) }, (_, index) => fetchPage(start + index)));
        batch.forEach(collect);
      }
      return [...movies.values()];
    },
    async movie(id) {
      const data = await get('/movie/' + id, { append_to_response: 'videos' });
      return normalize(data);
    },
  };
}
