# EV Charging Locator App

![Node.js](https://img.shields.io/badge/Node.js-20+-339933?logo=nodedotjs&logoColor=white)
![React Native](https://img.shields.io/badge/React_Native-Expo-61DAFB?logo=react&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-Database-003B57?logo=sqlite&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-blue.svg)

A full-stack EV charging discovery and booking prototype for Kenya, built with React Native, Expo, Node.js, Express, and SQLite. The project demonstrates secure authentication, booking workflows, simulated M-Pesa payments, route recommendations, offline station caching, and an administrator verification console.

## Highlights

- Cross-platform mobile and web interface built with React Native and Expo
- Secure short-lived access tokens and rotating refresh sessions
- Vehicle management, station search, bookings, wallet balance, and simulated payments
- Verified and simulated station data with clear data provenance
- OpenStreetMap import and human verification workflow
- Offline station caching and structured API error handling
- Health/readiness endpoints, database migrations, backups, and Docker deployment

## Screenshots

Interface previews are available in [`docs/design-preview.html`](docs/design-preview.html). Live application screens include the station map, booking flow, wallet, registered vehicles, and administrator panel.

## Technology

| Layer | Technologies |
|---|---|
| Mobile and web | React Native, Expo, React Navigation, React Native Web |
| Backend | Node.js, Express, JSON Web Tokens, Helmet, CORS |
| Data | SQLite, better-sqlite3, migration-based schema management |
| Maps | React Native Maps, Leaflet, Google Maps/Waze handoff |
| Testing | Node.js test runner, Supertest |
| Deployment | Docker, Docker Compose |

## Architecture

```text
Expo / React Native Client
        |
        | REST API + bearer tokens
        v
Express API
  |- Authentication and refresh sessions
  |- Vehicles and bookings
  |- Simulated payments and wallet
  |- Station import and verification
  `- Administrator console
        |
        v
      SQLite
```

## Project Status

This is a portfolio and academic prototype. Charging locations are either clearly marked as simulated or sourced from OpenStreetMap and held for verification. Live charger occupancy, tariffs, turn-by-turn navigation, and real M-Pesa transactions are not included.

## Backend
- Install dependencies: `cd backend && npm install`
- **Run in development: `cd backend && npm run dev`** — starts the API with demo accounts seeded and prints the sign-in credentials. Use this locally.
- Run without seeding: `cd backend && npm start`
- Run tests: `cd backend && npm test`

### Demo accounts and local sign-in

Demo accounts are **opt-in**, so a production database never ships with a known
administrator password. The practical consequence is that a plain `npm start`
creates **no** admin account, and the console at `/admin` then rejects every
sign-in with a bare 401.

`npm run dev` exists to remove that trap. It:

- sets `NODE_ENV=development` and `SEED_DEMO_ACCOUNTS=true`
- prints the port, database path, and both sets of credentials
- **verifies the accounts exist** before serving, warning loudly if they do not
- **refuses to run when `NODE_ENV=production`**, so it cannot seed a live system by accident

| Account | Email | Password |
|---|---|---|
| Driver | `demo@ev.app` | `password123` |
| Administrator | `admin@ev.app` | `adminpassword123` (override with `SEED_ADMIN_PASSWORD`) |

If the server is already running and you need the accounts created, use
`npm run db:seed`. It is idempotent: it creates missing accounts and leaves
existing ones untouched, never resetting a password.

```bash
cd backend
npm run dev        # development server, demo accounts seeded, credentials printed
npm run db:seed    # create demo accounts in the current database
npm start          # plain start, no seeding
```

## Frontend
- Install dependencies: `cd frontend && npm install`
- Start Expo: `cd frontend && npx expo start`

## Database
- Registrations, vehicles, bookings and payments are stored in SQLite (`backend/data/ev-locator.db`), created automatically on first run.
- The schema is managed by ordered migrations in `backend/src/migrations.js`, applied automatically on startup.
- The station network (25 simulated stations) is seeded automatically in development and tests. These are **invented demonstration records**, stamped `data_class = 'simulated'`.
- Production does not seed simulated stations. Import OSM records and apply reviewed decisions before launch; production serves only verified real stations.
- Set `DB_PATH` to point at a different database file, `DB_DATA_DIR` to change the folder, or `:memory:` for a throwaway run.
- Integrity rules live in the schema: unique email, phone number, vehicle registration, and one reservation per vehicle per day.
- Back up and restore with `npm run db:backup` / `npm run db:restore`. See [DEPLOYMENT.md](DEPLOYMENT.md).

## Charging station data

The app can serve two classes of station record, distinguished by `dataClass`:

| Class | Source | Meaning |
|---|---|---|
| `simulated` | `backend/src/seedStations.js` | Invented test data. Not real charging infrastructure. |
| `real` | OpenStreetMap import | Imported from `amenity=charging_station` tags under the ODbL. |

Import real stations from OpenStreetMap:

```bash
cd backend
npm run stations:preview                                  # dry run, writes nothing
npm run stations:import                                   # import across Kenya
node scripts/import-stations.js --bbox nairobi             # or a specific area
node scripts/import-stations.js --file saved-response.json # or a saved Overpass response
```

Re-running an import updates stations in place (keyed on `source` + `source_ref`), never
touches simulated records, and **preserves existing verification decisions**.

Production databases do not seed the 25 fictional development stations. Import the
real records and apply the curated verification decisions before sending drivers to
the app. OSM provides station location, connectors, and sometimes bay capacity; it
does not provide a dependable live occupancy or tariff feed. Real listings therefore
show capacity only and cannot be booked until an operator-backed availability source
is integrated. Do not describe OSM capacity as open slots or as live availability.

### Verification is mandatory

OpenStreetMap is crowd-sourced and can be wrong — during development a record was
found there tagged as a charging station that was actually a pharmacy. An imported
station therefore starts as `unverified` and is **not shown to drivers** until a
human reviews it.

```bash
# As an administrator, list what is waiting for review
curl -H "Authorization: Bearer <admin-token>" http://localhost:3000/api/admin/stations/unverified

# Approve or reject one, with a note
curl -X POST -H "Authorization: Bearer <admin-token>" -H "Content-Type: application/json" \
  -d '{"status":"verified","note":"Confirmed onsite"}' \
  http://localhost:3000/api/admin/stations/<station-id>/verify
```

Only `verified` real stations reach `/api/stations`, alongside the simulated demo set.
Rejected stations stay hidden. The decision, the reviewer, and the note are recorded.

### Review decisions live in code

The curated decisions are held in [`backend/scripts/station-reviews.js`](backend/scripts/station-reviews.js)
under three headings, so the reasoning is preserved in version control rather than
being a one-off database edit that a re-import would silently lose:

| Status | Meaning | Shown to drivers? |
|---|---|---|
| `verified` | Reviewed and confirmed | **Yes** |
| `deferred` | Plausible but not confirmable from the source data | No — retained |
| `rejected` | Evidence shows it is not a usable public charger | No — retained |

```bash
npm run stations:reviews:preview   # show what would change
npm run stations:reviews           # apply the decisions
```

**To promote a deferred station later**, move its entry from `DEFER` to `APPROVE`
in `station-reviews.js` (with a note explaining the confirmation) and re-run
`npm run stations:reviews`. No re-import is needed, because the record was never
deleted.

Current curated review set: **28 records — 14 approved, 13 deferred, 1 rejected.**
The rejected record was tagged as a charging station but is named `duka la dawa`
(Swahili for *pharmacy*), which is the clearest illustration of why the review step
exists.

### Evidence captured for review

Each imported record carries the evidence a reviewer needs, captured automatically:

| Field | Why it matters |
|---|---|
| `operatorWikidata` | A Wikidata entity id confirms the operator is a real, referenced organisation. The strongest single signal. |
| `website`, `phone` | Corroborates the operator exists and is contactable. |
| `osmTimestamp`, `osmVersion`, `osmUser` | When and by whom the record was last edited. A record untouched for years may describe a charger that has closed. |
| `fixme` | The mapper's own note that something needs checking — a direct warning. |
| `suspiciousReason` | Set automatically when the name suggests a non-charging business (pharmacy, salon, restaurant). |

**Review the flagged records first.** A record with `suspiciousReason` set, or an
operator whose OSM entry has not been touched in years, should not be approved
without independent confirmation.

> **Note on `out` modifier order.** The importer queries Overpass with
> `out center tags meta`. Written as `out center meta tags`, Overpass silently
> returns no metadata at all — which is why staleness data was missing from the
> first import. Keep the order as `tags meta`.

**Two limits worth knowing:**

- **Availability is capacity, not occupancy.** OpenStreetMap records how many bays exist
  (`capacity`), never how many are free. No source used here publishes live availability, so
  the app labels the figure as capacity and exposes `availabilityKind: "capacity"` at
  `GET /api/stations/meta`.
- **Imported stations have no tariff.** OpenStreetMap rarely carries pricing, so imported
  records store no price and the UI shows "tariff not published" rather than inventing one.

**Real-world coverage is thin.** A Kenya-wide import yields roughly 28 stations, of which
about 18% carry a power rating and 25% a bay capacity. That sparsity is the actual state of
open Kenyan EV data, and the app presents it honestly rather than filling the gaps.

The app discloses which class it is showing through a banner driven by
`GET /api/stations/meta`, and each station carries `dataClass`, `license`, and `attribution`.

**Attribution is a licence condition.** If you display OpenStreetMap data, the ODbL requires
you to credit it. The correct string is stored per record and surfaced in the app; do not
strip it.

## Admin panel
- Open `http://localhost:3000/admin` while the backend is running.
- Sign in with the seeded administrator account.
- The panel lists every registered user with their contact details, role, vehicles, booking count, payment count and total paid.
- Administrative access is enforced by the `role` claim in the signed JWT; driver tokens receive `403`.

## Notes
- The demo uses a simulated station dataset and demo login accounts.
- Driver login: `demo@ev.app` / `password123`
- Administrator login: `admin@ev.app` / `adminpassword123`
- Start the backend before opening the app. Expo Go automatically uses the Metro host machine for the API; the phone and computer must be on the same network.
- To override the API address, set `EXPO_PUBLIC_API_BASE_URL` before starting Expo, for example `EXPO_PUBLIC_API_BASE_URL=http://192.168.1.20:3000 npx expo start`.

## Academic presentation scope
- The station network contains 25 **simulated** stations across Nairobi, Mombasa, Kisumu, Nakuru, Eldoret, Thika, and Naivasha. They are synthetic test data, not real charging infrastructure, and are marked as such in the app.
- Real stations can be imported from OpenStreetMap (see *Charging station data* above). Imported records are marked `real` and are disclosed separately from the simulated set.
- **Availability is bay capacity, not live occupancy.** No source used by this project publishes real-time charger availability.
- Route optimization is a heuristic demonstration combining distance, price, and a fixed traffic input. It is **not** live navigation or traffic, and the app does not provide turn-by-turn routing — the driver is handed off to Waze or Google Maps for that.
- Availability is bay capacity, not live occupancy; no source used here publishes real-time availability.
- Payments simulate an M-Pesa workflow and do not transfer real money.
- The project evaluates user-friendly EV station discovery, post-payment route recommendation, booking flow, simulated payment, and offline station caching within a Kenyan context.
