const crypto = require('crypto');

// Central runtime configuration. Everything the server needs that varies
// between machines or environments is resolved here, once, so the rest of the
// code never reaches for `process.env` directly and never invents a default
// secret. Loading this module validates the environment and fails fast when a
// production deployment is missing something it cannot safely guess.

// Load a local `.env` file when one is present. This is intentionally optional:
// real deployments inject variables through the platform, and the test runner
// runs without any environment file at all. dotenv is a devDependency, so a
// missing module is not an error outside of local development.
try {
  require('dotenv').config();
} catch {
  // dotenv is only installed for local development; ignore it elsewhere.
}

const NODE_ENV = process.env.NODE_ENV || 'development';
const isProduction = NODE_ENV === 'production';
// The node:test runner identifies itself through NODE_TEST_CONTEXT in each test
// process; `process.argv.includes('--test')` is unreliable there. An explicit
// NODE_ENV=test is also honoured.
const isTest = NODE_ENV === 'test' || Boolean(process.env.NODE_TEST_CONTEXT);

// Values that must never be used to protect real data. They exist only so the
// development experience stays friction-free; production refuses to boot with
// them, and development logs a loud warning.
const DEV_JWT_SECRET = 'ev-locator-dev-jwt-secret-do-not-use-in-production';
const DEV_ENCRYPTION_KEY = 'ev-locator-dev-encryption-key-do-not-use-in-production';

function required(name) {
  const value = process.env[name];
  if (!value || !value.trim()) {
    throw new Error(
      `Missing required environment variable ${name}. `
      + 'Set it in the environment or in backend/.env (see backend/.env.example).'
    );
  }
  return value.trim();
}

// Resolve a secret that must be strong in production but can fall back to a
// clearly-labelled development value locally. Production throws rather than
// silently running with a guessable key.
function resolveSecret(name, devFallback) {
  const value = process.env[name];
  if (value && value.trim()) {
    if (isProduction && value.trim().length < 32) {
      throw new Error(`${name} must be at least 32 characters in production.`);
    }
    return value.trim();
  }

  if (isProduction) {
    throw new Error(
      `${name} is required in production. Refusing to start with an insecure default.`
    );
  }

  return devFallback;
}

const jwtSecret = resolveSecret('JWT_SECRET', DEV_JWT_SECRET);
const encryptionKey = resolveSecret('ENCRYPTION_KEY', DEV_ENCRYPTION_KEY);

// Verbose, plain-language warning so an insecure local run is obvious. Suppressed
// during tests so the suite output stays readable.
if (!isProduction && !isTest && (jwtSecret === DEV_JWT_SECRET || encryptionKey === DEV_ENCRYPTION_KEY)) {
  // eslint-disable-next-line no-console
  console.warn(
    '[config] Using built-in development secrets. '
    + 'Set JWT_SECRET and ENCRYPTION_KEY before exposing this server to anyone.'
  );
}

const port = Number(process.env.PORT) || 3000;

// Access tokens are short-lived and refresh tokens long-lived. The split exists
// so a leaked access token is nearly worthless and a session can still last for
// weeks without the user signing in again.
//
// The access token is deliberately short (15 minutes): every refresh costs a
// database write, and 15 minutes keeps a stolen token useful for only that long.
const accessTokenTtl = process.env.JWT_ACCESS_TTL || '15m';

// Refresh tokens are revocable, because they are recorded server-side. 30 days
// is a normal mobile session length.
const refreshTokenTtl = process.env.JWT_REFRESH_TTL || '30d';

// Retained for backwards compatibility and for any caller still minting a single
// token. New code should use accessTokenTtl.
const tokenTtl = process.env.JWT_EXPIRES_IN || accessTokenTtl;

// ---------------------------------------------------------------------------
// CORS
// ---------------------------------------------------------------------------
// Only origins listed here may call the API from a browser. A comma-separated
// allowlist is safer than the previous wide-open `cors()`, which let any site
// read authenticated responses. Development/testing keep a small default set
// covering the Expo web preview; production must configure CORS_ORIGINS.
const devCorsOrigins = [
  'http://localhost:19006', // Expo web (default dev port)
  'http://localhost:8081', // Expo web / Metro
  'http://localhost:3000', // Admin console served by this API
  'http://127.0.0.1:19006',
  'http://127.0.0.1:8081',
  'http://127.0.0.1:3000'
];

const corsOrigins = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

if (isProduction && corsOrigins.length === 0) {
  throw new Error(
    'CORS_ORIGINS is required in production. Provide a comma-separated list of allowed origins '
    + '(for example https://app.example.com).'
  );
}

// ---------------------------------------------------------------------------
// Rate limiting
// ---------------------------------------------------------------------------
// Counts are deliberately generous enough for normal use but tight enough to
// blunt credential stuffing and payment spam. A fifteen-minute window is the
// conventional default.
const rateLimit = {
  windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
  max: Number(process.env.RATE_LIMIT_MAX) || 300,
  authMax: Number(process.env.RATE_LIMIT_AUTH_MAX) || 20,
  paymentMax: Number(process.env.RATE_LIMIT_PAYMENT_MAX) || 30,
  // Tests disable limiting so the suite can hammer endpoints freely.
  enabled: !/^(0|false|no)$/i.test(process.env.RATE_LIMIT_ENABLED || 'true') && !isTest
};

// Demo accounts are a development convenience. They are created only when the
// operator explicitly opts in, so a production database never ships with a
// known administrator password.
const seedDemoAccounts = isTest || /^(1|true|yes)$/i.test(process.env.SEED_DEMO_ACCOUNTS || '');

// How often the payment sweeper looks for simulated callbacks that have come
// due. Short enough to feel responsive, long enough to stay cheap. Tests use a
// much tighter interval so timing-based assertions settle quickly.
const paymentSweepIntervalMs = Number(process.env.PAYMENT_SWEEP_INTERVAL_MS)
  || (isTest ? 25 : 1000);

// Default simulated callback delay for mobile-money STK pushes. Persisted per
// payment so a restart can still settle it at the right time.
const paymentCallbackDelayMs = Number(process.env.PAYMENT_CALLBACK_DELAY_MS) || 6000;

// Directory holding the SQLite file when DB_PATH is not set. Configurable so a
// container can point it at a mounted volume; defaults to backend/data.
const dataDir = process.env.DB_DATA_DIR || require('path').join(__dirname, '..', 'data');

// Derive a fixed-length AES-256 key from the configured secret material using a
// real key-derivation function. `padEnd`/`slice` (the previous approach) is not
// a KDF: it leaves the cipher key trivially guessable from the secret's prefix.
const encryptionSalt = process.env.ENCRYPTION_SALT || 'ev-locator-encryption-salt';
const encryptionKeyBytes = crypto.hkdfSync(
  'sha256',
  Buffer.from(encryptionKey, 'utf8'),
  Buffer.from(encryptionSalt, 'utf8'),
  Buffer.from('ev-locator-payment-payload', 'utf8'),
  32
);

module.exports = {
  NODE_ENV,
  isProduction,
  isTest,
  port,
  jwtSecret,
  tokenTtl,
  accessTokenTtl,
  refreshTokenTtl,
  encryptionKey,
  corsOrigins,
  devCorsOrigins,
  rateLimit,
  paymentSweepIntervalMs,
  paymentCallbackDelayMs,
  dataDir,
  encryptionKeyBytes: Buffer.from(encryptionKeyBytes),
  seedDemoAccounts,
  // Exposed so the seed module can apply the same production guard.
  devJwtSecret: DEV_JWT_SECRET,
  devEncryptionKey: DEV_ENCRYPTION_KEY
};
