const test = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const { app } = require("../src/app");
const { resetDatabase, db } = require("../src/db");

// Session lifecycle: short-lived access tokens with revocable, rotating refresh
// tokens. These tests protect the two properties that make the design worth
// having — that a session can be ended server-side, and that a replayed refresh
// token is detected rather than honoured.

test.beforeEach(() => {
  resetDatabase();
});

async function signIn() {
  const response = await request(app)
    .post("/api/auth/login")
    .send({ email: "demo@ev.app", password: "password123" });
  return response.body;
}

test("sign-in returns an access token and a refresh token", async () => {
  const body = await signIn();

  assert.ok(body.token, "access token present");
  assert.ok(body.accessToken, "accessToken alias present");
  assert.ok(body.refreshToken, "refresh token present");
  assert.ok(body.refreshTokenExpiresAt, "refresh expiry present");
  assert.equal(body.user.email, "demo@ev.app");

  // The two tokens must differ: a refresh token that doubles as an access token
  // would carry the revocation problem straight back.
  assert.notEqual(body.token, body.refreshToken);

  // The refresh token is stored hashed, never in the clear.
  const stored = db.prepare("SELECT token_hash FROM refresh_tokens").all();
  assert.equal(stored.length, 1);
  assert.notEqual(stored[0].token_hash, body.refreshToken);
  assert.equal(stored[0].token_hash.length, 64, "sha-256 hex");
});

test("refreshing returns a new access token and rotates the refresh token", async () => {
  const first = await signIn();

  const refreshed = await request(app)
    .post("/api/auth/refresh")
    .send({ refreshToken: first.refreshToken });

  assert.equal(refreshed.status, 200);
  assert.ok(refreshed.body.token);
  assert.ok(refreshed.body.refreshToken);

  // Rotation: a different refresh token comes back, and the old one is consumed.
  assert.notEqual(refreshed.body.refreshToken, first.refreshToken);

  const original = db
    .prepare(
      "SELECT used_at, replaced_by FROM refresh_tokens ORDER BY issued_at LIMIT 1",
    )
    .get();
  assert.ok(original.used_at, "original marked used");
  assert.ok(original.replaced_by, "original points at its successor");
});

test("the rotated refresh token keeps the same family", async () => {
  const first = await signIn();
  await request(app)
    .post("/api/auth/refresh")
    .send({ refreshToken: first.refreshToken });

  const families = db
    .prepare("SELECT DISTINCT family_id FROM refresh_tokens")
    .all();
  assert.equal(families.length, 1, "one family across the rotation");

  // Signing in again must start a separate family, so sessions are independent.
  await signIn();
  const familiesAfter = db
    .prepare("SELECT DISTINCT family_id FROM refresh_tokens")
    .all();
  assert.equal(familiesAfter.length, 2, "second sign-in is its own family");
});

test("reusing a consumed refresh token revokes the whole family", async () => {
  const first = await signIn();

  // First exchange succeeds and consumes the original.
  const ok = await request(app)
    .post("/api/auth/refresh")
    .send({ refreshToken: first.refreshToken });
  assert.equal(ok.status, 200);

  // Replaying the original is the compromise signal.
  const replay = await request(app)
    .post("/api/auth/refresh")
    .send({ refreshToken: first.refreshToken });
  assert.equal(replay.status, 401);
  assert.equal(replay.body.reason, "reuse_detected");

  // Every token in the family is now revoked, including the legitimate successor,
  // because we cannot tell which holder was the attacker.
  const successor = await request(app)
    .post("/api/auth/refresh")
    .send({ refreshToken: ok.body.refreshToken });
  assert.equal(successor.status, 401, "successor is dead too");
  assert.equal(successor.body.reason, "revoked");
});

test("logging out revokes the refresh token so the session cannot be renewed", async () => {
  const session = await signIn();

  const logout = await request(app)
    .post("/api/auth/logout")
    .send({ refreshToken: session.refreshToken });
  assert.equal(logout.status, 200);

  // The refresh token is dead, so the client cannot obtain a new access token.
  const afterLogout = await request(app)
    .post("/api/auth/refresh")
    .send({ refreshToken: session.refreshToken });
  assert.equal(afterLogout.status, 401);
  assert.equal(afterLogout.body.reason, "revoked");
});

test("logging out is idempotent and never fails the caller", async () => {
  const session = await signIn();

  const first = await request(app)
    .post("/api/auth/logout")
    .send({ refreshToken: session.refreshToken });
  const second = await request(app)
    .post("/api/auth/logout")
    .send({ refreshToken: session.refreshToken });
  const unknown = await request(app)
    .post("/api/auth/logout")
    .send({ refreshToken: "not-a-real-token" });

  assert.equal(first.status, 200);
  assert.equal(second.status, 200, "logging out twice is not an error");
  assert.equal(unknown.status, 200, "an unknown token is not an error");
});

test("an unknown refresh token is refused", async () => {
  const response = await request(app)
    .post("/api/auth/refresh")
    .send({ refreshToken: "forged-token" });
  assert.equal(response.status, 401);
  assert.equal(response.body.reason, "unknown_token");
});

test("a missing refresh token is a bad request, not a 401", async () => {
  const response = await request(app).post("/api/auth/refresh").send({});
  assert.equal(response.status, 400);
});

test("an expired refresh token is refused and revoked", async () => {
  const session = await signIn();

  // Age the token past its expiry rather than waiting 30 days.
  db.prepare("UPDATE refresh_tokens SET expires_at = ?").run(
    new Date(Date.now() - 1000).toISOString(),
  );

  const response = await request(app)
    .post("/api/auth/refresh")
    .send({ refreshToken: session.refreshToken });
  assert.equal(response.status, 401);
  assert.equal(response.body.reason, "expired");

  const row = db.prepare("SELECT revoked_at FROM refresh_tokens LIMIT 1").get();
  assert.ok(row.revoked_at, "expired token is revoked so it cannot linger");
});

test("logout-all revokes every session for the account", async () => {
  const first = await signIn();
  const second = await signIn();

  const revoked = await request(app)
    .post("/api/auth/logout-all")
    .set("Authorization", `Bearer ${second.token}`);

  assert.equal(revoked.status, 200);
  assert.equal(revoked.body.revokedCount, 2);

  // Both sessions are now unable to renew.
  for (const session of [first, second]) {
    const attempt = await request(app)
      .post("/api/auth/refresh")
      .send({ refreshToken: session.refreshToken });
    assert.equal(attempt.status, 401);
  }
});

test("listing sessions does not expose token material", async () => {
  const session = await signIn();

  const response = await request(app)
    .get("/api/auth/sessions")
    .set("Authorization", `Bearer ${session.token}`);

  assert.equal(response.status, 200);
  assert.equal(response.body.sessions.length, 1);

  const listed = response.body.sessions[0];
  assert.ok(listed.issued_at);
  assert.equal(listed.token_hash, undefined, "no hash exposed");
  assert.equal(listed.token, undefined, "no token exposed");
});

test("the access token carries the role used for authorisation", async () => {
  const admin = await request(app)
    .post("/api/auth/login")
    .send({ email: "admin@ev.app", password: "adminpassword123" });

  // The admin-only endpoint must accept the new token type.
  const users = await request(app)
    .get("/api/admin/users")
    .set("Authorization", `Bearer ${admin.body.token}`);

  assert.equal(users.status, 200);
  assert.ok(Array.isArray(users.body.users));
});

test("registration also issues a refresh token", async () => {
  const response = await request(app)
    .post("/api/auth/register")
    .send({
      fullName: "Refresh Tester",
      email: "refresh.tester@example.com",
      phoneNumber: "0700000999",
      password: "securepass123",
      vehicles: [{ type: "SUV", registration: "KRT 999T" }],
    });

  assert.equal(response.status, 201);
  assert.ok(response.body.token);
  assert.ok(response.body.refreshToken);

  const usable = await request(app)
    .post("/api/auth/refresh")
    .send({ refreshToken: response.body.refreshToken });
  assert.equal(usable.status, 200);
});
