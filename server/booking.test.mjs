import { createHmac } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createBookingHandler } from './booking-http.mjs'
import { holdDuration, openBookingStore } from './store.mjs'
import { verifyCheckoutSignature, verifyWebhookSignature } from './razorpay.mjs'

function fixture(t, configOverrides = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'popcorn-booking-'))
  const filename = join(directory, 'booking.db')
  let time = Date.UTC(2026, 1, 1)
  const seats = Array.from({ length: 12 }, (_, index) => ({
    id: `A${index + 1}`, price: 350, category: 'Classic',
  }))
  const config = {
    getShowtime: id => id === 'demo-show' && { id, auditoriumId: 'demo-auditorium' },
    getAuditorium: () => ({ seats }),
    foodMenu: [{ id: 'cola', name: 'Cola', price: 125 }],
    now: () => time,
    ...configOverrides,
  }
  const first = openBookingStore(filename, config)
  const second = openBookingStore(filename, config)
  t.after(() => {
    first.close()
    second.close()
    rmSync(directory, { recursive: true, force: true })
  })
  const showtimeId = 'demo-show'
  const available = Object.entries(first.inventory(showtimeId))
    .filter(([, state]) => state === 'available').map(([id]) => id)
  return {
    first, second, showtimeId, available,
    expire: () => { time += holdDuration },
  }
}

test('separate database connections cannot hold or book the same seat', t => {
  const { first, second, showtimeId, available } = fixture(t)
  const seatIds = available.slice(0, 2)
  const hold = first.reserve('owner-a', { showtimeId, seatIds })
  assert.equal(second.inventory(showtimeId)[seatIds[0]], 'held')
  assert.equal(second.inventory(showtimeId, 'owner-b', hold.holdId)[seatIds[0]], 'held')
  assert.equal(first.inventory(showtimeId, 'owner-a', hold.holdId)[seatIds[0]], 'available')
  assert.throws(() => second.reserve('owner-b', { showtimeId, seatIds }), { status: 409 })
  second.release('owner-b', hold.holdId)
  const request = {
    holdId: hold.holdId, name: 'Asha', email: 'asha@example.com',
    food: [{ id: 'cola', quantity: 2, price: 1 }], total: 1,
  }
  assert.throws(() => second.book('owner-b', request), { status: 409 })
  const booking = first.book('owner-a', request)
  assert.equal(booking.total, 950)
  assert.equal(booking.demo, true)
  assert.equal(second.inventory(showtimeId)[seatIds[0]], 'booked')
  assert.deepEqual(second.book('owner-a', request), booking)
  assert.deepEqual(second.list('owner-a'), [booking])
  assert.deepEqual(second.list('owner-b'), [])
  assert.throws(() => second.find('owner-b', booking.reference), { status: 404 })
  assert.throws(() => second.reserve('owner-b', { showtimeId, seatIds }), { status: 409 })
})

test('expired holds become available and cannot authorize checkout', t => {
  const { first, second, showtimeId, available, expire } = fixture(t)
  const [seatId] = available
  const hold = first.reserve('owner-a', { showtimeId, seatIds: [seatId] })
  expire()
  assert.equal(second.inventory(showtimeId)[seatId], 'available')
  assert.throws(() => first.book('owner-a', {
    holdId: hold.holdId, name: 'Asha', email: 'asha@example.com',
  }), { status: 409 })
  const next = second.reserve('owner-b', { showtimeId, seatIds: [seatId] })
  second.release('owner-b', next.holdId)
  assert.equal(first.inventory(showtimeId)[seatId], 'available')
})

test('a failed hold replacement preserves the original allocation', t => {
  const { first, second, showtimeId, available } = fixture(t)
  const [firstSeat, secondSeat] = available
  const hold = first.reserve('owner-a', { showtimeId, seatIds: [firstSeat] })
  second.reserve('owner-b', { showtimeId, seatIds: [secondSeat] })
  assert.throws(() => first.reserve('owner-a', {
    showtimeId, holdId: hold.holdId, seatIds: [secondSeat],
  }), { status: 409 })
  assert.equal(second.inventory(showtimeId)[firstSeat], 'held')
  assert.throws(() => first.reserve('owner-a', { showtimeId, seatIds: ['fake-seat'] }), { status: 400 })
})

test('new reservations are rejected outside the configured booking window', t => {
  const { first, showtimeId, available } = fixture(t, { canReserve: () => false })
  assert.throws(() => first.reserve('owner-a', { showtimeId, seatIds: available.slice(0, 1) }), {
    status: 409,
  })
})

test('checkout retry recovers the committed booking after QR generation fails', async t => {
  const { first, showtimeId, available } = fixture(t)
  t.mock.method(console, 'error', () => {})
  let attempts = 0
  const handle = createBookingHandler(first, async payload => {
    assert.match(payload, /^POPCORN TIME DEMO \| NO CINEMA ADMISSION \| PT-/)
    attempts += 1
    if (attempts === 1) throw new Error('Encoder unavailable')
    return 'data:image/png;base64,encoded'
  })

  async function post(url, input, cookie) {
    const request = Readable.from([JSON.stringify(input)])
    request.url = url
    request.method = 'POST'
    request.headers = { 'content-type': 'application/json', cookie }
    request.socket = {}
    const result = {}
    const response = {
      setHeader(name, value) {
        if (name === 'Set-Cookie') result.cookie = value.split(';')[0]
      },
      writeHead(status) { result.status = status },
      end(body) { result.body = JSON.parse(body) },
    }
    await handle(request, response, () => assert.fail('Expected booking API response'))
    return result
  }

  const hold = await post('/api/holds', { showtimeId, seatIds: available.slice(0, 1) })
  assert.equal(hold.status, 201)
  const input = { holdId: hold.body.holdId, name: 'Asha', email: 'asha@example.com' }
  const failed = await post('/api/bookings', input, hold.cookie)
  assert.equal(failed.status, 500)
  const retry = await post('/api/bookings', input, hold.cookie)
  assert.equal(retry.status, 201)
  assert.equal(retry.body.booking.qrCode, 'data:image/png;base64,encoded')
  const stored = first.list(hold.cookie.slice('popcorn_demo='.length))
  assert.equal(stored.length, 1)
  assert.equal(stored[0].reference, retry.body.booking.reference)
})

test('Razorpay verification binds the trusted order and exact webhook bytes', () => {
  const signature = (body, secret) => createHmac('sha256', secret).update(body).digest('hex')
  const checkout = { orderId: 'order_trusted', paymentId: 'pay_example' }
  checkout.signature = signature('order_trusted|pay_example', 'checkout-secret')
  assert.equal(verifyCheckoutSignature(checkout, 'checkout-secret'), true)
  assert.equal(verifyCheckoutSignature({ ...checkout, orderId: 'order_other' }, 'checkout-secret'), false)
  const raw = Buffer.from('{ "event": "payment.captured" }')
  const hookSignature = signature(raw, 'hook-secret')
  assert.equal(verifyWebhookSignature(raw, hookSignature, 'hook-secret'), true)
  assert.equal(verifyWebhookSignature(Buffer.from(JSON.stringify(JSON.parse(raw))), hookSignature, 'hook-secret'), false)
  assert.equal(verifyWebhookSignature(raw, 'malformed', 'hook-secret'), false)
})
