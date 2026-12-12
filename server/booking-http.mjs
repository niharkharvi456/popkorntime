import { randomUUID } from 'node:crypto'
import { RequestError } from './store.mjs'

const cookieName = 'popcorn_demo'
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i

function send(response, status, body) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  })
  response.end(JSON.stringify(body))
}

function session(request, response) {
  const cookie = request.headers.cookie?.split(';').map(part => part.trim())
    .find(part => part.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1)
  if (uuid.test(cookie)) return cookie
  const id = randomUUID()
  const secure = request.socket.encrypted ? '; Secure' : ''
  response.setHeader('Set-Cookie', `${cookieName}=${id}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=2592000${secure}`)
  return id
}

async function readJSON(request) {
  if (!request.headers['content-type']?.match(/^application\/json(?:\s*;|$)/i)) {
    throw new RequestError(415, 'Send the request as JSON.')
  }
  let body = ''
  for await (const chunk of request.setEncoding('utf8').iterator({ destroyOnReturn: false })) {
    body += chunk
    if (Buffer.byteLength(body) > 8192) throw new RequestError(413, 'The request is too large.')
  }
  try {
    const parsed = JSON.parse(body)
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) throw new TypeError()
    return parsed
  } catch {
    throw new RequestError(400, 'The request contains invalid JSON.')
  }
}

async function withQR(booking, encodeQR) {
  const qrCode = await encodeQR(`POPCORN TIME DEMO | NO CINEMA ADMISSION | ${booking.reference}`, {
    width: 220, margin: 2, errorCorrectionLevel: 'M',
  })
  return { ...booking, qrCode }
}

export function createBookingHandler(store, encodeQR) {
  return async function handle(request, response, next) {
    const [path, query] = request.url.split('?', 2)
    if (!path.startsWith('/api/')) return next()
    try {
      if (['cross-site', 'same-site'].includes(request.headers['sec-fetch-site'])
        && !['GET', 'HEAD'].includes(request.method)) {
        throw new RequestError(403, 'Open Popcorn Time to change your booking.')
      }
      const owner = session(request, response)
      const segments = path.split('/')
      const [, , resource, key, action] = segments
      const method = request.method
      if (method === 'GET' && resource === 'showtimes' && key && action === 'seats' && segments.length === 5) {
        const holdId = new URLSearchParams(query).get('holdId') ?? ''
        return send(response, 200, { inventory: store.inventory(decodeURIComponent(key), owner, holdId) })
      }
      if (method === 'POST' && path === '/api/holds') {
        return send(response, 201, store.reserve(owner, await readJSON(request)))
      }
      if (method === 'DELETE' && resource === 'holds' && uuid.test(key) && segments.length === 4) {
        store.release(owner, key)
        return send(response, 200, { released: true })
      }
      if (method === 'GET' && path === '/api/bookings') {
        return send(response, 200, { bookings: store.list(owner) })
      }
      if (method === 'GET' && resource === 'bookings' && key && segments.length === 4) {
        return send(response, 200, { booking: await withQR(store.find(owner, key), encodeQR) })
      }
      if (method === 'POST' && path === '/api/bookings') {
        const booking = store.book(owner, await readJSON(request))
        return send(response, 201, { booking: await withQR(booking, encodeQR) })
      }
      throw new RequestError(404, 'This endpoint could not be found.')
    } catch (error) {
      if (error instanceof RequestError) return send(response, error.status, { error: error.message })
      if (error instanceof URIError) return send(response, 400, { error: 'The address is invalid.' })
      console.error('Booking API request failed', error.code ?? error.name)
      return send(response, 500, { error: 'The booking service is temporarily unavailable.' })
    }
  }
}
