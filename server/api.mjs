import { existsSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import QRCode from 'qrcode'
import { bookingDates, getShowtime, isBookableMovie, isUpcomingShowtime } from '../src/data/catalog.js'
import { foodMenu } from '../src/data/food.js'
import { getAuditorium } from '../src/data/theatres.js'
import { createBookingHandler } from './booking-http.mjs'
import { openBookingStore } from './store.mjs'
import { createLiveHandler } from './live-http.mjs'
import { createTmdb } from './tmdb.mjs'
import { createAnysite, createFetchbean } from './cinema-providers.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const envFile = resolve(root, '.env.local')
if (existsSync(envFile)) process.loadEnvFile(envFile)
const production = process.argv.includes('--production')
const databasePath = process.env.POPCORN_DATABASE_PATH
  ? resolve(process.env.POPCORN_DATABASE_PATH)
  : resolve(root, '.runtime', 'booking.sqlite')
mkdirSync(dirname(databasePath), { recursive: true })
const store = openBookingStore(databasePath, {
  getShowtime, getAuditorium, foodMenu,
  canReserve: (showtime, time) => isBookableMovie(showtime.movieId) && bookingDates(time).includes(showtime.date) && isUpcomingShowtime(showtime, time),
})
const vite = await import('vite')
const port = process.env.POPCORN_PORT ? Number(process.env.POPCORN_PORT) : undefined
const demo = createBookingHandler(store, QRCode.toDataURL)
const token = process.env.TMDB_READ_ACCESS_TOKEN?.trim()
const provider = process.env.POPCORN_CINEMA_PROVIDER
const cinema = provider === 'fetchbean' ? createFetchbean({ key: process.env.FETCHBEAN_API_KEY })
  : provider === 'anysite' ? createAnysite({ key: process.env.ANYSITE_API_KEY,
    cinemaCodes: (process.env.ANYSITE_BENGALURU_CINEMA_CODES || '').split(',').map((code) => code.trim()) })
  : null
const live = createLiveHandler({ tmdb: createTmdb({ token }), cinema, refresh: Boolean(token) })
async function handler(request, response, next) {
  if (!token && request.method === 'GET' && request.url === '/') {
    response.writeHead(302, { Location: '/demo/', 'Cache-Control': 'no-store' })
    return response.end()
  }
  if (!request.url.startsWith('/api/demo/')) return live(request, response, next)
  const original = request.url
  request.url = '/api/' + original.slice('/api/demo/'.length)
  try { await demo(request, response, next) } finally { request.url = original }
}
const settings = {
  root,
  plugins: [{
    name: 'popcorn-booking-api',
    configureServer(server) {
      server.middlewares.use(handler)
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler)
    },
  }],
  server: { port, strictPort: port !== undefined },
  preview: { port, strictPort: port !== undefined },
}

if (production) {
  const app = await vite.preview(settings)
  app.printUrls()
} else {
  const app = await vite.createServer(settings)
  await app.listen()
  app.printUrls()
}
