const test = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const { app } = require("../src/app");
const { resetDatabase, db } = require("../src/db");
const config = require("../src/config");
const { APPROVE, DEFER } = require("../scripts/station-reviews");

// Station verification workflow. Imported crowd-sourced data is untrusted until a
// human reviews it, so these tests protect the rule that an unverified station is
// never shown to a driver.

test.beforeEach(() => {
  resetDatabase();
});

test("keeps venues with unconfirmed chargers out of the approved station set", () => {
  const venueRefs = [
    "node/14081668711",
    "node/14081618851",
    "node/14080077645",
    "node/14080077466",
    "node/14080084351",
  ];

  for (const ref of venueRefs) {
    assert.ok(!APPROVE.some((station) => station.ref === ref));
    assert.ok(DEFER.some((station) => station.ref === ref));
  }
});

function insertUnverifiedStation(id = "osm-node-test-1") {
  db.prepare(
    `
    INSERT INTO stations (id, name, address, city, latitude, longitude, available_slots, connector_type,
      price_per_kwh, data_source, network_status, power_kw, operator, capacity, license, attribution,
      source, source_ref, last_verified_at, data_class, verification_status)
    VALUES (@id, 'Test Real Charger', 'Test Road, Nairobi', 'Nairobi', -1.29, 36.82, 4, 'CCS', 0,
      'OpenStreetMap', 'Operated by BasiGo', 50, 'BasiGo', 4, 'ODbL-1.0', '(c) OpenStreetMap contributors',
      'osm', @ref, NULL, 'real', 'unverified')
  `,
  ).run({ id, ref: `node/${id}` });
}

async function tokens() {
  const driver = await request(app)
    .post("/api/auth/login")
    .send({ email: "demo@ev.app", password: "password123" });
  const admin = await request(app)
    .post("/api/auth/login")
    .send({ email: "admin@ev.app", password: "adminpassword123" });
  return { driver: driver.body.token, admin: admin.body.token };
}

test("hides an unverified imported station from drivers", async () => {
  insertUnverifiedStation();
  const { driver } = await tokens();

  const response = await request(app)
    .get("/api/stations")
    .set("Authorization", `Bearer ${driver}`);

  assert.equal(response.status, 200);
  assert.ok(!response.body.some((station) => station.id === "osm-node-test-1"));
  assert.ok(
    response.body.every((station) => station.dataClass === "simulated"),
  );
});

test("lists unverified stations in the admin queue", async () => {
  insertUnverifiedStation();
  const { admin } = await tokens();

  const response = await request(app)
    .get("/api/admin/stations/unverified")
    .set("Authorization", `Bearer ${admin}`);

  assert.equal(response.status, 200);
  assert.equal(response.body.count, 1);
  assert.equal(response.body.stations[0].verificationStatus, "unverified");
});

test("refuses verification attempts from a non-admin", async () => {
  insertUnverifiedStation();
  const { driver } = await tokens();

  const response = await request(app)
    .post("/api/admin/stations/osm-node-test-1/verify")
    .set("Authorization", `Bearer ${driver}`)
    .send({ status: "verified" });

  assert.equal(response.status, 403);
});

test("serves a station to drivers once an admin verifies it", async () => {
  insertUnverifiedStation();
  const { driver, admin } = await tokens();

  const verify = await request(app)
    .post("/api/admin/stations/osm-node-test-1/verify")
    .set("Authorization", `Bearer ${admin}`)
    .send({ status: "verified", note: "Confirmed onsite" });

  assert.equal(verify.status, 200);
  assert.equal(verify.body.station.verificationStatus, "verified");
  assert.equal(verify.body.station.verifiedBy, "admin@ev.app");
  assert.equal(verify.body.station.verificationNote, "Confirmed onsite");
  assert.ok(verify.body.station.verifiedAt);

  const list = await request(app)
    .get("/api/stations")
    .set("Authorization", `Bearer ${driver}`);
  assert.ok(list.body.some((station) => station.id === "osm-node-test-1"));
});

test("removes a station from drivers when it is rejected", async () => {
  insertUnverifiedStation();
  const { driver, admin } = await tokens();

  await request(app)
    .post("/api/admin/stations/osm-node-test-1/verify")
    .set("Authorization", `Bearer ${admin}`)
    .send({ status: "verified" });

  await request(app)
    .post("/api/admin/stations/osm-node-test-1/verify")
    .set("Authorization", `Bearer ${admin}`)
    .send({ status: "rejected", note: "Not a charging station" });

  const list = await request(app)
    .get("/api/stations")
    .set("Authorization", `Bearer ${driver}`);
  assert.ok(!list.body.some((station) => station.id === "osm-node-test-1"));
});

test("rejects an unknown verification status", async () => {
  insertUnverifiedStation();
  const { admin } = await tokens();

  const response = await request(app)
    .post("/api/admin/stations/osm-node-test-1/verify")
    .set("Authorization", `Bearer ${admin}`)
    .send({ status: "approved" });

  assert.equal(response.status, 400);
});

test("refuses to run the verification workflow on a simulated station", async () => {
  const { admin } = await tokens();

  const response = await request(app)
    .post("/api/admin/stations/station-001/verify")
    .set("Authorization", `Bearer ${admin}`)
    .send({ status: "verified" });

  assert.equal(response.status, 409);
  assert.match(response.body.message, /simulated/i);
});

test("reports the real versus simulated split in the dataset metadata", async () => {
  insertUnverifiedStation();
  const { driver, admin } = await tokens();

  // Before verification the station is excluded, so the counts reflect only
  // what the app actually serves.
  const before = await request(app)
    .get("/api/stations/meta")
    .set("Authorization", `Bearer ${driver}`);
  assert.equal(before.body.real, 0);
  assert.equal(before.body.simulated, 25);
  assert.equal(before.body.containsSimulatedData, true);
  assert.equal(before.body.pendingVerification, 1);
  assert.equal(before.body.availabilityKind, "capacity");

  await request(app)
    .post("/api/admin/stations/osm-node-test-1/verify")
    .set("Authorization", `Bearer ${admin}`)
    .send({ status: "verified" });

  const after = await request(app)
    .get("/api/stations/meta")
    .set("Authorization", `Bearer ${driver}`);
  assert.equal(after.body.real, 1);
  assert.equal(after.body.simulated, 25);
  assert.equal(after.body.pendingVerification, 0);
  assert.ok(after.body.attributions.length >= 1);
});

test("marks simulated stations as not applicable to verification", async () => {
  const { driver } = await tokens();
  const list = await request(app)
    .get("/api/stations")
    .set("Authorization", `Bearer ${driver}`);

  assert.equal(list.body.length, 25);
  assert.ok(
    list.body.every(
      (station) => station.verificationStatus === "not_applicable",
    ),
  );
});

test("production exposes only verified real stations and blocks capacity-only bookings", async () => {
  insertUnverifiedStation("osm-node-production-unverified");
  insertUnverifiedStation("osm-node-production-verified");
  db.prepare("UPDATE stations SET verification_status = 'verified' WHERE id = ?")
    .run("osm-node-production-verified");

  const { driver } = await tokens();
  const wasProduction = config.isProduction;
  config.isProduction = true;

  try {
    const list = await request(app)
      .get("/api/stations")
      .set("Authorization", `Bearer ${driver}`);
    assert.equal(list.status, 200);
    assert.deepEqual(list.body.map((station) => station.id), ["osm-node-production-verified"]);
    assert.equal(list.body[0].availabilityKind, "capacity");
    assert.equal(list.body[0].isBookable, false);

    const hiddenDetails = await request(app)
      .get("/api/stations/osm-node-production-unverified")
      .set("Authorization", `Bearer ${driver}`);
    assert.equal(hiddenDetails.status, 404);

    const booking = await request(app)
      .post("/api/bookings")
      .set("Authorization", `Bearer ${driver}`)
      .send({
        stationId: "osm-node-production-verified",
        slotTime: new Date(Date.now() + 86400000).toISOString(),
        vehicleType: "Saloon Car",
        vehicleRegistration: "KAA 123A"
      });
    assert.equal(booking.status, 409);
    assert.match(booking.body.message, /live availability/i);
  } finally {
    config.isProduction = wasProduction;
  }
});

// A deferred station is one that was reviewed but could not be confirmed from the
// source data. It must be retained for a later decision while staying hidden from
// drivers, so a re-import never forces the review work to be redone.
test('keeps a deferred station hidden but promotable', async () => {
  insertUnverifiedStation('osm-node-deferred-1');
  const { driver, admin } = await tokens();

  const defer = await request(app)
    .post('/api/admin/stations/osm-node-deferred-1/verify')
    .set('Authorization', `Bearer ${admin}`)
    .send({ status: 'deferred', note: 'Could not confirm from source data' });

  assert.equal(defer.status, 200);
  assert.equal(defer.body.station.verificationStatus, 'deferred');

  // Hidden from drivers.
  const hidden = await request(app).get('/api/stations').set('Authorization', `Bearer ${driver}`);
  assert.ok(!hidden.body.some((station) => station.id === 'osm-node-deferred-1'));

  // Still visible to an administrator, with the reason recorded.
  const queue = await request(app)
    .get('/api/admin/stations/deferred')
    .set('Authorization', `Bearer ${admin}`);
  assert.equal(queue.body.count, 1);
  assert.equal(queue.body.stations[0].verificationNote, 'Could not confirm from source data');

  // Promotable later without any re-import.
  await request(app)
    .post('/api/admin/stations/osm-node-deferred-1/verify')
    .set('Authorization', `Bearer ${admin}`)
    .send({ status: 'verified', note: 'Confirmed onsite' });

  const published = await request(app).get('/api/stations').set('Authorization', `Bearer ${driver}`);
  assert.ok(published.body.some((station) => station.id === 'osm-node-deferred-1'));
});

// Deferrals are counted in the dataset metadata so the app can explain why the
// published network is smaller than the number of records held.
test('reports deferred stations in the dataset metadata', async () => {
  insertUnverifiedStation('osm-node-deferred-2');
  const { driver, admin } = await tokens();

  await request(app)
    .post('/api/admin/stations/osm-node-deferred-2/verify')
    .set('Authorization', `Bearer ${admin}`)
    .send({ status: 'deferred' });

  const meta = await request(app).get('/api/stations/meta').set('Authorization', `Bearer ${driver}`);
  assert.equal(meta.body.deferred, 1);
  assert.equal(meta.body.real, 0);
  assert.equal(meta.body.pendingVerification, 0);
});
