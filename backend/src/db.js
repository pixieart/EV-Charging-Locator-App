const path = require('path');
const config = require('./config');
const { openDatabase } = require('./migrations');
const { stations: seedStations } = require('./seedStations');

// Tests run against an isolated in-memory database so they never touch demo data.
// The running server uses a file so bookings survive a restart.
const isTestRun = config.isTest;

// Open the connection and bring the schema up to date. All schema definition and
// migration bookkeeping lives in migrations.js; this module is responsible for
// the seed data and the test reset helper. The data directory comes from config
// so DB_DATA_DIR is honoured consistently for the app and the backup script.
const { db, databasePath, appliedNow } = openDatabase({
  isTestRun,
  dbPath: process.env.DB_PATH,
  dataDir: config.dataDir
});

// Load the simulated station network. These 25 records are invented test data,
// not real Kenyan charging infrastructure, and are stamped data_class =
// 'simulated' so the API can disclose that. Inserts are keyed on id, so
// re-running never overwrites real imported stations (which use different ids).
function seedStationNetwork() {
  const insert = db.prepare(`
    INSERT OR REPLACE INTO stations
      (id, name, address, city, latitude, longitude, available_slots, connector_type, price_per_kwh,
       data_source, network_status, source, data_class, verification_status)
    VALUES
      (@id, @name, @address, @city, @latitude, @longitude, @availableSlots, @connectorType, @pricePerKwh,
       @dataSource, @networkStatus, 'simulated', 'simulated', 'not_applicable')
  `);

  const seedAll = db.transaction((rows) => {
    rows.forEach((station) => insert.run(station));
  });

  seedAll(seedStations);
}

if (!config.isProduction) {
  seedStationNetwork();
}

// Restore the database to its seeded baseline. Used by the test suite so each
// test starts from an identical state instead of accumulating earlier results.
//
// Stations are cleared along with user data: tests insert real stations to
// exercise the verification workflow, and leaving them behind would collide with
// the unique (source, source_ref) index on the next test.
function resetDatabase() {
  const reset = db.transaction(() => {
    db.prepare('DELETE FROM wallet_transactions').run();
    db.prepare('DELETE FROM payments').run();
    db.prepare('DELETE FROM bookings').run();
    db.prepare('DELETE FROM vehicles').run();
    db.prepare('DELETE FROM users').run();
    db.prepare('DELETE FROM stations').run();
  });
  reset();
  // Re-create the demo accounts and simulated station network tests rely on.
  seedStationNetwork();
  require('./seedAccounts').seedDemoAccounts();
}

module.exports = { db, databasePath, appliedNow, resetDatabase };
