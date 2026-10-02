# Deployment

How to run, upgrade, back up, and recover the EV Charging Locator API.

> **Scope note.** This is an academic project. Payments simulate the M-Pesa
> STK-push flow and the station network is synthetic test data. Deploying it
> makes the service operational and secure; it does not connect to real money or
> real charging infrastructure.

---

## 1. Configuration

All configuration is supplied through environment variables. See
[`backend/.env.example`](backend/.env.example) for the full annotated list.

**Required in production.** The server refuses to start without these:

| Variable         | Purpose                                                  |
| ---------------- | -------------------------------------------------------- |
| `JWT_SECRET`     | Signs auth tokens. Minimum 32 characters.                |
| `ENCRYPTION_KEY` | Protects stored payment payloads. Minimum 32 characters. |
| `CORS_ORIGINS`   | Comma-separated browser origins allowed to call the API. |

Generate strong secrets with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

**Commonly tuned:**

| Variable                    | Default        | Notes                                                                  |
| --------------------------- | -------------- | ---------------------------------------------------------------------- |
| `NODE_ENV`                  | `development`  | Set to `production` when deployed.                                     |
| `PORT`                      | `3000`         |                                                                        |
| `DB_DATA_DIR`               | `backend/data` | Point at a mounted volume in containers.                               |
| `DB_PATH`                   | unset          | Full path to the SQLite file; overrides `DB_DATA_DIR`.                 |
| `LOG_LEVEL`                 | env-dependent  | `error`/`warn`/`info`/`debug`.                                         |
| `TRUST_PROXY`               | auto in prod   | Set when behind a load balancer so rate limiting sees real client IPs. |
| `SEED_DEMO_ACCOUNTS`        | off            | Leave unset in production.                                             |
| `PAYMENT_SWEEP_INTERVAL_MS` | `1000`         | How often pending payments are settled.                                |

---

## 2. Run with Docker (recommended)

The image is built from `backend/Dockerfile`; `docker-compose.yml` wires up the
volume and environment.

```bash
export JWT_SECRET="$(node -e "console.log(require('crypto').randomBytes(48).toString('hex'))")"
export ENCRYPTION_KEY="$(node -e "console.log(require('crypto').randomBytes(48).toString('hex'))")"
export CORS_ORIGINS="https://your-frontend.example.com"

docker compose up --build
```

Compose will **refuse to start** if any of the three required variables is unset.

The database lives on the named volume `ev-locator-data`, mounted at `/data`.
It survives `docker compose down` and image rebuilds. To remove it as well,
use `docker compose down -v` (this destroys all data).

### Health checks

| Endpoint      | Meaning                                                      |
| ------------- | ------------------------------------------------------------ |
| `GET /health` | Liveness — the process is up. Does not touch the database.   |
| `GET /ready`  | Readiness — the database is reachable. Returns `503` if not. |

The image declares a `HEALTHCHECK` against `/ready`.

---

## 3. Run without Docker

```bash
cd backend
npm ci --omit=dev
NODE_ENV=production \
JWT_SECRET=... \
ENCRYPTION_KEY=... \
CORS_ORIGINS=https://your-frontend.example.com \
node server.js
```

> **Do not use `npm run dev` in production.** That script seeds known demo
> credentials and sets development defaults. It refuses to start when
> `NODE_ENV=production`, but do not rely on the guard alone — use `npm start` or
> `node server.js`.

For a production process manager, run the API under `systemd`, `pm2`, or
equivalent so it restarts on failure. The app already handles `SIGTERM`/`SIGINT`
for graceful shutdown.

---

## 4. Database migrations

The schema is managed by ordered migrations in
[`backend/src/migrations.js`](backend/src/migrations.js). They run
**automatically on startup**, so a deploy needs no manual step.

- Applied migrations are recorded in the `schema_migrations` table.
- Each migration runs in a transaction: it either completes fully or rolls back.
- Re-running the server applies nothing, so restarts are safe.
- Existing databases created by older versions are upgraded in place, and
  existing data is preserved.

**To add a migration:** append a new entry to the `MIGRATIONS` array with the
next number. Never edit or reorder an applied migration — deployed databases
have already recorded it and would silently skip the change.

---

## 5. Backup and restore

SQLite is a single file, but copying a live database can capture a half-written
WAL and produce a corrupt snapshot. Use the provided script, which uses SQLite's
online backup API to take a consistent snapshot while the server keeps running.

```bash
cd backend

npm run db:backup                 # writes to data/backups/ev-locator-<timestamp>.db
npm run db:backup -- --out /tmp/my-backup.db   # explicit destination
npm run db:backups                # list existing backups
```

### Restore

Restoring overwrites the live database, so it requires an explicit `--force`:

```bash
npm run db:restore -- --from data/backups/ev-locator-2026-09-22T07-27-27-531Z.db --force
```

Before overwriting, the script copies the current database aside as
`ev-locator.db.pre-restore-<timestamp>` so a bad restore can be undone. It then
verifies the restored file opens and contains the expected tables.

Within Docker, run the same commands against the mounted volume:

```bash
docker compose exec api node scripts/backup.js backup
```

### Suggested schedule

Take a backup before every deploy and on a daily cron. Backups on the same
volume do not protect against volume loss — copy them off-host as well.

---

## 6. Deploy checklist

1. Generate fresh `JWT_SECRET` and `ENCRYPTION_KEY`; store them in the platform's
   secret manager, not in the repository.
2. Set `NODE_ENV=production`, `CORS_ORIGINS`, and `TRUST_PROXY` as appropriate.
3. Leave `SEED_DEMO_ACCOUNTS` unset.
4. Confirm a persistent volume is mounted at the data directory.
5. Import the reviewed OpenStreetMap station dataset into this database before
  launch. Production does not seed fictional stations; unverified imports remain
  hidden, and verified OSM listings are not bookable without live availability.
6. Take a backup of the current database before rolling out.
7. Deploy, then confirm `GET /ready` returns `200`.
8. Verify the startup log line reports `environment: production` and
   `demoAccountsSeeded: false`.

---

## 7. Known limitations

- **Single instance assumed.** `express-rate-limit` uses an in-memory store and
  the payment sweeper has no distributed lock. Running multiple replicas needs a
  shared store (Redis) and a lock. The sweeper is idempotent, so duplicate runs
  are safe, but it is not yet coordinated.
- **SQLite storage.** Fine for one node with a local volume. Horizontal scaling
  or read replicas would require migrating to a client/server database.
- **Simulated payments.** No real M-Pesa integration and no real money movement.
- **No automated log shipping.** Logs are structured JSON on stdout; ship them
  with the platform's log collector.
