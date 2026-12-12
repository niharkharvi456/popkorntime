# Booking storage

The local demo uses SQLite on Node.js 22.13 or later. The server creates `.runtime/booking.sqlite` on first run. The database stores seat holds, confirmed bookings and checkout contact details. Browser access to bookings uses an HTTP-only demo session cookie.

## Supabase schema

Apply [schema.sql](schema.sql) to a fresh Supabase project running PostgreSQL 15 or later. It expects Supabase Auth and the standard `anon`, `authenticated` and `service_role` database roles. The local app runs independently of Supabase.

The migration creates empty catalogue and inventory tables. A backend adapter can synchronize approved data in dependency order.

1. Load movies and cinemas, then their auditoriums and seats. Preserve the IDs from the theatre configurations and the verification status for each venue and auditorium.
2. Create demo showtimes with `inventory_mode = 'demo'` and a timezone-aware `starts_at`. Add one inventory record for each seat in that showtime's auditorium, with prices in integer paise.
3. Load the demo concession catalogue, also in paise.
4. In the backend, validate the Supabase user identity before passing its UUID to the service-only booking functions. Call `reserve_seats` for a five-minute hold, `release_seat_hold` to release it, and `confirm_demo_booking` for an idempotent simulated checkout. To edit a hold on the same showtime, pass its ID as `p_replace` when reserving seats again. The first hold provisions the public user record.

The demo RPCs serialize inventory mutations per showtime and calculate prices from the database. The local app still needs a Supabase adapter and catalogue import before it can use the migration at runtime.

## Razorpay preparation

The local checkout creates a simulated booking and a QR code marked for demo use. For a future partner integration, [razorpay.mjs](../server/razorpay.mjs) provides server-side verification using the order ID stored by the backend and the exact raw webhook bytes. Keep the checkout secret and webhook secret server-side. Before recording a live payment, correlate the event with a persisted order, verify the captured amount and currency, and process the provider event ID idempotently. [Razorpay security checklist](https://razorpay.com/security/checklist)
