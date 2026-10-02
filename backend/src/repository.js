const crypto = require('crypto');
const { db } = require('./db');

// Convert a joined user row into the shape the API returns to clients.
function mapUserRow(row, vehicles = []) {
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    phoneNumber: row.phone_number,
    role: row.role,
    createdAt: row.created_at,
    vehicles
  };
}

function listVehiclesForUser(userId) {
  return db
    .prepare('SELECT type, registration FROM vehicles WHERE user_id = ? ORDER BY created_at')
    .all(userId)
    .map((vehicle) => ({ type: vehicle.type, registration: vehicle.registration }));
}

// Public projection: deliberately excludes the password hash.
function publicUser(row) {
  return mapUserRow(row, listVehiclesForUser(row.id));
}

function findUserByEmail(email) {
  return db.prepare('SELECT * FROM users WHERE email = ?').get(email) || null;
}

function findUserById(id) {
  return db.prepare('SELECT * FROM users WHERE id = ?').get(id) || null;
}

function findUserNameConflict(fullName) {
  return db.prepare('SELECT id FROM users WHERE LOWER(full_name) = LOWER(?)').get(fullName) || null;
}

function findRegistrationOwner(registration) {
  return db.prepare('SELECT id FROM vehicles WHERE registration = ?').get(registration) || null;
}

// Create a user together with their vehicles in a single transaction.
function createUser({ fullName, email, phoneNumber, passwordHash, role = 'driver', vehicles = [] }) {
  const userId = `user-${crypto.randomUUID()}`;
  const now = new Date().toISOString();

  const insertUser = db.prepare(`
    INSERT INTO users (id, full_name, email, phone_number, password_hash, role, created_at)
    VALUES (@id, @fullName, @email, @phoneNumber, @passwordHash, @role, @createdAt)
  `);
  const insertVehicle = db.prepare(`
    INSERT INTO vehicles (id, user_id, type, registration, created_at)
    VALUES (@id, @userId, @type, @registration, @createdAt)
  `);

  const run = db.transaction(() => {
    insertUser.run({ id: userId, fullName, email, phoneNumber, passwordHash, role, createdAt: now });
    vehicles.forEach((vehicle, index) => {
      insertVehicle.run({
        id: `vehicle-${crypto.randomUUID()}`,
        userId,
        type: vehicle.type,
        registration: vehicle.registration,
        createdAt: new Date(Date.now() + index).toISOString()
      });
    });
  });

  run();
  return findUserById(userId);
}

function addVehicle(userId, { type, registration }) {
  db.prepare(`
    INSERT INTO vehicles (id, user_id, type, registration, created_at)
    VALUES (@id, @userId, @type, @registration, @createdAt)
  `).run({
    id: `vehicle-${crypto.randomUUID()}`,
    userId,
    type,
    registration,
    createdAt: new Date().toISOString()
  });
}

// Map a station row to the shape served to clients. The simulated/real split is
// surfaced through dataClass so the app can disclose which records are demo data
// rather than passing invented stations off as real infrastructure.
function mapStationRow(row) {
  return {
    id: row.id,
    name: row.name,
    address: row.address,
    city: row.city,
    latitude: row.latitude,
    longitude: row.longitude,
    // Legacy field: for simulated rows this is an invented number. For real rows
    // it mirrors capacity, because no live occupancy feed exists.
    availableSlots: row.available_slots,
    connectorType: row.connector_type,
    pricePerKwh: row.price_per_kwh,
    dataSource: row.data_source,
    networkStatus: row.network_status,
    // Real-data fields (null on simulated rows).
    powerKw: row.power_kw,
    operator: row.operator,
    capacity: row.capacity,
    license: row.license,
    attribution: row.attribution,
    source: row.source,
    lastVerifiedAt: row.last_verified_at,
    // 'simulated' | 'real'
    dataClass: row.data_class || 'simulated',
    // 'unverified' | 'verified' | 'rejected' | 'not_applicable' (simulated rows).
    // Only 'verified' stations should be presented to drivers as real.
    verificationStatus: row.verification_status || 'unverified',
    verifiedAt: row.verified_at || null,
    verifiedBy: row.verified_by || null,
    verificationNote: row.verification_note || null,

    // Review evidence. Surfaced so an administrator can judge a record without
    // leaving the console, and so an automatic mis-tag flag is visible.
    operatorWikidata: row.operator_wikidata || null,
    brand: row.brand || null,
    website: row.website || null,
    phone: row.phone || null,
    openingHours: row.opening_hours || null,
    osmTimestamp: row.osm_timestamp || null,
    osmVersion: row.osm_version || null,
    osmUser: row.osm_user || null,
    fixme: row.fixme || null,
    checkDate: row.check_date || null,
    suspiciousReason: row.suspicious_reason || null
  };
}

function listStations() {
  return db.prepare('SELECT * FROM stations ORDER BY id').all().map(mapStationRow);
}

// Only the simulated demo network, used by the offline seed and demos.
function listSimulatedStations() {
  return db
    .prepare("SELECT * FROM stations WHERE data_class = 'simulated' ORDER BY id")
    .all()
    .map(mapStationRow);
}

// Every real station regardless of review state. Used by the admin views and by
// the importer's reporting, never by the driver-facing endpoint.
function listRealStations() {
  return db
    .prepare("SELECT * FROM stations WHERE data_class = 'real' ORDER BY id")
    .all()
    .map(mapStationRow);
}

// Only verified real stations: what a driver should actually be shown.
function listVerifiedStations() {
  return db
    .prepare("SELECT * FROM stations WHERE data_class = 'real' AND verification_status = 'verified' ORDER BY id")
    .all()
    .map(mapStationRow);
}

// Real stations awaiting review, for the admin verification queue.
function listUnverifiedStations() {
  return db
    .prepare("SELECT * FROM stations WHERE data_class = 'real' AND verification_status = 'unverified' ORDER BY city, name")
    .all()
    .map(mapStationRow);
}

// Stations that were reviewed but could not be confirmed from the source data.
// They are retained and hidden, so a later check can promote them without a
// re-import.
function listDeferredStations() {
  return db
    .prepare("SELECT * FROM stations WHERE data_class = 'real' AND verification_status = 'deferred' ORDER BY city, name")
    .all()
    .map(mapStationRow);
}

// Record a human review decision on a station.
function setStationVerification(stationId, { status, note, verifiedBy }) {
  const now = new Date().toISOString();
  const result = db.prepare(`
    UPDATE stations
       SET verification_status = @status,
           verification_note = @note,
           verified_by = @verifiedBy,
           verified_at = @now,
           last_verified_at = @now
     WHERE id = @stationId
  `).run({ stationId, status, note: note || null, verifiedBy: verifiedBy || null, now });
  return result.changes > 0;
}

// Counts per verification state, for the admin dashboard.
function stationVerificationSummary() {
  return db.prepare(`
    SELECT data_class AS dataClass, verification_status AS verificationStatus, COUNT(*) AS count
      FROM stations
     GROUP BY data_class, verification_status
     ORDER BY data_class, verification_status
  `).all();
}

function findStationById(id) {
  return listStations().find((station) => station.id === id) || null;
}

function mapBookingRow(row) {
  return {
    id: row.id,
    stationId: row.station_id,
    stationName: row.station_name,
    slotTime: row.slot_time,
    userEmail: row.email,
    vehicleType: row.vehicle_type,
    vehicleRegistration: row.vehicle_registration,
    createdAt: row.created_at
  };
}

// Active bookings only: the future-facing list shown to a driver.
function listFutureBookingsForUser(userId) {
  return db
    .prepare(`
      SELECT b.*, u.email
      FROM bookings b
      JOIN users u ON u.id = b.user_id
      WHERE b.user_id = ? AND b.slot_time > ?
      ORDER BY b.slot_time
    `)
    .all(userId, new Date().toISOString())
    .map(mapBookingRow);
}

function listAllBookings() {
  return db
    .prepare('SELECT b.*, u.email FROM bookings b JOIN users u ON u.id = b.user_id')
    .all()
    .map(mapBookingRow);
}

function listBookingsForUser(userId) {
  return db
    .prepare(`
      SELECT b.*, u.email
      FROM bookings b
      JOIN users u ON u.id = b.user_id
      WHERE b.user_id = ?
    `)
    .all(userId)
    .map(mapBookingRow);
}

function listBookingsForStationDay(stationId, reservationDay) {
  return db
    .prepare('SELECT * FROM bookings WHERE station_id = ? AND reservation_day = ?')
    .all(stationId, reservationDay)
    .map(mapBookingRow);
}

// ---------------------------------------------------------------------------
// Refresh tokens
// ---------------------------------------------------------------------------
// Stored as a SHA-256 hash, never as the token itself, so a database leak does
// not hand an attacker a usable session. The hash is also the lookup key, which
// is why it is UNIQUE in the schema.

function createRefreshToken({ id, userId, tokenHash, familyId, issuedAt, expiresAt, userAgent, ipAddress }) {
  db.prepare(`
    INSERT INTO refresh_tokens
      (id, user_id, token_hash, family_id, issued_at, expires_at, used_at, revoked_at, replaced_by, user_agent, ip_address)
    VALUES
      (@id, @userId, @tokenHash, @familyId, @issuedAt, @expiresAt, NULL, NULL, NULL, @userAgent, @ipAddress)
  `).run({
    id,
    userId,
    tokenHash,
    familyId,
    issuedAt,
    expiresAt,
    userAgent: userAgent || null,
    ipAddress: ipAddress || null
  });
}

function findRefreshTokenByHash(tokenHash) {
  return db.prepare('SELECT * FROM refresh_tokens WHERE token_hash = ?').get(tokenHash) || null;
}

// Mark a token as exchanged and point it at its successor. Scoped to unused
// tokens so a concurrent double-spend cannot mark it twice.
function markRefreshTokenUsed(id, replacedById) {
  return db.prepare(`
    UPDATE refresh_tokens
       SET used_at = @now, replaced_by = @replacedById
     WHERE id = @id AND used_at IS NULL AND revoked_at IS NULL
  `).run({ id, replacedById, now: new Date().toISOString() }).changes;
}

function revokeRefreshToken(id, when = new Date().toISOString()) {
  return db.prepare(
    "UPDATE refresh_tokens SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL"
  ).run(when, id).changes;
}

// Revoke every token descended from one sign-in. Used when reuse is detected:
// a token presented twice means the chain is compromised, so the whole family is
// killed rather than just the replayed token.
function revokeRefreshTokenFamily(familyId) {
  return db.prepare(
    'UPDATE refresh_tokens SET revoked_at = @now WHERE family_id = @familyId AND revoked_at IS NULL'
  ).run({ familyId, now: new Date().toISOString() }).changes;
}

// Revoke every active session for a user ("sign out everywhere").
function revokeAllUserRefreshTokens(userId) {
  return db.prepare(
    'UPDATE refresh_tokens SET revoked_at = @now WHERE user_id = @userId AND revoked_at IS NULL'
  ).run({ userId, now: new Date().toISOString() }).changes;
}

// Active sessions for a user, for a session list or admin view. The token hash is
// deliberately not returned.
function listActiveRefreshTokens(userId) {
  return db.prepare(`
    SELECT id, family_id, issued_at, expires_at, user_agent, ip_address
      FROM refresh_tokens
     WHERE user_id = ? AND revoked_at IS NULL AND used_at IS NULL AND expires_at > ?
     ORDER BY issued_at DESC
  `).all(userId, new Date().toISOString());
}

// Housekeeping: drop rows that are long dead so the table does not grow without
// bound. Keeps anything still referenced, and anything revoked recently enough
// to matter for abuse investigation.
function pruneRefreshTokens(retentionDays = 30) {
  const cutoff = new Date(Date.now() - retentionDays * 24 * 3600 * 1000).toISOString();
  return db.prepare(`
    DELETE FROM refresh_tokens
     WHERE (expires_at < @now AND revoked_at IS NULL AND used_at IS NULL)
        OR (revoked_at IS NOT NULL AND revoked_at < @cutoff)
  `).run({ now: new Date().toISOString(), cutoff }).changes;
}

function createBooking(booking) {
  db.prepare(`
    INSERT INTO bookings
      (id, user_id, station_id, station_name, vehicle_type, vehicle_registration, slot_time, reservation_day, created_at)
    VALUES
      (@id, @userId, @stationId, @stationName, @vehicleType, @vehicleRegistration, @slotTime, @reservationDay, @createdAt)
  `).run(booking);
  return { ...booking };
}

function createPayment(payment) {
  db.prepare(`
    INSERT INTO payments
      (id, user_id, booking_id, amount, method, phone_number, status, encrypted_payload,
       checkout_request_id, merchant_request_id, mpesa_receipt_number, result_code, result_desc,
       simulated_outcome, callback_due_at, purpose, created_at)
    VALUES
      (@id, @userId, @bookingId, @amount, @method, @phoneNumber, @status, @encryptedPayload,
       @checkoutRequestId, @merchantRequestId, @mpesaReceiptNumber, @resultCode, @resultDesc,
       @simulatedOutcome, @callbackDueAt, @purpose, @createdAt)
  `).run({
    checkoutRequestId: null,
    merchantRequestId: null,
    mpesaReceiptNumber: null,
    resultCode: null,
    resultDesc: null,
    simulatedOutcome: null,
    callbackDueAt: null,
    purpose: null,
    ...payment
  });
  return { ...payment };
}

// Payments whose simulated callback is due but which are still pending. The
// sweeper settles these so a restart (which clears in-process timers) cannot
// strand a payment forever.
function listDuePendingPayments(now = Date.now()) {
  return db.prepare(`
    SELECT * FROM payments
    WHERE status = 'pending'
      AND callback_due_at IS NOT NULL
      AND callback_due_at <= ?
    ORDER BY callback_due_at
  `).all(now);
}

function findPaymentForBooking(userId, bookingId) {
  return db.prepare(`
    SELECT * FROM payments
    WHERE user_id = ? AND booking_id = ? AND status = 'succeeded'
    ORDER BY created_at DESC LIMIT 1
  `).get(userId, bookingId);
}

function findPaymentById(id) {
  return db.prepare('SELECT * FROM payments WHERE id = ?').get(id);
}

function findPaymentByCheckoutRequestId(checkoutRequestId) {
  return db.prepare('SELECT * FROM payments WHERE checkout_request_id = ?').get(checkoutRequestId);
}

// Record the outcome delivered by the simulated M-Pesa callback.
function updatePaymentResult(id, { status, mpesaReceiptNumber, resultCode, resultDesc, encryptedPayload }) {
  db.prepare(`
    UPDATE payments
    SET status = @status,
        mpesa_receipt_number = @mpesaReceiptNumber,
        result_code = @resultCode,
        result_desc = @resultDesc,
        encrypted_payload = COALESCE(@encryptedPayload, encrypted_payload)
    WHERE id = @id AND status = 'pending'
  `).run({ id, status, mpesaReceiptNumber, resultCode, resultDesc, encryptedPayload });
}

function markPaymentRefunded(paymentId) {
  db.prepare("UPDATE payments SET status = 'refunded' WHERE id = ? AND status = 'succeeded'").run(paymentId);
}

function deleteBookingForUser(bookingId, userId) {
  return db.prepare('DELETE FROM bookings WHERE id = ? AND user_id = ?').run(bookingId, userId).changes;
}

function createWalletTransaction(transaction) {
  db.prepare(`
    INSERT INTO wallet_transactions (id, user_id, booking_id, payment_id, amount, type, created_at)
    VALUES (@id, @userId, @bookingId, @paymentId, @amount, @type, @createdAt)
  `).run(transaction);
}

function walletBalance(userId) {
  return db.prepare('SELECT COALESCE(SUM(amount), 0) AS balance FROM wallet_transactions WHERE user_id = ?').get(userId).balance;
}

function listWalletTransactions(userId) {
  return db.prepare(`
    SELECT id, booking_id, payment_id, amount, type, created_at
    FROM wallet_transactions WHERE user_id = ? ORDER BY created_at DESC
  `).all(userId).map((row) => ({
    id: row.id, bookingId: row.booking_id, paymentId: row.payment_id,
    amount: row.amount, type: row.type, createdAt: row.created_at
  }));
}

// Admin reporting: every registered driver with their activity counts.
function listRegisteredUsersWithActivity() {
  return db
    .prepare(`
      SELECT
        u.id,
        u.full_name,
        u.email,
        u.phone_number,
        u.role,
        u.created_at,
        (SELECT COUNT(*) FROM vehicles v WHERE v.user_id = u.id) AS vehicle_count,
        (SELECT COUNT(*) FROM bookings b WHERE b.user_id = u.id) AS booking_count,
        (SELECT COUNT(*) FROM payments p WHERE p.user_id = u.id) AS payment_count,
        (SELECT COALESCE(SUM(p.amount), 0) FROM payments p WHERE p.user_id = u.id) AS total_paid
      FROM users u
      ORDER BY u.created_at DESC
    `)
    .all()
    .map((row) => ({
      id: row.id,
      fullName: row.full_name,
      email: row.email,
      phoneNumber: row.phone_number,
      role: row.role,
      createdAt: row.created_at,
      vehicleCount: row.vehicle_count,
      bookingCount: row.booking_count,
      paymentCount: row.payment_count,
      totalPaidKes: row.total_paid
    }));
}

// Vehicles for every user, used to enrich the admin table.
function listAllVehiclesByUser() {
  const rows = db
    .prepare('SELECT user_id, type, registration FROM vehicles ORDER BY created_at')
    .all();
  return rows.reduce((accumulator, row) => {
    accumulator[row.user_id] = accumulator[row.user_id] || [];
    accumulator[row.user_id].push({ type: row.type, registration: row.registration });
    return accumulator;
  }, {});
}

module.exports = {
  publicUser,
  mapUserRow,
  findUserByEmail,
  findUserById,
  findUserNameConflict,
  findRegistrationOwner,
  createUser,
  addVehicle,
  listVehiclesForUser,
  listStations,
  listSimulatedStations,
  listRealStations,
  listVerifiedStations,
  listUnverifiedStations,
  listDeferredStations,
  setStationVerification,
  stationVerificationSummary,
  mapStationRow,
  findStationById,
  listFutureBookingsForUser,
  listAllBookings,
  listBookingsForUser,
  listBookingsForStationDay,
  createBooking,
  createRefreshToken,
  findRefreshTokenByHash,
  markRefreshTokenUsed,
  revokeRefreshToken,
  revokeRefreshTokenFamily,
  revokeAllUserRefreshTokens,
  listActiveRefreshTokens,
  pruneRefreshTokens,
  createPayment,
  listDuePendingPayments,
  findPaymentForBooking,
  findPaymentById,
  findPaymentByCheckoutRequestId,
  updatePaymentResult,
  markPaymentRefunded,
  deleteBookingForUser,
  createWalletTransaction,
  walletBalance,
  listWalletTransactions,
  listRegisteredUsersWithActivity,
  listAllVehiclesByUser
};
