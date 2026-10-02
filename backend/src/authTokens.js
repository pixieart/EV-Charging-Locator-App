const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const config = require('./config');
const repository = require('./repository');
const logger = require('./logger');

// ---------------------------------------------------------------------------
// Session tokens
// ---------------------------------------------------------------------------
// Two tokens, with different jobs:
//
//   access token   short-lived (15 min), stateless, sent on every request. A
//                  leaked one is nearly worthless because it dies quickly and
//                  carries no ability to be renewed.
//   refresh token  long-lived (30 days), recorded server-side, used only to mint
//                  new access tokens. Revocable, which a plain JWT is not.
//
// Before this, a single 8-hour JWT served both roles. That meant no revocation
// (a stolen token stayed valid until it expired) and either short sessions or a
// long exposure window, with no way to have both.

const ACCESS_TTL = config.accessTokenTtl;
const REFRESH_TTL = config.refreshTokenTtl;

// A refresh token is a high-entropy random string, not a JWT. It carries no
// claims: everything about the session lives in the database, which is what
// makes revocation possible. A JWT refresh token would reintroduce exactly the
// statelessness we are removing.
function generateRefreshTokenValue() {
  return crypto.randomBytes(48).toString('base64url');
}

// Only the hash is stored. SHA-256 is appropriate here (rather than bcrypt):
// the value is 48 random bytes, so there is no dictionary to attack and nothing
// for a slow hash to buy.
function hashRefreshToken(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

// Convert a duration string ('15m', '30d') into milliseconds.
function durationToMs(value, fallbackMs) {
  const match = /^(\d+)\s*([smhd])$/.exec(String(value).trim());
  if (!match) return fallbackMs;
  const amount = Number(match[1]);
  const unit = { s: 1000, m: 60000, h: 3600000, d: 86400000 }[match[2]];
  return amount * unit;
}

function accessTokenExpiresAt() {
  return new Date(Date.now() + durationToMs(ACCESS_TTL, 15 * 60 * 1000)).toISOString();
}

function refreshTokenExpiresAt() {
  return new Date(Date.now() + durationToMs(REFRESH_TTL, 30 * 86400000)).toISOString();
}

// Sign a short-lived access token. The role travels in the claim so the admin
// guard can authorise without a database read on every request.
function signAccessToken(user) {
  return jwt.sign(
    { email: user.email, role: user.role || 'driver' },
    config.jwtSecret,
    { expiresIn: ACCESS_TTL }
  );
}

// Issue a brand new refresh token, starting a fresh family. Called on sign-in and
// registration.
function issueRefreshToken(user, { userAgent, ipAddress, familyId = null } = {}) {
  const value = generateRefreshTokenValue();
  const id = `rt-${crypto.randomUUID()}`;
  const family = familyId || `fam-${crypto.randomUUID()}`;

  repository.createRefreshToken({
    id,
    userId: user.id,
    tokenHash: hashRefreshToken(value),
    familyId: family,
    issuedAt: new Date().toISOString(),
    expiresAt: refreshTokenExpiresAt(),
    userAgent,
    ipAddress
  });

  return { token: value, id, familyId: family, expiresAt: refreshTokenExpiresAt() };
}

// Build the response body for a successful sign-in or refresh.
function createSession(user, meta = {}) {
  const refresh = issueRefreshToken(user, meta);
  return {
    token: signAccessToken(user),
    accessToken: signAccessToken(user),
    accessTokenExpiresAt: accessTokenExpiresAt(),
    refreshToken: refresh.token,
    refreshTokenExpiresAt: refresh.expiresAt,
    user
  };
}

// Error type so the route can map failures to a status without parsing strings.
class SessionError extends Error {
  constructor(message, code) {
    super(message);
    this.name = 'SessionError';
    this.code = code;
  }
}

// Exchange a refresh token for a new access token, rotating the refresh token.
//
// Rotation is what makes theft detectable. Each refresh consumes the presented
// token and issues a successor. If a token that was already consumed is presented
// again, either it was stolen and replayed, or the legitimate holder's copy was
// taken and the attacker refreshed first. Either way the chain is untrustworthy,
// so the entire family is revoked and every session descended from that sign-in
// ends.
function rotateRefreshToken(presentedValue, meta = {}) {
  const hash = hashRefreshToken(presentedValue);
  const record = repository.findRefreshTokenByHash(hash);

  if (!record) {
    throw new SessionError('This session is no longer valid. Please sign in again.', 'unknown_token');
  }

  if (record.revoked_at) {
    throw new SessionError('This session has been signed out. Please sign in again.', 'revoked');
  }

  // Reuse of an already-exchanged token: treat the family as compromised.
  if (record.used_at) {
    const revoked = repository.revokeRefreshTokenFamily(record.family_id);
    logger.warn('refresh token reuse detected; family revoked', {
      userId: record.user_id,
      familyId: record.family_id,
      tokenId: record.id,
      revokedCount: revoked
    });
    throw new SessionError('This session is no longer valid. Please sign in again.', 'reuse_detected');
  }

  if (new Date(record.expires_at).getTime() <= Date.now()) {
    repository.revokeRefreshToken(record.id);
    throw new SessionError('Your session has expired. Please sign in again.', 'expired');
  }

  const user = repository.findUserById(record.user_id);
  if (!user) {
    repository.revokeRefreshToken(record.id);
    throw new SessionError('This account no longer exists.', 'no_user');
  }

  // Issue the successor first, then mark the old one used. Doing it in this order
  // means a crash between the two leaves an unconsumed old token (safe: the user
  // simply refreshes again) rather than a consumed token with no replacement
  // (which would end the session).
  const successor = issueRefreshToken(user, {
    userAgent: meta.userAgent,
    ipAddress: meta.ipAddress,
    familyId: record.family_id
  });

  const consumed = repository.markRefreshTokenUsed(record.id, successor.id);
  if (consumed === 0) {
    // Another request consumed it between our read and our write. Treated as a
    // race, not theft: the successor is discarded and the caller retries.
    repository.revokeRefreshToken(successor.id);
    throw new SessionError('This session was refreshed elsewhere. Please retry.', 'race');
  }

  return {
    token: signAccessToken(user),
    accessToken: signAccessToken(user),
    accessTokenExpiresAt: accessTokenExpiresAt(),
    refreshToken: successor.token,
    refreshTokenExpiresAt: successor.expiresAt,
    user: repository.publicUser(user)
  };
}

// Sign out one session by revoking the presented refresh token.
function revokeSession(presentedValue) {
  if (!presentedValue) return 0;
  const record = repository.findRefreshTokenByHash(hashRefreshToken(presentedValue));
  if (!record) return 0;
  return repository.revokeRefreshToken(record.id);
}

module.exports = {
  createSession,
  issueRefreshToken,
  rotateRefreshToken,
  revokeSession,
  signAccessToken,
  hashRefreshToken,
  generateRefreshTokenValue,
  listActiveRefreshTokens: repository.listActiveRefreshTokens,
  revokeAllUserRefreshTokens: repository.revokeAllUserRefreshTokens,
  pruneRefreshTokens: repository.pruneRefreshTokens,
  SessionError,
  ACCESS_TTL,
  REFRESH_TTL
};