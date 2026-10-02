const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { db } = require('./db');
const config = require('./config');
const authTokens = require('./authTokens');
const logger = require('./logger');
const { hashPassword } = require('./seedAccounts');
const repository = require('./repository');

const path = require('path');
const paymentSweeper = require('./paymentSweeper');

const app = express();

// Behind a reverse proxy (nginx, Render, Fly, etc.) we want the real client IP
// for rate limiting. This is opt-in so Express does not blindly trust a spoofed
// X-Forwarded-For header when the app is exposed directly.
if (config.isProduction || /^(1|true|yes)$/i.test(process.env.TRUST_PROXY || '')) {
  app.set('trust proxy', 1);
}

// Security headers. The API itself serves JSON, so helmet's default policy is
// appropriate; the admin console needs inline styles/scripts and overrides the
// policy on its own route below.
app.use(helmet());

// Restrict cross-origin browser access to an explicit allowlist. Requests with
// no Origin header (native mobile apps, curl, server-to-server) are allowed
// because CORS only governs browser-originated calls.
const allowedOrigins = config.corsOrigins.length > 0 ? config.corsOrigins : config.devCorsOrigins;
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(new Error(`Origin ${origin} is not allowed by CORS.`));
  }
}));

// Cap request bodies so a malicious client cannot exhaust memory with a huge
// JSON payload.
app.use(express.json({ limit: '100kb' }));

// ---------------------------------------------------------------------------
// Request tracing
// ---------------------------------------------------------------------------
// Every request gets a correlation id, either reused from an upstream proxy
// (X-Request-Id) or freshly generated. The id is echoed in the response header
// and included in the completion log line, so a failed request can be traced
// from a client report back to the server logs.
app.use((req, res, next) => {
  const incomingId = req.headers['x-request-id'];
  req.id = typeof incomingId === 'string' && incomingId.trim() ? incomingId.trim() : crypto.randomUUID();
  res.setHeader('X-Request-Id', req.id);

  const startedAt = process.hrtime.bigint();

  // Log once the response has finished, capturing status and duration.
  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
    const level = res.statusCode >= 500 ? 'error' : 'info';
    logger[level]('request completed', {
      requestId: req.id,
      method: req.method,
      path: req.originalUrl,
      status: res.statusCode,
      durationMs: Math.round(durationMs * 100) / 100,
      // `req.ip` respects the trust-proxy setting configured above.
      ip: req.ip
    });
  });

  next();
});

// Serve the administrative console (login + registered-user review). The console
// is a standalone HTML page with inline styles and script, so it relaxes the CSP
// for that route only rather than disabling CSP for the whole application.
app.get('/admin', (_req, res) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; "
    + "connect-src 'self'; img-src 'self' data:; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
  );
  res.sendFile(path.join(__dirname, '..', 'admin', 'index.html'));
});

// Secrets come from the validated configuration module, which refuses to start
// in production without strong values rather than falling back to a default.
const tokenSecret = config.jwtSecret;
const encryptionKeyBytes = config.encryptionKeyBytes;

// Persistence now lives in SQLite (see db.js and repository.js). These
// helpers expose the station list and a test-compatible booking collection.
function currentStations() {
  return repository.listStations();
}

function toDriverStation(station) {
  const isReal = station.dataClass === 'real';
  return {
    ...station,
    availabilityKind: isReal ? 'capacity' : 'simulated',
    isBookable: !isReal && !config.isProduction
  };
}

function listDriverStations() {
  const simulated = config.isProduction ? [] : repository.listSimulatedStations();
  return [...simulated, ...repository.listVerifiedStations()].map(toDriverStation);
}

function isVisibleToDriver(station) {
  if (!station) return false;
  if (station.dataClass === 'real') return station.verificationStatus === 'verified';
  return station.dataClass === 'simulated' && !config.isProduction;
}

// The test suite inspects and seeds the booking collection directly. Rather than
// keep a second copy of state in memory, `bookings` is a proxy whose reads and
// writes are served by the database, so arrays and SQLite cannot drift apart.
const insertBookingRow = db.prepare(`
  INSERT OR REPLACE INTO bookings
    (id, user_id, station_id, station_name, vehicle_type, vehicle_registration, slot_time, reservation_day, created_at)
  VALUES
    (@id, @userId, @stationId, @stationName, @vehicleType, @vehicleRegistration, @slotTime, @reservationDay, @createdAt)
`);

function insertBookingRecord(booking) {
  const user = repository.findUserByEmail(booking.userEmail);
  insertBookingRow.run({
    id: booking.id,
    userId: booking.userId || (user ? user.id : null),
    stationId: booking.stationId,
    stationName: booking.stationName || '',
    vehicleType: booking.vehicleType || '',
    vehicleRegistration: booking.vehicleRegistration || '',
    slotTime: booking.slotTime,
    reservationDay: new Date(booking.slotTime).toISOString().slice(0, 10),
    createdAt: booking.createdAt || new Date().toISOString()
  });
}

const bookings = new Proxy([], {
  get(_target, property) {
    if (property === 'length') {
      return db.prepare('SELECT COUNT(*) AS count FROM bookings').get().count;
    }
    if (property === 'push') {
      return (...items) => {
        items.forEach(insertBookingRecord);
        return items.length;
      };
    }
    if (property === 'splice') {
      // Only individual removals are used by the tests.
      return (start) => {
        const row = db.prepare('SELECT id FROM bookings LIMIT 1 OFFSET ?').get(Math.max(0, start));
        if (row) {
          db.prepare('DELETE FROM bookings WHERE id = ?').run(row.id);
        }
        return [];
      };
    }
    if (property === 'filter') {
      return (predicate) => repository.listAllBookings().filter(predicate);
    }
    if (property === 'indexOf') {
      return (booking) => repository.listAllBookings().findIndex((item) => item.id === booking?.id);
    }
    return undefined;
  }
});

// Payment records are read back through the repository; this holder keeps the
// original export shape intact for existing callers.
const payments = [];
const supportedVehicleTypes = ['Saloon Car', 'SUV', 'Bus', 'Motorcycle', 'Van', 'Truck'];
const routeModel = {
  trained: false,
  sampleCount: 0,
  etaWeights: null,
  costWeights: null,
  updatedAt: null
};

function passwordMatches(password, storedHash) {
  const [salt, hash] = storedHash.split(':');
  const candidate = crypto.scryptSync(password, salt, 64).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(candidate, 'hex'));
}

function normalizeEmail(email) {
  return email.trim().toLowerCase();
}

function normalizePhone(phoneNumber) {
  return phoneNumber.replace(/[\s-]/g, '');
}

function normalizeRegistration(registration) {
  return registration.trim().toUpperCase();
}

function normalizeFullName(fullName) {
  return fullName.trim().replace(/\s+/g, ' ').toLowerCase();
}

function toRadians(value) {
  return (value * Math.PI) / 180;
}

function estimateDistanceKm(from, to) {
  const earthRadiusKm = 6371;
  const latDiff = toRadians(to.latitude - from.latitude);
  const lonDiff = toRadians(to.longitude - from.longitude);
  const a = Math.sin(latDiff / 2) * Math.sin(latDiff / 2)
    + Math.cos(toRadians(from.latitude)) * Math.cos(toRadians(to.latitude))
    * Math.sin(lonDiff / 2) * Math.sin(lonDiff / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return earthRadiusKm * c;
}

function trainLinearModel(samples, targetKey, { epochs = 5000, learningRate = 0.00005 } = {}) {
  const weights = [0, 0, 0, 0];
  for (let epoch = 0; epoch < epochs; epoch += 1) {
    for (const sample of samples) {
      const distanceKm = Number(sample.distanceKm);
      const batteryLevel = Number(sample.batteryLevel);
      const trafficLevel = Number(sample.trafficLevel);
      const target = Number(sample[targetKey]);
      const prediction = weights[0] + weights[1] * distanceKm + weights[2] * batteryLevel + weights[3] * trafficLevel;
      const error = prediction - target;

      weights[0] -= learningRate * error;
      weights[1] -= learningRate * error * distanceKm;
      weights[2] -= learningRate * error * batteryLevel;
      weights[3] -= learningRate * error * trafficLevel;
    }
  }
  return weights;
}

function predictLinearModel(weights, { distanceKm, batteryLevel, trafficLevel }) {
  return weights[0]
    + weights[1] * Number(distanceKm)
    + weights[2] * Number(batteryLevel)
    + weights[3] * Number(trafficLevel);
}

const publicUser = repository.publicUser;

// Issue a signed JWT carrying the account role for authorization checks.
// Client metadata recorded against a refresh token, for the session list and for
// abuse investigation. Kept deliberately small.
function sessionMeta(req) {
  return {
    userAgent: req.get('user-agent') || null,
    ipAddress: req.ip || null
  };
}

// Protect API routes by validating the bearer token.
function authenticateToken(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;

  if (!token) {
    return res.status(401).json({ message: 'Authentication required.' });
  }

  jwt.verify(token, tokenSecret, (error, user) => {
    if (error) {
      return res.status(403).json({ message: 'Invalid or expired token.' });
    }
    req.user = user;
    next();
  });
}

// Restrict a route to administrative accounts.
function authorizeAdmin(req, res, next) {
  if (req.user?.role !== 'admin') {
    return res.status(403).json({ message: 'Administrator access required.' });
  }
  next();
}

// ---------------------------------------------------------------------------
// Rate limiting
// ---------------------------------------------------------------------------
// Applied per-IP within a rolling window. Sensitive endpoints (credentials and
// money movement) get tighter budgets than ordinary reads. Limiters are no-ops
// during tests so the suite can exercise endpoints freely.
function createLimiter(max, message) {
  return rateLimit({
    windowMs: config.rateLimit.windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => !config.rateLimit.enabled,
    handler: (_req, res) => res.status(429).json({ message })
  });
}

const generalLimiter = createLimiter(
  config.rateLimit.max,
  'Too many requests. Please slow down and try again shortly.'
);
const authLimiter = createLimiter(
  config.rateLimit.authMax,
  'Too many attempts. Please wait a few minutes before trying again.'
);
const paymentLimiter = createLimiter(
  config.rateLimit.paymentMax,
  'Too many payment requests. Please wait before trying again.'
);

// A blanket ceiling for every API route; sensitive routes add their own limiter
// on top of this one.
app.use('/api', generalLimiter);

// Encrypt the payment payload before returning it to the client.
function encryptPayload(payload) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKeyBytes, iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString('base64');
}

// Utility used in tests to inspect the encrypted payload structure.
function decryptPayload(payload) {
  const buffer = Buffer.from(payload, 'base64');
  const iv = buffer.subarray(0, 12);
  const tag = buffer.subarray(12, 28);
  const encrypted = buffer.subarray(28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', encryptionKeyBytes, iv);
  decipher.setAuthTag(tag);
  return JSON.parse(Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8'));
}

// Liveness probe: answers "is the process up and serving?" without touching any
// dependency, so a slow database never causes an orchestrator to restart a
// healthy process.
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', uptimeSeconds: Math.round(process.uptime()) });
});

// Readiness probe: answers "can this instance serve traffic?" by exercising the
// database. A load balancer should stop routing here when this fails.
app.get('/ready', (_req, res) => {
  try {
    db.prepare('SELECT 1 AS ok').get();
    res.json({ status: 'ready', database: 'ok' });
  } catch (error) {
    logger.error('readiness check failed', { error });
    res.status(503).json({ status: 'unavailable', database: 'error' });
  }
});

// Register a driver while protecting unique account and vehicle identifiers.
app.post('/api/auth/register', authLimiter, (req, res) => {
  const { fullName, email, phoneNumber, password, vehicles } = req.body;
  const normalizedFullName = typeof fullName === 'string' ? normalizeFullName(fullName) : '';
  const normalizedEmail = typeof email === 'string' ? normalizeEmail(email) : '';
  const normalizedPhone = typeof phoneNumber === 'string' ? normalizePhone(phoneNumber) : '';

  if (!normalizedFullName || !/^\S+@\S+\.\S+$/.test(normalizedEmail) || !/^\+?\d{9,15}$/.test(normalizedPhone) || typeof password !== 'string' || password.length < 8) {
    return res.status(400).json({ message: 'Enter a name, valid email and phone number, and a password with at least 8 characters.' });
  }

  if (!Array.isArray(vehicles) || vehicles.length === 0) {
    return res.status(400).json({ message: 'Add at least one vehicle.' });
  }

  const normalizedVehicles = vehicles.map((vehicle) => ({
    type: vehicle?.type,
    registration: typeof vehicle?.registration === 'string' ? normalizeRegistration(vehicle.registration) : ''
  }));
  const registrations = normalizedVehicles.map((vehicle) => vehicle.registration);

  if (normalizedVehicles.some((vehicle) => !supportedVehicleTypes.includes(vehicle.type) || !vehicle.registration) || new Set(registrations).size !== registrations.length) {
    return res.status(400).json({ message: 'Each vehicle needs a supported type and a unique registration number.' });
  }

  // Application checks for friendly messages; UNIQUE constraints remain the
  // authoritative guard against duplicate accounts and vehicles.
  const nameTaken = Boolean(repository.findUserNameConflict(normalizedFullName));
  const emailOrPhoneTaken = Boolean(repository.findUserByEmail(normalizedEmail))
    || Boolean(db.prepare('SELECT id FROM users WHERE phone_number = ?').get(normalizedPhone));
  const registrationTaken = normalizedVehicles.some((vehicle) => Boolean(repository.findRegistrationOwner(vehicle.registration)));
  if (nameTaken) {
    return res.status(409).json({ message: 'This username already exists. Please choose another name.' });
  }
  if (emailOrPhoneTaken || registrationTaken) {
    return res.status(409).json({ message: 'An account with this email, phone number, or vehicle registration already exists.' });
  }

  const user = repository.createUser({
    fullName: fullName.trim(),
    email: normalizedEmail,
    phoneNumber: normalizedPhone,
    passwordHash: hashPassword(password),
    role: 'driver',
    vehicles: normalizedVehicles
  });
  return res.status(201).json({
    ...authTokens.createSession(user, sessionMeta(req)),
    user: publicUser(user)
  });
});

// Authenticate an existing driver with their registered email and password.
app.post('/api/auth/login', authLimiter, (req, res) => {
  const { email, password } = req.body;
  const normalizedEmail = typeof email === 'string' ? normalizeEmail(email) : '';
  const user = repository.findUserByEmail(normalizedEmail);

  if (user && typeof password === 'string' && passwordMatches(password, user.password_hash)) {
    return res.json({
      ...authTokens.createSession(user, sessionMeta(req)),
      user: publicUser(user)
    });
  }

  return res.status(401).json({ message: 'Invalid credentials.' });
});

// ---------------------------------------------------------------------------
// Session lifecycle
// ---------------------------------------------------------------------------

// Exchange a refresh token for a new access token.
//
// The refresh token is rotated: the presented one is consumed and a different one
// is returned. A client must store the new value, because the old one stops
// working. If a consumed token is presented again, the whole family is revoked,
// since that means the token was replayed.
app.post('/api/auth/refresh', authLimiter, (req, res) => {
  const presented = req.body?.refreshToken;
  if (typeof presented !== 'string' || !presented) {
    return res.status(400).json({ message: 'A refresh token is required.' });
  }

  try {
    return res.json(authTokens.rotateRefreshToken(presented, sessionMeta(req)));
  } catch (error) {
    if (error instanceof authTokens.SessionError) {
      // 401 so the client signs the user out rather than retrying. The reason is
      // logged in authTokens; the client gets a message it can show.
      return res.status(401).json({ message: error.message, reason: error.code });
    }
    throw error;
  }
});

// Sign out the current session by revoking its refresh token.
//
// This is what a stateless JWT could not do: the already-issued access token
// stays valid until it expires (at most the access token TTL, 15 minutes by
// default), but the session can no longer be renewed, so the device is signed out
// for good rather than merely forgetting its token.
app.post('/api/auth/logout', (req, res) => {
  const presented = req.body?.refreshToken;
  const revoked = authTokens.revokeSession(presented);

  logger.info('session signed out', {
    requestId: req.id,
    revoked: revoked > 0
  });

  // Always report success: whether the token existed is not useful to a caller,
  // and a client signing out should not have to handle a failure.
  res.json({ message: 'Signed out.' });
});

// Sign out every device for the signed-in account.
app.post('/api/auth/logout-all', authenticateToken, (req, res) => {
  const user = repository.findUserByEmail(req.user.email);
  if (!user) {
    return res.status(404).json({ message: 'User not found.' });
  }

  const revoked = authTokens.revokeAllUserRefreshTokens(user.id);
  logger.info('all sessions signed out', {
    requestId: req.id,
    userId: user.id,
    revokedCount: revoked
  });

  res.json({ message: 'Signed out on all devices.', revokedCount: revoked });
});

// Active sessions for the signed-in account, for a "where am I signed in" view.
app.get('/api/auth/sessions', authenticateToken, (req, res) => {
  const user = repository.findUserByEmail(req.user.email);
  if (!user) {
    return res.status(404).json({ message: 'User not found.' });
  }
  res.json({ sessions: authTokens.listActiveRefreshTokens(user.id) });
});

// Return the signed-in driver's profile and registered vehicles.
app.get('/api/auth/me', authenticateToken, (req, res) => {  const user = repository.findUserByEmail(req.user.email);
  if (!user) {
    return res.status(404).json({ message: 'User not found.' });
  }
  return res.json(publicUser(user));
});

// Train an in-memory demo model from user-provided samples.
app.post('/api/ai-route/train', authenticateToken, (req, res) => {
  const { samples } = req.body;
  if (!Array.isArray(samples) || samples.length < 3) {
    return res.status(400).json({ message: 'Provide at least 3 training samples.' });
  }

  const validSamples = samples.every((sample) => (
    Number.isFinite(Number(sample.distanceKm))
    && Number.isFinite(Number(sample.batteryLevel))
    && Number.isFinite(Number(sample.trafficLevel))
    && Number.isFinite(Number(sample.etaMinutes))
  ));
  if (!validSamples) {
    return res.status(400).json({ message: 'Each sample must include distanceKm, batteryLevel, trafficLevel, and etaMinutes.' });
  }

  const hasCostSamples = samples.every((sample) => Number.isFinite(Number(sample.estimatedCost)));
  routeModel.etaWeights = trainLinearModel(samples, 'etaMinutes');
  routeModel.costWeights = hasCostSamples ? trainLinearModel(samples, 'estimatedCost') : null;
  routeModel.trained = true;
  routeModel.sampleCount = samples.length;
  routeModel.updatedAt = new Date().toISOString();

  return res.json({
    message: 'Route model trained successfully.',
    trainedWithCost: Boolean(routeModel.costWeights),
    sampleCount: routeModel.sampleCount,
    updatedAt: routeModel.updatedAt
  });
});

// Predict route outcomes from a typed demo input.
app.post('/api/ai-route/predict', authenticateToken, (req, res) => {
  const { distanceKm, batteryLevel, trafficLevel } = req.body;
  if (!routeModel.trained || !routeModel.etaWeights) {
    return res.status(409).json({ message: 'Model not trained yet. Add samples and train first.' });
  }

  if (!Number.isFinite(Number(distanceKm)) || !Number.isFinite(Number(batteryLevel)) || !Number.isFinite(Number(trafficLevel))) {
    return res.status(400).json({ message: 'distanceKm, batteryLevel, and trafficLevel are required.' });
  }

  const predictedEtaMinutes = Math.max(1, Math.round(predictLinearModel(routeModel.etaWeights, { distanceKm, batteryLevel, trafficLevel })));
  const predictedCost = routeModel.costWeights
    ? Math.max(1, Math.round(predictLinearModel(routeModel.costWeights, { distanceKm, batteryLevel, trafficLevel })))
    : null;

  return res.json({
    predictedEtaMinutes,
    predictedCost,
    modelMetadata: {
      sampleCount: routeModel.sampleCount,
      updatedAt: routeModel.updatedAt,
      supportsCostPrediction: Boolean(routeModel.costWeights)
    }
  });
});

// Add a vehicle to the signed-in driver's profile without allowing duplicate registrations.
app.post('/api/auth/vehicles', authenticateToken, (req, res) => {
  const { type, registration } = req.body;
  const normalizedRegistration = typeof registration === 'string' ? normalizeRegistration(registration) : '';
  const user = repository.findUserByEmail(req.user.email);

  if (!supportedVehicleTypes.includes(type) || !normalizedRegistration) {
    return res.status(400).json({ message: 'Choose a supported vehicle type and enter its registration number.' });
  }

  // The UNIQUE constraint on vehicles.registration is the real guard; this
  // check only produces a friendlier message for the common case.
  if (repository.findRegistrationOwner(normalizedRegistration)) {
    return res.status(409).json({ message: 'This vehicle registration is already linked to an account.' });
  }

  repository.addVehicle(user.id, { type, registration: normalizedRegistration });
  return res.status(201).json({
    vehicle: { type, registration: normalizedRegistration },
    user: publicUser(repository.findUserById(user.id))
  });
});

// Return the station dataset for map and booking views.
//
// The response is a bare array for backwards compatibility with the mobile
// client. Only stations safe to show a driver are returned:
//
//   - simulated demo stations (clearly labelled as such in the app)
//   - real stations that a human has verified
//
// Unverified imports and rejected records are deliberately excluded. Crowd-
// sourced data can be stale or simply wrong, so an imported row is not shown
// until someone has confirmed it. This is the difference between a demo and a
// product that sends drivers somewhere real.
app.get('/api/stations', authenticateToken, (_req, res) => {
  const stations = listDriverStations();
  const simulated = stations.filter((station) => station.dataClass === 'simulated').length;
  const real = stations.length - simulated;

  res.setHeader('X-Station-Data-Class', real > 0 ? 'real' : 'simulated');
  res.json(stations);
});

// Provenance and disclosure metadata for the station dataset. Reflects only the
// stations actually served by /api/stations, so the numbers the app discloses
// match what it displays.
app.get('/api/stations/meta', authenticateToken, (_req, res) => {
  const stations = listDriverStations();
  const simulated = stations.filter((station) => station.dataClass === 'simulated').length;
  const real = stations.length - simulated;

  // Distinct attributions for real records, so the licence notice can be shown.
  const attributions = [
    ...new Set(stations.filter((s) => s.attribution).map((s) => s.attribution))
  ];

  // How many imported stations are still waiting for review. Surfaced so a
  // reviewer can see there is pending work, and so the app can explain why the
  // real-station count is low.
  const pendingVerification = repository.listUnverifiedStations().length;
  const deferred = repository.listDeferredStations().length;

  res.json({
    total: stations.length,
    real,
    simulated,
    pendingVerification,
    deferred,
    // True when the dataset contains invented stations that must not be
    // presented as real charging infrastructure.
    containsSimulatedData: simulated > 0,
    // Live occupancy is not available for any source used here.
    availabilityKind: 'capacity',
    availabilityNote: 'Values shown are bay capacity from the source data, not live occupancy.',
    attributions
  });
});

// Look up a single station by ID for detailed views or checks.
app.get('/api/stations/:id', authenticateToken, (req, res) => {
  const station = repository.findStationById(req.params.id);
  if (!isVisibleToDriver(station)) {
    return res.status(404).json({ message: 'Station not found.' });
  }
  res.json(toDriverStation(station));
});

// Return the authenticated user's active (future) bookings.
app.get('/api/bookings', authenticateToken, (req, res) => {
  const user = repository.findUserByEmail(req.user.email);
  if (!user) {
    return res.json([]);
  }
  res.json(repository.listFutureBookingsForUser(user.id));
});

// Return a driver's stored refund balance and transaction history. Wallet funds
// exist only in this academic demo; no real money is held by the application.
app.get('/api/wallet', authenticateToken, (req, res) => {
  const user = repository.findUserByEmail(req.user.email);
  if (!user) return res.status(404).json({ message: 'User not found.' });
  return res.json({
    balance: repository.walletBalance(user.id),
    transactions: repository.listWalletTransactions(user.id)
  });
});

// Create a new booking when its one-hour charging window does not overlap another booking.
app.post('/api/bookings', authenticateToken, (req, res) => {
  const { stationId, slotTime, vehicleType, vehicleRegistration } = req.body;
  const station = repository.findStationById(stationId);
  const requestedTime = new Date(slotTime);

  if (!station) {
    return res.status(404).json({ message: 'Station not found.' });
  }

  if (!isVisibleToDriver(station)) {
    return res.status(404).json({ message: 'Station not found.' });
  }

  if (toDriverStation(station).isBookable !== true) {
    return res.status(409).json({
      message: 'Live availability is not provided for this verified station. Reservations are unavailable.'
    });
  }

  if (Number.isNaN(requestedTime.getTime())) {
    return res.status(400).json({ message: 'A valid reservation time is required.' });
  }

  if (!supportedVehicleTypes.includes(vehicleType) || !vehicleRegistration?.trim()) {
    return res.status(400).json({ message: 'Choose a vehicle type and enter its registration number.' });
  }

  const normalizedRegistration = normalizeRegistration(vehicleRegistration);
  const user = repository.findUserByEmail(req.user.email);
  const isRegisteredVehicle = repository.listVehiclesForUser(user?.id).some((vehicle) => (
    vehicle.type === vehicleType && vehicle.registration === normalizedRegistration
  ));
  if (!isRegisteredVehicle) {
    return res.status(403).json({ message: 'Select a vehicle registered to your account.' });
  }

  const reservationDay = requestedTime.toISOString().slice(0, 10);

  // The daily-per-vehicle rule is backed by a UNIQUE constraint; this lookup
  // exists only to return a clear message before attempting the insert.
  const vehicleDayReservations = repository
    .listBookingsForUser(user.id)
    .filter((booking) => booking.vehicleRegistration === normalizedRegistration
      && booking.slotTime.slice(0, 10) === reservationDay);

  if (vehicleDayReservations.length > 0) {
    return res.status(409).json({ message: 'This vehicle already has a reservation for this day.' });
  }

  const stationBookings = repository.listBookingsForStationDay(stationId, reservationDay);
  const hasOverlappingBooking = stationBookings.some((booking) => (
    Math.abs(new Date(booking.slotTime).getTime() - requestedTime.getTime()) < 60 * 60 * 1000
  ));

  if (hasOverlappingBooking) {
    const suggestedTime = new Date(requestedTime);
    suggestedTime.setHours(suggestedTime.getHours() + 1, 0, 0, 0);
    while (stationBookings.some((booking) => Math.abs(new Date(booking.slotTime).getTime() - suggestedTime.getTime()) < 60 * 60 * 1000)) {
      suggestedTime.setHours(suggestedTime.getHours() + 1);
    }

    return res.status(409).json({
      message: 'This station is already reserved near that time.',
      suggestedSlotTime: suggestedTime.toISOString()
    });
  }

  const booking = {
    id: `booking-${crypto.randomUUID()}`,
    userId: user.id,
    stationId,
    stationName: station.name,
    slotTime: requestedTime.toISOString(),
    vehicleType,
    vehicleRegistration: normalizedRegistration,
    reservationDay,
    createdAt: new Date().toISOString()
  };
  repository.createBooking(booking);

  res.status(201).json({
    id: booking.id,
    stationId: booking.stationId,
    stationName: booking.stationName,
    slotTime: booking.slotTime,
    userEmail: req.user.email,
    vehicleType: booking.vehicleType,
    vehicleRegistration: booking.vehicleRegistration,
    createdAt: booking.createdAt
  });
});

// Cancel a future reservation. If its simulated payment succeeded, the full
// amount becomes wallet credit which can be used for a replacement booking.
app.post('/api/bookings/:id/cancel', authenticateToken, (req, res) => {
  const user = repository.findUserByEmail(req.user.email);
  const booking = repository.listBookingsForUser(user?.id).find((item) => item.id === req.params.id);
  if (!booking) return res.status(404).json({ message: 'Booking not found.' });
  if (new Date(booking.slotTime).getTime() <= Date.now()) {
    return res.status(409).json({ message: 'Only future bookings can be changed or cancelled.' });
  }

  const payment = repository.findPaymentForBooking(user.id, booking.id);
  const cancel = db.transaction(() => {
    let refundedAmount = 0;
    if (payment) {
      refundedAmount = Number(payment.amount);
      repository.markPaymentRefunded(payment.id);
      repository.createWalletTransaction({
        id: `wallet-${crypto.randomUUID()}`, userId: user.id, bookingId: booking.id,
        paymentId: payment.id, amount: refundedAmount, type: 'refund', createdAt: new Date().toISOString()
      });
    }
    repository.deleteBookingForUser(booking.id, user.id);
    return refundedAmount;
  });
  const refundedAmount = cancel();
  return res.json({
    message: refundedAmount > 0 ? 'Booking cancelled. The simulated payment has been added to your wallet.' : 'Booking cancelled.',
    refundedAmount,
    walletBalance: repository.walletBalance(user.id)
  });
});

// ---------------------------------------------------------------------------
// M-Pesa (STK Push) simulation
// ---------------------------------------------------------------------------
// This mirrors the shape of the Safaricom Daraja STK Push protocol without any
// real integration: initiating a request returns a CheckoutRequestID and leaves
// the payment 'pending'; a simulated callback then moves it to 'succeeded' or
// 'failed' with a M-Pesa ResultCode and, on success, an M-Pesa receipt number.

// Result codes used by the simulator, matching Safaricom's documented values.
const MPESA_RESULT_CODES = {
  success: { code: 0, description: 'The service request is processed successfully.' },
  cancelled: { code: 1032, description: 'Request cancelled by user' },
  insufficient_funds: { code: 1, description: 'The balance is insufficient for the transaction' },
  wrong_pin: { code: 2001, description: 'The initiator information is invalid.' }
};

// A believable M-Pesa receipt number: two letters followed by eight characters.
function generateMpesaReceiptNumber() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789';
  let suffix = '';
  for (let index = 0; index < 8; index += 1) {
    suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return `Q${alphabet[Math.floor(Math.random() * 24)]}${suffix}`;
}

// Public shape of a payment returned to the client, keeping the receipt payload
// encrypted exactly like the previous single-step implementation did.
function publicPayment(payment, walletBalance) {
  return {
    id: payment.id,
    amount: payment.amount,
    method: payment.method,
    phoneNumber: payment.phone_number ?? payment.phoneNumber,
    status: payment.status,
    checkoutRequestId: payment.checkout_request_id ?? payment.checkoutRequestId ?? null,
    merchantRequestId: payment.merchant_request_id ?? payment.merchantRequestId ?? null,
    mpesaReceiptNumber: payment.mpesa_receipt_number ?? payment.mpesaReceiptNumber ?? null,
    resultCode: payment.result_code ?? payment.resultCode ?? null,
    resultDesc: payment.result_desc ?? payment.resultDesc ?? null,
    encryptedPayload: payment.encrypted_payload ?? payment.encryptedPayload,
    createdAt: payment.created_at ?? payment.createdAt,
    ...(walletBalance === undefined ? {} : { walletBalance })
  };
}

// Resolve a simulated mobile-money outcome. Callers may pass an explicit
// `simulate` value to force a scenario; otherwise the outcome is chosen
// randomly with a realistic skew toward success (like a real handset prompt).
function resolveSimulatedOutcome(simulate) {
  if (simulate && MPESA_RESULT_CODES[simulate]) return simulate;
  const roll = Math.random();
  if (roll < 0.8) return 'success';
  if (roll < 0.88) return 'cancelled';
  if (roll < 0.94) return 'insufficient_funds';
  return 'wrong_pin';
}

// Apply the outcome of a simulated STK prompt to a pending payment.
function settleSimulatedPayment(payment, outcome) {
  const result = MPESA_RESULT_CODES[outcome] || MPESA_RESULT_CODES.success;
  const succeeded = result.code === 0;
  const mpesaReceiptNumber = succeeded ? generateMpesaReceiptNumber() : null;
  repository.updatePaymentResult(payment.id, {
    status: succeeded ? 'succeeded' : 'failed',
    mpesaReceiptNumber,
    resultCode: result.code,
    resultDesc: result.description,
    encryptedPayload: encryptPayload({
      amount: payment.amount, method: payment.method, phoneNumber: payment.phone_number,
      mpesaReceiptNumber, resultCode: result.code
    })
  });
  return repository.findPaymentByCheckoutRequestId(payment.checkout_request_id);
}

// Initiate an STK Push. Wallet payments settle immediately (no handset prompt);
// mobile-money payments are left pending until the simulated callback arrives.
app.post('/api/payments/stkpush', paymentLimiter, authenticateToken, (req, res) => {
  const { amount, method, phoneNumber, simulate } = req.body;
  const paymentMethod = method || 'M-Pesa';

  if (!Number.isFinite(Number(amount)) || Number(amount) <= 0) {
    return res.status(400).json({ message: 'A positive amount is required.' });
  }

  const user = repository.findUserByEmail(req.user.email);
  if (!user) return res.status(404).json({ message: 'Driver account not found.' });
  const numericAmount = Number(amount);
  if (req.body.bookingId && !repository.listBookingsForUser(user.id).some((booking) => booking.id === req.body.bookingId)) {
    return res.status(403).json({ message: 'Select one of your active bookings before paying.' });
  }
  if (paymentMethod === 'Wallet' && repository.walletBalance(user.id) < numericAmount) {
    return res.status(409).json({ message: 'Your wallet balance is not enough for this payment.' });
  }
  if (paymentMethod !== 'Wallet' && !phoneNumber) {
    return res.status(400).json({ message: 'An M-Pesa phone number is required.' });
  }

  const createdAt = new Date().toISOString();
  const checkoutRequestId = `ws_CO_${Date.now()}${Math.floor(Math.random() * 900 + 100)}`;
  const merchantRequestId = `${Math.floor(Math.random() * 90000 + 10000)}-${Math.floor(Math.random() * 9000000 + 1000000)}-1`;
  // The simulated outcome and its due time are decided now and persisted with
  // the payment, so the sweeper (not an in-process timer) settles it. This is
  // what makes the flow survive a restart.
  const outcome = resolveSimulatedOutcome(simulate);
  const callbackDelayMs = Number.isFinite(Number(req.body.callbackDelayMs))
    ? Number(req.body.callbackDelayMs)
    : config.paymentCallbackDelayMs;
  const payment = {
    id: `payment-${crypto.randomUUID()}`,
    userId: user.id,
    bookingId: req.body.bookingId || null,
    amount: numericAmount,
    method: paymentMethod,
    phoneNumber: paymentMethod === 'Wallet' ? 'wallet' : phoneNumber,
    status: 'pending',
    encryptedPayload: encryptPayload({ amount: numericAmount, method: paymentMethod, phoneNumber: paymentMethod === 'Wallet' ? 'wallet' : phoneNumber }),
    checkoutRequestId: paymentMethod === 'Wallet' ? null : checkoutRequestId,
    merchantRequestId: paymentMethod === 'Wallet' ? null : merchantRequestId,
    simulatedOutcome: outcome,
    callbackDueAt: Date.now() + callbackDelayMs,
    purpose: 'booking_payment',
    createdAt
  };

  if (paymentMethod === 'Wallet') {
    // Wallet funds are available immediately, so the ledger moves at once.
    repository.createPayment(payment);
    repository.updatePaymentResult(payment.id, {
      status: 'succeeded', mpesaReceiptNumber: null, resultCode: 0,
      resultDesc: MPESA_RESULT_CODES.success.description, encryptedPayload: null
    });
    repository.createWalletTransaction({
      id: `wallet-${crypto.randomUUID()}`, userId: user.id, bookingId: payment.bookingId,
      paymentId: payment.id, amount: -numericAmount, type: 'wallet_payment', createdAt
    });
    const settled = repository.findPaymentById(payment.id);
    return res.status(201).json({
      message: 'Wallet payment completed.',
      ...publicPayment(settled || { ...payment, status: 'succeeded', result_code: 0 }, repository.walletBalance(user.id))
    });
  }

  // Mobile-money request accepted: store it pending and hand back the checkout id.
  repository.createPayment(payment);

  // There is deliberately no in-process timer here: the sweeper picks the
  // payment up once callback_due_at passes, and will do so even after a restart.

  return res.status(201).json({
    message: 'Success. Request accepted for processing',
    ...publicPayment(payment, repository.walletBalance(user.id))
  });
});

// Poll the outcome of an STK Push request — the client asks until it is no
// longer pending, mirroring how a real integration checks the callback result.
app.get('/api/payments/:checkoutRequestId/status', authenticateToken, (req, res) => {
  const user = repository.findUserByEmail(req.user.email);
  const payment = repository.findPaymentByCheckoutRequestId(req.params.checkoutRequestId);
  if (!payment || (user && payment.user_id !== user.id)) {
    return res.status(404).json({ message: 'Payment request not found.' });
  }
  return res.json(publicPayment(payment, repository.walletBalance(user.id)));
});

// Legacy single-step endpoint kept for compatibility: accepts a payment and
// settles it immediately using the requested (or default success) outcome.
app.post('/api/payments', paymentLimiter, authenticateToken, (req, res) => {
  const { amount, method, phoneNumber, simulate } = req.body;
  const paymentMethod = method || 'M-Pesa';

  if (!Number.isFinite(Number(amount)) || Number(amount) <= 0 || !method) {
    return res.status(400).json({ message: 'A positive amount and payment method are required.' });
  }

  const user = repository.findUserByEmail(req.user.email);
  const numericAmount = Number(amount);
  if (req.body.bookingId && !repository.listBookingsForUser(user.id).some((booking) => booking.id === req.body.bookingId)) {
    return res.status(403).json({ message: 'Select one of your active bookings before paying.' });
  }
  if (paymentMethod === 'Wallet' && repository.walletBalance(user.id) < numericAmount) {
    return res.status(409).json({ message: 'Your wallet balance is not enough for this payment.' });
  }
  if (paymentMethod !== 'Wallet' && !phoneNumber) {
    return res.status(400).json({ message: 'An M-Pesa phone number is required.' });
  }

  const createdAt = new Date().toISOString();
  const payment = {
    id: `payment-${crypto.randomUUID()}`,
    userId: user ? user.id : null,
    bookingId: req.body.bookingId || null,
    amount: numericAmount,
    method: paymentMethod,
    phoneNumber: paymentMethod === 'Wallet' ? 'wallet' : phoneNumber,
    status: 'pending',
    encryptedPayload: encryptPayload({ amount: numericAmount, method: paymentMethod, phoneNumber: paymentMethod === 'Wallet' ? 'wallet' : phoneNumber }),
    createdAt
  };

  const outcome = paymentMethod === 'Wallet' ? 'success' : resolveSimulatedOutcome(simulate);
  const savePayment = db.transaction(() => {
    repository.createPayment(payment);
    settleSimulatedPayment(payment, outcome);
    if (paymentMethod === 'Wallet') {
      repository.createWalletTransaction({
        id: `wallet-${crypto.randomUUID()}`, userId: user.id, bookingId: payment.bookingId,
        paymentId: payment.id, amount: -numericAmount, type: 'wallet_payment', createdAt
      });
    }
  });
  savePayment();

  const stored = repository.findPaymentForBooking(user.id, payment.bookingId) || payment;
  const settledPayment = stored.checkout_request_id ? stored : { ...stored, status: outcome === 'success' ? 'succeeded' : 'failed', result_code: MPESA_RESULT_CODES[outcome].code };
  const status = outcome === 'success' ? 201 : 402;
  return res.status(status).json({
    ...publicPayment(settledPayment, repository.walletBalance(user.id)),
    ...(outcome === 'success' ? {} : { message: MPESA_RESULT_CODES[outcome].description })
  });
});

// ---------------------------------------------------------------------------
// Wallet top-up via M-Pesa
// ---------------------------------------------------------------------------
// A driver tops up their EV Wallet with a simulated M-Pesa STK Push. The same
// pending/callback lifecycle applies; on success the amount is credited to the
// wallet ledger as a 'topup' transaction. Crediting is handled by the payment
// sweeper (see paymentSweeper.js), which keys the transaction on the payment id
// so it stays idempotent.

// Initiate a wallet top-up. Returns a pending M-Pesa request to be confirmed
// through the shared /api/payments/:checkoutRequestId/status endpoint.
app.post('/api/wallet/topup', paymentLimiter, authenticateToken, (req, res) => {
  const { amount, phoneNumber, simulate } = req.body;
  const user = repository.findUserByEmail(req.user.email);
  if (!user) return res.status(404).json({ message: 'Driver account not found.' });

  const numericAmount = Number(amount);
  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    return res.status(400).json({ message: 'Enter a valid top-up amount in KES.' });
  }
  if (numericAmount > 100000) {
    return res.status(400).json({ message: 'The maximum top-up is KES 100,000.' });
  }
  if (!phoneNumber) {
    return res.status(400).json({ message: 'An M-Pesa phone number is required.' });
  }

  const createdAt = new Date().toISOString();
  const checkoutRequestId = `ws_CO_${Date.now()}${Math.floor(Math.random() * 900 + 100)}`;
  const merchantRequestId = `${Math.floor(Math.random() * 90000 + 10000)}-${Math.floor(Math.random() * 9000000 + 1000000)}-1`;
  // Outcome and due time are persisted so the sweeper credits the wallet after
  // the simulated prompt settles, even across a restart.
  const outcome = resolveSimulatedOutcome(simulate);
  const callbackDelayMs = Number.isFinite(Number(req.body.callbackDelayMs))
    ? Number(req.body.callbackDelayMs)
    : config.paymentCallbackDelayMs;
  const payment = {
    id: `payment-${crypto.randomUUID()}`,
    userId: user.id,
    bookingId: null,
    amount: numericAmount,
    method: 'M-Pesa',
    phoneNumber,
    status: 'pending',
    encryptedPayload: encryptPayload({ amount: numericAmount, method: 'M-Pesa', phoneNumber, purpose: 'wallet_topup' }),
    checkoutRequestId,
    merchantRequestId,
    simulatedOutcome: outcome,
    callbackDueAt: Date.now() + callbackDelayMs,
    purpose: 'wallet_topup',
    createdAt
  };
  repository.createPayment(payment);

  // The sweeper settles this and credits the wallet on success.

  return res.status(201).json({
    message: 'Success. Request accepted for processing',
    ...publicPayment(payment, repository.walletBalance(user.id))
  });
});

// ---------------------------------------------------------------------------
// Wallet withdrawal to M-Pesa
// ---------------------------------------------------------------------------
// A driver sends wallet funds back out to an M-Pesa number. There is no STK
// prompt for a payout, so this settles immediately: the wallet is debited and an
// M-Pesa B2C-style confirmation (result code + receipt number) is recorded.

app.post('/api/wallet/withdraw', paymentLimiter, authenticateToken, (req, res) => {
  const { amount, phoneNumber, simulate } = req.body;
  const user = repository.findUserByEmail(req.user.email);
  if (!user) return res.status(404).json({ message: 'Driver account not found.' });

  const numericAmount = Number(amount);
  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    return res.status(400).json({ message: 'Enter a valid withdrawal amount in KES.' });
  }
  if (!phoneNumber) {
    return res.status(400).json({ message: 'An M-Pesa phone number is required.' });
  }

  const balance = repository.walletBalance(user.id);
  if (balance < numericAmount) {
    return res.status(409).json({ message: 'Your wallet balance is not enough for this withdrawal.' });
  }

  const createdAt = new Date().toISOString();
  const outcome = simulate && MPESA_RESULT_CODES[simulate] ? simulate : 'success';
  const result = MPESA_RESULT_CODES[outcome];
  const succeeded = result.code === 0;

  const payment = {
    id: `payment-${crypto.randomUUID()}`,
    userId: user.id,
    bookingId: null,
    amount: numericAmount,
    method: 'M-Pesa',
    phoneNumber,
    status: succeeded ? 'succeeded' : 'failed',
    encryptedPayload: encryptPayload({ amount: numericAmount, method: 'M-Pesa', phoneNumber, purpose: 'wallet_withdrawal' }),
    checkoutRequestId: null,
    merchantRequestId: null,
    mpesaReceiptNumber: succeeded ? generateMpesaReceiptNumber() : null,
    resultCode: result.code,
    resultDesc: result.description,
    createdAt
  };

  const save = db.transaction(() => {
    repository.createPayment(payment);
    if (succeeded) {
      repository.createWalletTransaction({
        id: `wallet-${crypto.randomUUID()}`, userId: user.id, bookingId: null,
        paymentId: payment.id, amount: -numericAmount, type: 'withdrawal', createdAt
      });
    }
  });
  save();

  const status = succeeded ? 201 : 402;
  return res.status(status).json({
    message: succeeded ? 'Withdrawal sent to M-Pesa.' : result.description,
    ...publicPayment(payment, repository.walletBalance(user.id))
  });
});

// ---------------------------------------------------------------------------
// Administration
// ---------------------------------------------------------------------------
// Administrative access is enforced with the role carried in the signed JWT.

// Confirm the caller is an administrator and return their identity.
app.get('/api/admin/session', authenticateToken, authorizeAdmin, (req, res) => {
  const user = repository.findUserByEmail(req.user.email);
  if (!user) {
    return res.status(404).json({ message: 'Administrator account not found.' });
  }
  res.json({ admin: publicUser(user) });
});

// Review every registered user with their relevant activity and vehicles.
app.get('/api/admin/users', authenticateToken, authorizeAdmin, (_req, res) => {
  const vehiclesByUser = repository.listAllVehiclesByUser();
  const users = repository.listRegisteredUsersWithActivity().map((user) => ({
    ...user,
    vehicles: vehiclesByUser[user.id] || []
  }));
  res.json({
    generatedAt: new Date().toISOString(),
    totalUsers: users.length,
    totalDrivers: users.filter((user) => user.role === 'driver').length,
    totalAdmins: users.filter((user) => user.role === 'admin').length,
    users
  });
});

// Station inventory summary for the administrative overview.
app.get('/api/admin/stations', authenticateToken, authorizeAdmin, (_req, res) => {
  const stations = currentStations();
  res.json({
    totalStations: stations.length,
    totalAvailableSlots: stations.reduce((total, station) => total + Number(station.availableSlots || 0), 0),
    cities: [...new Set(stations.map((station) => station.city))].length,
    // Breakdown by provenance and review state, so an administrator can see how
    // much of the network is real, verified, or still awaiting review.
    verification: repository.stationVerificationSummary(),
    stations
  });
});

// ---------------------------------------------------------------------------
// Station verification
// ---------------------------------------------------------------------------
// Imported stations start unverified. An administrator reviews each one and
// either confirms it is a real, correctly-located charging station or rejects
// it. Only verified stations reach drivers.

// The review queue: real stations that have not been verified yet.
app.get('/api/admin/stations/unverified', authenticateToken, authorizeAdmin, (_req, res) => {
  const stations = repository.listUnverifiedStations();
  res.json({ count: stations.length, stations });
});

// Every imported (real) station regardless of state, so a reviewer can see and
// re-open decisions they already made.
app.get('/api/admin/stations/imported', authenticateToken, authorizeAdmin, (_req, res) => {
  res.json({
    count: repository.listRealStations().length,
    summary: repository.stationVerificationSummary(),
    stations: repository.listRealStations()
  });
});

// Stations reviewed but not confirmable from the source data. Kept hidden and
// promotable: approving one later needs no re-import.
app.get('/api/admin/stations/deferred', authenticateToken, authorizeAdmin, (_req, res) => {
  const stations = repository.listDeferredStations();
  res.json({ count: stations.length, stations });
});

// Approve or reject a station, recording who decided and why.
app.post('/api/admin/stations/:id/verify', authenticateToken, authorizeAdmin, (req, res) => {
  const { status, note } = req.body || {};
  const allowed = ['verified', 'deferred', 'rejected', 'unverified'];

  if (!allowed.includes(status)) {
    return res.status(400).json({ message: `status must be one of: ${allowed.join(', ')}.` });
  }

  const station = repository.findStationById(req.params.id);
  if (!station) {
    return res.status(404).json({ message: 'Station not found.' });
  }
  if (station.dataClass === 'simulated') {
    return res.status(409).json({
      message: 'Simulated demo stations are not part of the verification workflow.'
    });
  }

  const updated = repository.setStationVerification(req.params.id, {
    status,
    note,
    verifiedBy: req.user.email
  });
  if (!updated) {
    return res.status(404).json({ message: 'Station not found.' });
  }

  logger.info('station verification updated', {
    requestId: req.id,
    stationId: req.params.id,
    status,
    by: req.user.email
  });

  return res.json({ station: repository.findStationById(req.params.id) });
});

// Rank stations for route planning using distance and price heuristics.
app.post('/api/route-optimization', authenticateToken, (req, res) => {
  const { batteryLevel, currentLocation, destination } = req.body;
  const trafficLevel = Number.isFinite(Number(req.body.trafficLevel)) ? Number(req.body.trafficLevel) : 5;

  if (!Number.isFinite(Number(batteryLevel)) || !Number.isFinite(Number(currentLocation?.latitude)) || !Number.isFinite(Number(currentLocation?.longitude))) {
    return res.status(400).json({ message: 'batteryLevel and currentLocation coordinates are required.' });
  }

  const hasDestinationCoordinates = Number.isFinite(Number(destination?.latitude)) && Number.isFinite(Number(destination?.longitude));
  if (!hasDestinationCoordinates) {
    return res.status(400).json({ message: 'Destination coordinates are required.' });
  }

  const scoredStations = listDriverStations()
    .filter((station) => station.isBookable && station.availableSlots > 0)
    .map((station) => {
      const distanceFromDriverKm = estimateDistanceKm(currentLocation, station);
      const distanceToDestinationKm = estimateDistanceKm(station, destination);
      const batteryPenalty = Math.max(0, 30 - Number(batteryLevel)) * 0.5;
      const score = station.pricePerKwh + distanceFromDriverKm * 4 + distanceToDestinationKm * 2 + batteryPenalty;
      return { ...station, score };
    })
    .sort((a, b) => a.score - b.score);

  res.json({
    destination: destination.label || 'Selected destination',
    batteryLevel,
    suggestions: scoredStations.slice(0, 3).map((station) => {
      const distanceKm = estimateDistanceKm(currentLocation, { latitude: station.latitude, longitude: station.longitude });
      const modelEta = routeModel.trained && routeModel.etaWeights
        ? Math.max(1, Math.round(predictLinearModel(routeModel.etaWeights, { distanceKm, batteryLevel, trafficLevel })))
        : null;
      const modelCost = routeModel.trained && routeModel.costWeights
        ? Math.max(1, Math.round(predictLinearModel(routeModel.costWeights, { distanceKm, batteryLevel, trafficLevel })))
        : null;

      return {
        stationId: station.id,
        stationName: station.name,
        latitude: station.latitude,
        longitude: station.longitude,
        address: station.address,
        connectorType: station.connectorType,
        availableSlots: station.availableSlots,
        etaMinutes: modelEta || (25 + Math.round(station.pricePerKwh / 20)),
        estimatedCost: modelCost || (Math.round((station.pricePerKwh * 0.3) / 10) * 10),
        usedTrainedModel: Boolean(modelEta)
      };
    })
  });
});

// ---------------------------------------------------------------------------
// Fallbacks
// ---------------------------------------------------------------------------
// Unknown routes get a JSON 404 so API clients never receive an HTML error page.
app.use((_req, res) => {
  res.status(404).json({ message: 'Not found.' });
});

// Centralized error handler. It logs the failure server-side and returns a
// generic JSON body to the client so stack traces and internal messages are
// never leaked. Four arguments are required for Express to treat this as an
// error handler.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, _next) => {
  // CORS rejections surface here as a generic Error; treat them as 403.
  const isCorsRejection = /not allowed by CORS/.test(err.message || '');
  const status = isCorsRejection ? 403 : err.status || err.statusCode || 500;

  if (status >= 500) {
    logger.error('unhandled request error', {
      requestId: req.id,
      method: req.method,
      path: req.originalUrl,
      status,
      error: err
    });
  }

  const message = status >= 500 && config.isProduction
    ? 'An unexpected error occurred.'
    : err.message || 'An unexpected error occurred.';

  res.status(status).json({ message });
});

// The payment sweeper needs the same encryption helper the API uses for stored
// payloads. Exposing it here avoids a circular import between app and sweeper.
const sweeper = paymentSweeper.startSweeper({ encrypt: encryptPayload });

module.exports = { app, bookings, payments, decryptPayload, repository, sweeper, encryptPayload };
