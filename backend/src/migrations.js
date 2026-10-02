const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

// ---------------------------------------------------------------------------
// Schema migrations
// ---------------------------------------------------------------------------
// The schema used to be created inline in db.js with a mixture of CREATE TABLE
// IF NOT EXISTS and hand-written "add the column if it is missing" patches. That
// works until two environments drift, at which point nobody can say which
// changes have actually been applied.
//
// This module replaces that with an ordered list of migrations. Each runs at
// most once per database, its identifier is recorded in a `schema_migrations`
// table, and each migration runs inside a transaction so a failure leaves the
// database untouched rather than half-upgraded.
//
// Adding a migration: append a new entry with the next number. Never edit or
// reorder an existing one — deployed databases have already recorded it as
// applied and would silently skip the change.

const MIGRATIONS = [
  {
    id: '001_initial_schema',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS users (
          id            TEXT PRIMARY KEY,
          full_name     TEXT NOT NULL,
          email         TEXT NOT NULL UNIQUE,
          phone_number  TEXT NOT NULL UNIQUE,
          password_hash TEXT NOT NULL,
          role          TEXT NOT NULL DEFAULT 'driver' CHECK (role IN ('driver', 'admin')),
          created_at    TEXT NOT NULL
        );

        CREATE UNIQUE INDEX IF NOT EXISTS idx_users_full_name_unique
          ON users (LOWER(full_name));

        CREATE TABLE IF NOT EXISTS vehicles (
          id           TEXT PRIMARY KEY,
          user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          type         TEXT NOT NULL,
          registration TEXT NOT NULL UNIQUE,
          created_at   TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS stations (
          id             TEXT PRIMARY KEY,
          name           TEXT NOT NULL,
          address        TEXT NOT NULL,
          city           TEXT NOT NULL,
          latitude       REAL NOT NULL,
          longitude      REAL NOT NULL,
          available_slots INTEGER NOT NULL,
          connector_type TEXT NOT NULL,
          price_per_kwh  REAL NOT NULL,
          data_source    TEXT,
          network_status TEXT
        );

        CREATE TABLE IF NOT EXISTS bookings (
          id                   TEXT PRIMARY KEY,
          user_id              TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          station_id           TEXT NOT NULL REFERENCES stations(id),
          station_name         TEXT NOT NULL,
          vehicle_type         TEXT NOT NULL,
          vehicle_registration TEXT NOT NULL,
          slot_time            TEXT NOT NULL,
          reservation_day      TEXT NOT NULL,
          created_at           TEXT NOT NULL,
          -- One reservation per vehicle per day.
          UNIQUE (vehicle_registration, reservation_day)
        );

        CREATE INDEX IF NOT EXISTS idx_bookings_station_day
          ON bookings (station_id, reservation_day);

        CREATE TABLE IF NOT EXISTS payments (
          id                   TEXT PRIMARY KEY,
          user_id              TEXT REFERENCES users(id) ON DELETE SET NULL,
          booking_id           TEXT,
          amount               REAL NOT NULL,
          method               TEXT NOT NULL,
          phone_number         TEXT NOT NULL,
          status               TEXT NOT NULL,
          encrypted_payload    TEXT NOT NULL,
          created_at           TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS wallet_transactions (
          id          TEXT PRIMARY KEY,
          user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          booking_id  TEXT,
          payment_id  TEXT,
          amount      REAL NOT NULL,
          type        TEXT NOT NULL CHECK (type IN ('refund', 'wallet_payment')),
          created_at  TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_wallet_transactions_user
          ON wallet_transactions (user_id, created_at);
      `);
    }
  },
  {
    // Adds the columns that back the simulated M-Pesa STK-push lifecycle.
    id: '002_payments_stkpush_columns',
    up(db) {
      const columns = db.prepare('PRAGMA table_info(payments)').all().map((column) => column.name);
      [
        ['checkout_request_id', 'TEXT'],
        ['merchant_request_id', 'TEXT'],
        ['mpesa_receipt_number', 'TEXT'],
        ['result_code', 'INTEGER'],
        ['result_desc', 'TEXT']
      ].forEach(([name, type]) => {
        if (!columns.includes(name)) {
          db.exec(`ALTER TABLE payments ADD COLUMN ${name} ${type}`);
        }
      });
    }
  },
  {
    // Widens the wallet_transactions CHECK constraint to allow top-ups and
    // withdrawals. SQLite cannot alter a CHECK, so the table is rebuilt.
    id: '003_wallet_transaction_types',
    up(db) {
      const tableSql = db.prepare(
        "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'wallet_transactions'"
      ).get()?.sql || '';

      if (tableSql && !tableSql.includes('withdrawal')) {
        db.exec(`
          ALTER TABLE wallet_transactions RENAME TO wallet_transactions_old;
          CREATE TABLE wallet_transactions (
            id          TEXT PRIMARY KEY,
            user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            booking_id  TEXT,
            payment_id  TEXT,
            amount      REAL NOT NULL,
            type        TEXT NOT NULL CHECK (type IN ('refund', 'wallet_payment', 'topup', 'withdrawal')),
            created_at  TEXT NOT NULL
          );
          INSERT INTO wallet_transactions (id, user_id, booking_id, payment_id, amount, type, created_at)
            SELECT id, user_id, booking_id, payment_id, amount, type, created_at FROM wallet_transactions_old;
          DROP TABLE wallet_transactions_old;
        `);
      }
    }
  },
  {
    // Persists the simulated outcome and its due time so the sweeper can settle
    // a payment after a restart, and records what the payment was for.
    id: '004_payment_sweeper_columns',
    up(db) {
      const columns = db.prepare('PRAGMA table_info(payments)').all().map((column) => column.name);
      [
        ['simulated_outcome', 'TEXT'],
        ['callback_due_at', 'INTEGER'],
        ['purpose', 'TEXT']
      ].forEach(([name, type]) => {
        if (!columns.includes(name)) {
          db.exec(`ALTER TABLE payments ADD COLUMN ${name} ${type}`);
        }
      });

      db.exec(`
        CREATE INDEX IF NOT EXISTS idx_payments_pending_callback
          ON payments (status, callback_due_at);
      `);
    }
  },
  {
    // Adds the fields needed to hold real charging-station data alongside the
    // simulated demo set, and to record where each station came from.
    //
    //   power_kw          charger output, required to estimate charging time
    //   operator          network operator (Kenya Power, TotalEnergies, ...)
    //   capacity          number of bays; distinct from live availability
    //   license           licence the record is used under (e.g. ODbL)
    //   attribution       attribution string required by that licence
    //   source            where the record came from (osm, ocm, manual, simulated)
    //   source_ref        upstream identifier, so re-imports can update in place
    //   last_verified_at  when a human last confirmed the record
    //   data_class        'simulated' | 'real' — drives the in-app disclosure
    id: '005_station_real_data_fields',
    up(db) {
      const columns = db.prepare('PRAGMA table_info(stations)').all().map((column) => column.name);
      [
        ['power_kw', 'REAL'],
        ['operator', 'TEXT'],
        ['capacity', 'INTEGER'],
        ['license', 'TEXT'],
        ['attribution', 'TEXT'],
        ['source', 'TEXT'],
        ['source_ref', 'TEXT'],
        ['last_verified_at', 'TEXT'],
        ['data_class', 'TEXT']
      ].forEach(([name, type]) => {
        if (!columns.includes(name)) {
          db.exec(`ALTER TABLE stations ADD COLUMN ${name} ${type}`);
        }
      });

      // Existing rows predate the real dataset, so they are simulated demo data.
      db.exec(`
        UPDATE stations SET data_class = 'simulated' WHERE data_class IS NULL;
      `);

      // Re-imports match on the upstream identifier. SQLite treats NULLs as
      // distinct, so simulated rows without a source_ref are unaffected.
      db.exec(`
        CREATE UNIQUE INDEX IF NOT EXISTS idx_stations_source_ref
          ON stations (source, source_ref);
        CREATE INDEX IF NOT EXISTS idx_stations_data_class
          ON stations (data_class);
      `);
    }
  },
  {
    // Verification workflow. An imported record is unverified until a human looks
    // at it, because OpenStreetMap is crowd-sourced and can be wrong (or point at
    // something that is not a charger at all). Only verified stations should be
    // presented to drivers as bookable reality.
    //
    //   verification_status  'unverified' | 'verified' | 'rejected'
    //   verified_at          when the last human review happened
    //   verified_by          who performed it
    //   verification_note    why it was accepted or rejected
    id: '006_station_verification',
    up(db) {
      const columns = db.prepare('PRAGMA table_info(stations)').all().map((column) => column.name);
      [
        ['verification_status', "TEXT NOT NULL DEFAULT 'unverified'"],
        ['verified_at', 'TEXT'],
        ['verified_by', 'TEXT'],
        ['verification_note', 'TEXT']
      ].forEach(([name, type]) => {
        if (!columns.includes(name)) {
          db.exec(`ALTER TABLE stations ADD COLUMN ${name} ${type}`);
        }
      });

      // Simulated demo rows are not part of the verification workflow; they are
      // labelled as simulated instead, which is a stronger signal than 'unverified'.
      db.exec(`
        UPDATE stations
           SET verification_status = 'not_applicable'
         WHERE data_class = 'simulated';
      `);

      db.exec(`
        CREATE INDEX IF NOT EXISTS idx_stations_verification
          ON stations (data_class, verification_status);
      `);
    }
  },
  {
    // Records the full verification vocabulary, adding the 'deferred' state.
    //
    //   unverified      imported, nobody has looked at it yet
    //   verified        reviewed and published to drivers
    //   deferred        plausible but not confirmable from the source data;
    //                   kept in the database, hidden from drivers, and
    //                   promotable later without re-importing
    //   rejected        evidence shows this is not a usable public charger
    //   not_applicable  simulated demo row, outside the workflow entirely
    //
    // The column already exists from migration 006 and is plain TEXT, so no
    // schema change is needed here. This migration exists to document the state
    // machine in the migration history and to backfill nothing: deferred rows
    // are only created by an explicit review decision.
    id: '007_station_verification_states',
    up(db) {
      // Guard against any row holding a state outside the documented set, which
      // would make the admin filters silently miss it.
      const valid = ['unverified', 'verified', 'deferred', 'rejected', 'not_applicable'];
      const placeholders = valid.map(() => '?').join(', ');
      const strays = db
        .prepare(`SELECT COUNT(*) AS c FROM stations WHERE verification_status NOT IN (${placeholders})`)
        .get(...valid).c;

      if (strays > 0) {
        // Treat an unrecognised state as un-reviewed rather than guessing.
        db.prepare(`
          UPDATE stations SET verification_status = 'unverified'
           WHERE verification_status NOT IN (${placeholders})
        `).run(...valid);
      }

      // Drivers are served from this predicate, so keep it indexed.
      db.exec(`
        CREATE INDEX IF NOT EXISTS idx_stations_published
          ON stations (data_class, verification_status, city);
      `);
    }
  },
  {
    // Evidence fields for reviewing an imported station.
    //
    // The first import captured only the fields the app needed to display, and
    // discarded the tags that actually let a reviewer decide whether a record is
    // real: a Wikidata link for the operator, the operator's website, and the
    // mapper's own warnings. Re-importing without these meant reviewing blind.
    //
    //   operator_wikidata  verified entity id for the operator (strong evidence)
    //   brand              brand name, when tagged separately from operator
    //   website            operator or site website
    //   phone              contact number, when tagged
    //   opening_hours      when the site is open
    //   osm_timestamp      when the OSM record was last edited (staleness signal)
    //   osm_version        OSM edit count for the record
    //   fixme              mapper's own note that something needs checking
    //   check_date         date the mapper last verified the site on the ground
    //   suspicious_reason  automatic flag when the name suggests a mis-tag
    id: '008_station_evidence_fields',
    up(db) {
      const columns = db.prepare('PRAGMA table_info(stations)').all().map((column) => column.name);
      [
        ['operator_wikidata', 'TEXT'],
        ['brand', 'TEXT'],
        ['website', 'TEXT'],
        ['phone', 'TEXT'],
        ['opening_hours', 'TEXT'],
        ['osm_timestamp', 'TEXT'],
        ['osm_version', 'INTEGER'],
        ['fixme', 'TEXT'],
        ['check_date', 'TEXT'],
        ['suspicious_reason', 'TEXT']
      ].forEach(([name, type]) => {
        if (!columns.includes(name)) {
          db.exec(`ALTER TABLE stations ADD COLUMN ${name} ${type}`);
        }
      });

      // The review queue is ordered by how much evidence a record carries, so a
      // reviewer can clear the confident cases first.
      db.exec(`
        CREATE INDEX IF NOT EXISTS idx_stations_evidence
          ON stations (data_class, verification_status, operator_wikidata);
      `);
    }
  },
  {
    // Adds the OSM contributor name for a record.
    //
    // This belongs with the other evidence columns in migration 008, but that
    // migration had already been applied to existing databases by the time the
    // field was needed, and an applied migration must never be edited (the
    // runner would skip it, leaving the column missing). It is added here
    // instead, which is what a new migration is for.
    //
    //   osm_user  the OSM account that last edited the record. Useful because a
    //             single contributor adding several stations at once is weaker
    //             evidence than independent contributors confirming each one.
    id: '009_station_osm_user',
    up(db) {
      const columns = db.prepare('PRAGMA table_info(stations)').all().map((column) => column.name);
      if (!columns.includes('osm_user')) {
        db.exec('ALTER TABLE stations ADD COLUMN osm_user TEXT');
      }
    }
  },
  {
    // Refresh tokens, so a session can outlive a short-lived access token and can
    // be revoked.
    //
    // A stateless JWT cannot be invalidated: once signed, it is valid until it
    // expires. That is acceptable for an 8-hour token in a demo and wrong for an
    // app handling payments, because a leaked token stays usable and a stolen
    // device cannot be signed out server-side.
    //
    // The design is rotating refresh tokens with reuse detection:
    //   - signing in issues a short-lived access token and a long-lived refresh token
    //   - each refresh issues a NEW refresh token and marks the old one used
    //   - presenting an already-used token means it was stolen or replayed, so the
    //     entire family is revoked rather than just that one token
    //
    // Column notes:
    //   token_hash     SHA-256 of the token. The token itself is never stored, so
    //                  a database leak does not yield usable credentials.
    //   family_id      groups a chain of rotations descended from one sign-in, so
    //                  reuse detection can revoke the whole chain at once.
    //   used_at        set when the token is exchanged. A non-null used_at on a
    //                  token presented again is the reuse signal.
    //   revoked_at     set when a token is retired (logout, reuse, or family revoke).
    //   replaced_by    the token that superseded this one, for auditing a chain.
    id: '010_refresh_tokens',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS refresh_tokens (
          id          TEXT PRIMARY KEY,
          user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          token_hash  TEXT NOT NULL UNIQUE,
          family_id   TEXT NOT NULL,
          issued_at   TEXT NOT NULL,
          expires_at  TEXT NOT NULL,
          used_at     TEXT,
          revoked_at  TEXT,
          replaced_by TEXT,
          -- Retention for support and abuse investigation. Kept minimal.
          user_agent  TEXT,
          ip_address  TEXT
        );

        -- A refresh presents only the token, so its hash is the lookup key.
        -- UNIQUE above already indexes it; this index serves the family
        -- revocation sweep.
        CREATE INDEX IF NOT EXISTS idx_refresh_tokens_family
          ON refresh_tokens (family_id);

        -- Listing or revoking every session for a user (sign out everywhere).
        CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user
          ON refresh_tokens (user_id, revoked_at);

        -- The expiry sweeper deletes dead rows.
        CREATE INDEX IF NOT EXISTS idx_refresh_tokens_expiry
          ON refresh_tokens (expires_at);
      `);
    }
  }
];

// Create the bookkeeping table that records which migrations have run.
function ensureMigrationsTable(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id          TEXT PRIMARY KEY,
      applied_at  TEXT NOT NULL
    );
  `);
}

// Apply every migration that has not been recorded yet. Returns the list of ids
// applied during this call so the caller can log what changed.
function runMigrations(db, { logger } = {}) {
  ensureMigrationsTable(db);

  const applied = new Set(
    db.prepare('SELECT id FROM schema_migrations').all().map((row) => row.id)
  );

  const recordMigration = db.prepare(
    'INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)'
  );

  const appliedNow = [];

  for (const migration of MIGRATIONS) {
    if (applied.has(migration.id)) continue;

    // Each migration is atomic: either it completes and is recorded, or the
    // transaction rolls back and nothing is marked as applied.
    const run = db.transaction(() => {
      migration.up(db);
      recordMigration.run(migration.id, new Date().toISOString());
    });

    run();
    appliedNow.push(migration.id);

    if (logger) logger.info('applied schema migration', { migration: migration.id });
  }

  return appliedNow;
}

// ---------------------------------------------------------------------------
// Database connection
// ---------------------------------------------------------------------------

// Resolve the database file location. The data directory is configurable so a
// container can point it at a mounted volume without changing code.
function resolveDatabasePath({ isTestRun, dbPath, dataDir }) {
  if (dbPath) return dbPath;
  if (isTestRun) return ':memory:';
  return path.join(dataDir, 'ev-locator.db');
}

// Open the database, apply pragmas, and bring the schema up to date. This is the
// single entry point used by the rest of the application.
function openDatabase({ dbPath, dataDir, isTestRun, logger } = {}) {
  const databasePath = resolveDatabasePath({
    isTestRun,
    dbPath: dbPath || process.env.DB_PATH,
    dataDir: dataDir || process.env.DB_DATA_DIR || path.join(__dirname, '..', 'data')
  });

  if (databasePath !== ':memory:') {
    fs.mkdirSync(path.dirname(databasePath), { recursive: true });
  }

  const db = new Database(databasePath);

  // WAL gives concurrent readers alongside a writer, which suits a web server.
  // foreign_keys must be enabled per connection, not stored in the file.
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  // Wait rather than failing immediately when another connection holds the write
  // lock; this matters in containers where a backup may run alongside the API.
  db.pragma('busy_timeout = 5000');

  const appliedNow = runMigrations(db, { logger });

  return { db, databasePath, appliedNow };
}

module.exports = {
  MIGRATIONS,
  runMigrations,
  openDatabase,
  resolveDatabasePath
};
