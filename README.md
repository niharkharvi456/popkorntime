# Popcorn Time

A Bengaluru cinema discovery app with an Indian theatrical release catalogue and a separate interactive auditorium demo. Live ticket purchases take place on the cinema operator’s site.

## Run locally

Requires Node.js 22.13 or newer, or Node.js 24 LTS.

```powershell
cd DSAp/popcorn-time
npm ci
npm run dev
```

Open http://localhost:5173 for the live catalogue or http://localhost:5173/demo/ for the fully interactive 3D demo. Demo holds and bookings use their own API namespace. Demo tickets are invalid for cinema admission.

## Server credentials

Copy [`.env.example`](.env.example) to `.env.local` in this directory, enter credentials there, and restart the server. The file is ignored by Git. Keep credentials out of Vite-prefixed environment variables and browser code.

| Integration | Required configuration | Coverage |
| --- | --- | --- |
| TMDB | `TMDB_READ_ACCESS_TOKEN` from [TMDB account settings → API](https://www.themoviedb.org/settings/api) | Indian theatrical releases, details, artwork, and trailer links when available. Free for noncommercial use with attribution. Commercial use requires a [TMDB license](https://developer.themoviedb.org/docs/faq). |
| Fetchbean | `POPCORN_CINEMA_PROVIDER=fetchbean` and an `fb_` key in `FETCHBEAN_API_KEY` from the [API Keys dashboard](https://fetchbean.com/app) | Bengaluru PVR INOX cinemas, schedules, read-only seat snapshots and operator booking links. Fetchbean offers starter credits. Enable it only after confirming permission to display and cache upstream data and accepting the credit use. |
| Anysite | `POPCORN_CINEMA_PROVIDER=anysite`, `ANYSITE_API_KEY` from the [billing dashboard](https://app.anysite.io/billing), and comma-separated `ANYSITE_BENGALURU_CINEMA_CODES` verified for the authorized account. | Alternative read-only schedules and reported price ranges, with 20 credits per cinema/date request. The documented cinema endpoint has no individual seat map. A REST-enabled plan or trial is required. |
| Direct booking | Partner-issued reservation credentials and contractual approval from the cinema operator or ticketing partner | Direct holds, payment and ticket issuance require a separate partner integration. Public operator redirects are available without credentials. |

Fetchbean and Anysite are optional and disabled by default. Live read adapters were tested with local fixtures. The Fetchbean public discovery schema was checked independently. Authenticated payloads and true layouts still require an authorized account and real response samples. An unrecognized response surfaces a provider error. Seat rows and availability are shown in provider order when available, with the 3D demo kept separate until the screen orientation and auditorium geometry are verified.

The localhost API includes `/api/movies/now-showing`, `/api/movies/upcoming`, `/api/movies/releases`, `/api/movies/:id`, `/api/cinemas`, `/api/cinemas/:id`, `/api/showtimes`, and `/api/showtimes/:id/seats`. Responses identify the data source, geographical scope, and last successful synchronization time. Cinema reads use a bounded cache and the seat endpoint requests fresh availability. The app does not purchase subscriptions.

```powershell
npm test
npm run build
npm start
```

The built app is served locally at http://localhost:4173. The integrated API keeps server-side reservations and bookings in `.runtime/booking.sqlite`. Holds expire after five minutes. The server validates seats and prices and commits bookings in a transaction.

## Theatre configuration

Cinema directory and procedural layouts live in `src/data/theatres.js`. Each auditorium has its own seating configuration. The model field can point to a local GLB for an auditorium shell. Keep the configured seat coordinates aligned with the model. Verified venue plans, licensed interior reference photos and real showtime inventory would require data from the cinema operator.

## Supabase and payment preparation

The local demo uses SQLite. `supabase/schema.sql` defines the PostgreSQL schema and transaction functions for a future Supabase-backed runtime. Real integrations require Auth, a server-side adapter, verified inventory and licensed venue assets. Razorpay signature verification helpers live in `server/razorpay.mjs`. Demo checkout makes no payment requests.

## Legacy backup and artwork

`legacy-index.html` preserves the original DSAp implementation. Artwork source links appear under **Artwork credits** in the app footer. Desktop and mobile captures are in [screenshots](screenshots/).
