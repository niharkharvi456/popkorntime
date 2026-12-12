import { createHash, randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'

export const holdDuration = 5 * 60 * 1000
export const maxSeats = 8

export class RequestError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

function demoBooked(showtimeId, seatId) {
  return createHash('sha256').update(JSON.stringify([showtimeId, seatId])).digest()[0] < 16
}

export function openBookingStore(filename, {
  getShowtime, getAuditorium, foodMenu, now = Date.now, canReserve = () => true,
}) {
  const db = new DatabaseSync(filename)
  db.exec(`
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS holds (
      id TEXT PRIMARY KEY,
      owner TEXT NOT NULL,
      showtime_id TEXT NOT NULL,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS bookings (
      reference TEXT PRIMARY KEY,
      hold_id TEXT UNIQUE NOT NULL,
      owner TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      payload TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS bookings_owner ON bookings(owner, created_at);
    CREATE TABLE IF NOT EXISTS seat_claims (
      showtime_id TEXT NOT NULL,
      seat_id TEXT NOT NULL,
      hold_id TEXT REFERENCES holds(id) ON DELETE CASCADE,
      booking_reference TEXT REFERENCES bookings(reference),
      CHECK ((hold_id IS NULL) <> (booking_reference IS NULL)),
      PRIMARY KEY (showtime_id, seat_id)
    );
    CREATE INDEX IF NOT EXISTS claims_hold ON seat_claims(hold_id);
    CREATE INDEX IF NOT EXISTS holds_expiration ON holds(expires_at);
  `)

  function transaction(work) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const time = now()
      db.prepare('DELETE FROM holds WHERE expires_at <= ?').run(time)
      const result = work(time)
      db.exec('COMMIT')
      return result
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  function catalogueSeats(showtimeId, reservationTime) {
    const showtime = typeof showtimeId === 'string' && getShowtime(showtimeId)
    if (showtime && reservationTime !== undefined && !canReserve(showtime, reservationTime)) {
      throw new RequestError(409, 'This showtime is outside the current booking window.')
    }
    const auditorium = showtime && getAuditorium(showtime.auditoriumId)
    if (!auditorium) throw new RequestError(404, 'This showtime is unavailable.')
    return new Map(auditorium.seats.map(({ id, category, price }) => [id, { id, category, price }]))
  }

  function reserve(owner, { showtimeId, seatIds, holdId }) {
    if (holdId != null && typeof holdId !== 'string') {
      throw new RequestError(400, 'The seat hold ID is invalid.')
    }
    if (!Array.isArray(seatIds) || seatIds.length < 1 || seatIds.length > maxSeats
      || seatIds.some(id => typeof id !== 'string') || new Set(seatIds).size !== seatIds.length) {
      throw new RequestError(400, `Choose between 1 and ${maxSeats} distinct seats.`)
    }
    const catalogue = catalogueSeats(showtimeId, now())
    const seats = seatIds.map(id => catalogue.get(id))
    if (seats.some(seat => !seat)) throw new RequestError(400, 'A selected seat is outside this auditorium.')

    return transaction(time => {
      if (holdId) {
        db.prepare('DELETE FROM holds WHERE id = ? AND owner = ?').run(holdId, owner)
      }
      const getClaim = db.prepare('SELECT 1 FROM seat_claims WHERE showtime_id = ? AND seat_id = ?')
      if (seatIds.some(id => demoBooked(showtimeId, id) || getClaim.get(showtimeId, id))) {
        throw new RequestError(409, 'A selected seat is no longer available.')
      }
      const newHoldId = randomUUID()
      const expiration = time + holdDuration
      db.prepare('INSERT INTO holds VALUES (?, ?, ?, ?)').run(newHoldId, owner, showtimeId, expiration)
      const claim = db.prepare('INSERT INTO seat_claims (showtime_id, seat_id, hold_id) VALUES (?, ?, ?)')
      for (const id of seatIds) claim.run(showtimeId, id, newHoldId)
      return {
        holdId: newHoldId,
        expiresAt: new Date(expiration).toISOString(),
        seats,
        total: seats.reduce((sum, seat) => sum + seat.price, 0),
      }
    })
  }

  function priceFood(items) {
    if (!Array.isArray(items) || items.length > foodMenu.length) {
      throw new RequestError(400, 'Check the quantities in your concessions order.')
    }
    const seen = new Set()
    return items.map(item => {
      const product = foodMenu.find(({ id }) => id === item?.id)
      if (!product || seen.has(item.id) || !Number.isInteger(item.quantity)
        || item.quantity < 1 || item.quantity > 8) {
        throw new RequestError(400, 'Check the quantities in your concessions order.')
      }
      seen.add(item.id)
      return { id: product.id, name: product.name, price: product.price, quantity: item.quantity }
    })
  }

  function book(owner, { holdId, food = [], name, email }) {
    if (typeof holdId !== 'string' || typeof name !== 'string' || typeof email !== 'string'
      || !name.trim() || name.length > 100 || email.length > 254
      || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      throw new RequestError(400, 'Enter a name, valid email, and active seat hold.')
    }
    const concessions = priceFood(food)
    return transaction(time => {
      const previous = db.prepare('SELECT payload FROM bookings WHERE hold_id = ? AND owner = ?').get(holdId, owner)
      if (previous) return JSON.parse(previous.payload)

      const hold = db.prepare('SELECT showtime_id FROM holds WHERE id = ? AND owner = ?').get(holdId, owner)
      if (!hold) throw new RequestError(409, 'Your seat hold has expired. Choose your seats again.')
      const catalogue = catalogueSeats(hold.showtime_id)
      const claims = db.prepare('SELECT seat_id FROM seat_claims WHERE hold_id = ? ORDER BY seat_id').all(holdId)
      const seats = claims.map(({ seat_id }) => catalogue.get(seat_id))
      if (!seats.length || seats.some(seat => !seat)) {
        throw new RequestError(409, 'Seat availability has changed. Choose your seats again.')
      }
      const reference = `PT-${randomUUID().replaceAll('-', '').toUpperCase()}`
      const total = seats.reduce((sum, seat) => sum + seat.price, 0)
        + concessions.reduce((sum, item) => sum + item.price * item.quantity, 0)
      const booking = {
        reference, showtimeId: hold.showtime_id, seats, food: concessions, total,
        name: name.trim(), email: email.trim(), createdAt: new Date(time).toISOString(), demo: true,
      }
      db.prepare('INSERT INTO bookings VALUES (?, ?, ?, ?, ?)').run(reference, holdId, owner, time, JSON.stringify(booking))
      db.prepare('UPDATE seat_claims SET hold_id = NULL, booking_reference = ? WHERE hold_id = ?').run(reference, holdId)
      db.prepare('DELETE FROM holds WHERE id = ?').run(holdId)
      return booking
    })
  }

  return {
    reserve,
    book,
    inventory(showtimeId, owner = '', holdId = '') {
      const catalogue = catalogueSeats(showtimeId)
      const rows = db.prepare(`
        SELECT seat_id, booking_reference FROM seat_claims AS seat
        LEFT JOIN holds ON holds.id = seat.hold_id
        WHERE seat.showtime_id = ? AND (booking_reference IS NOT NULL OR expires_at > ?)
          AND (booking_reference IS NOT NULL OR holds.id <> ? OR holds.owner <> ?)
      `).all(showtimeId, now(), holdId, owner)
      const claimed = new Map(rows.map(row => [row.seat_id, row.booking_reference ? 'booked' : 'held']))
      return Object.fromEntries(Array.from(catalogue.keys(), id => [
        id, claimed.get(id) ?? (demoBooked(showtimeId, id) ? 'booked' : 'available'),
      ]))
    },
    release(owner, holdId) {
      db.prepare('DELETE FROM holds WHERE id = ? AND owner = ?').run(holdId, owner)
    },
    list(owner) {
      return db.prepare('SELECT payload FROM bookings WHERE owner = ? ORDER BY created_at DESC')
        .all(owner).map(({ payload }) => JSON.parse(payload))
    },
    find(owner, reference) {
      const record = db.prepare('SELECT payload FROM bookings WHERE owner = ? AND reference = ?').get(owner, reference)
      if (!record) throw new RequestError(404, 'This booking could not be found.')
      return JSON.parse(record.payload)
    },
    close() {
      db.close()
    },
  }
}
