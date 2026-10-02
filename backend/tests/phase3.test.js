const test = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const { app, sweeper } = require("../src/app");
const { resetDatabase, db } = require("../src/db");

test.beforeEach(() => {
  resetDatabase();
});

// Health and readiness probes answer different questions and must not be conflated.
test("exposes separate liveness and readiness probes", async () => {
  const health = await request(app).get("/health");
  assert.equal(health.status, 200);
  assert.equal(health.body.status, "ok");

  const ready = await request(app).get("/ready");
  assert.equal(ready.status, 200);
  assert.equal(ready.body.status, "ready");
  assert.equal(ready.body.database, "ok");
});

// Every response carries a correlation id, and an inbound one is preserved so a
// trace can span the proxy and the API.
test("assigns a request id and honours an inbound one", async () => {
  const generated = await request(app).get("/health");
  assert.ok(generated.headers["x-request-id"]);
  assert.match(generated.headers["x-request-id"], /^[0-9a-f-]{36}$/);

  const forwarded = await request(app)
    .get("/health")
    .set("X-Request-Id", "trace-abc-123");
  assert.equal(forwarded.headers["x-request-id"], "trace-abc-123");
});

// The core recovery guarantee: a payment left pending is settled by the sweeper
// even though no in-process timer exists for it. This simulates what happens
// after a restart, where only the database row survives.
test("settles a payment that was left pending, without any in-process timer", async () => {
  const login = await request(app)
    .post("/api/auth/login")
    .send({ email: "demo@ev.app", password: "password123" });
  const token = login.body.token;

  // Insert a pending payment row directly, representing a request whose process
  // died before its callback fired. No timer is registered for it.
  const dueAt = Date.now() - 1000;
  db.prepare(
    `
    INSERT INTO payments
      (id, user_id, booking_id, amount, method, phone_number, status, encrypted_payload,
       checkout_request_id, simulated_outcome, callback_due_at, purpose, created_at)
    VALUES
      (@id, (SELECT id FROM users WHERE email = 'demo@ev.app'), NULL, 400, 'M-Pesa', '0712345678',
       'pending', 'placeholder', 'ws_CO_recovery_test', 'success', @dueAt, 'wallet_topup', @createdAt)
  `,
  ).run({
    id: "payment-recovery-1",
    dueAt,
    createdAt: new Date().toISOString(),
  });

  const before = await request(app)
    .get("/api/payments/ws_CO_recovery_test/status")
    .set("Authorization", `Bearer ${token}`);
  assert.equal(before.body.status, "pending");

  // Drive the sweeper directly rather than waiting on the interval.
  const settledCount = sweeper.runNow();
  assert.ok(settledCount >= 1, "sweeper should settle the overdue payment");

  const after = await request(app)
    .get("/api/payments/ws_CO_recovery_test/status")
    .set("Authorization", `Bearer ${token}`);
  assert.equal(after.body.status, "succeeded");
  assert.match(after.body.mpesaReceiptNumber, /^Q[A-Z0-9]{9}$/);

  // The successful wallet top-up must be credited exactly once.
  const wallet = await request(app)
    .get("/api/wallet")
    .set("Authorization", `Bearer ${token}`);
  const topups = wallet.body.transactions.filter(
    (entry) => entry.type === "topup",
  );
  assert.equal(topups.length, 1);
  assert.equal(topups[0].amount, 400);
});

// Running the sweeper twice must not double-credit the wallet: the settlement
// and the ledger entry are both keyed on the payment.
test("is idempotent when the sweeper runs repeatedly", async () => {
  const login = await request(app)
    .post("/api/auth/login")
    .send({ email: "demo@ev.app", password: "password123" });
  const token = login.body.token;

  db.prepare(
    `
    INSERT INTO payments
      (id, user_id, booking_id, amount, method, phone_number, status, encrypted_payload,
       checkout_request_id, simulated_outcome, callback_due_at, purpose, created_at)
    VALUES
      (@id, (SELECT id FROM users WHERE email = 'demo@ev.app'), NULL, 250, 'M-Pesa', '0712345678',
       'pending', 'placeholder', 'ws_CO_idem_test', 'success', @dueAt, 'wallet_topup', @createdAt)
  `,
  ).run({
    id: "payment-idem-1",
    dueAt: Date.now() - 1000,
    createdAt: new Date().toISOString(),
  });

  sweeper.runNow();
  sweeper.runNow();
  sweeper.runNow();

  const wallet = await request(app)
    .get("/api/wallet")
    .set("Authorization", `Bearer ${token}`);
  const topups = wallet.body.transactions.filter(
    (entry) => entry.type === "topup",
  );
  assert.equal(topups.length, 1, "wallet must be credited exactly once");
  assert.equal(wallet.body.balance, 250);
});

// A payment whose callback is not yet due must be left untouched.
test("does not settle a payment whose callback time is still in the future", async () => {
  db.prepare(
    `
    INSERT INTO payments
      (id, user_id, booking_id, amount, method, phone_number, status, encrypted_payload,
       checkout_request_id, simulated_outcome, callback_due_at, purpose, created_at)
    VALUES
      (@id, NULL, NULL, 100, 'M-Pesa', '0712345678',
       'pending', 'placeholder', 'ws_CO_future_test', 'success', @dueAt, 'booking_payment', @createdAt)
  `,
  ).run({
    id: "payment-future-1",
    dueAt: Date.now() + 60000,
    createdAt: new Date().toISOString(),
  });

  sweeper.runNow();

  const row = db
    .prepare("SELECT status FROM payments WHERE id = ?")
    .get("payment-future-1");
  assert.equal(row.status, "pending");
});
