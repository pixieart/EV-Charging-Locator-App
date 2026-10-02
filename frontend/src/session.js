import { getItem, setItem, deleteItem } from './storage';

// Single source of truth for session tokens.
//
// The key was previously written as the literal 'ev_token' in four places
// (App.js twice, LoginScreen.js, RegisterScreen.js). Any typo in one of them
// would silently break sign-in or sign-out with no error, so it lives here
// instead.
//
// Two tokens are stored now:
//   access token   short-lived (15 min), sent on every request
//   refresh token  long-lived (30 days), exchanged for a new access token
//
// The refresh token is rotated on every exchange, so whatever is stored here is
// only valid until the next refresh. Callers must always save the value returned
// by the refresh call, never keep using the one they sent.
export const ACCESS_TOKEN_KEY = 'ev_token';
export const REFRESH_TOKEN_KEY = 'ev_refresh_token';

// Retained for callers that only need the access token.
export const TOKEN_KEY = ACCESS_TOKEN_KEY;

export async function getSessionToken() {
  return getItem(ACCESS_TOKEN_KEY);
}

export async function getRefreshToken() {
  return getItem(REFRESH_TOKEN_KEY);
}

// Persist a session. Accepts the response body from login, register, or refresh.
export async function saveSession({ accessToken, refreshToken }) {
  if (!accessToken) throw new Error('saveSession requires an accessToken');
  await setItem(ACCESS_TOKEN_KEY, accessToken);
  // A refresh may legitimately omit the refresh token if the server did not
  // rotate; storing undefined would destroy a working session, so it is guarded.
  if (refreshToken) {
    await setItem(REFRESH_TOKEN_KEY, refreshToken);
  }
}

// Clears the stored session.
//
// Both tokens are removed. Discarding only the access token would leave the
// refresh token behind, so the next launch could silently obtain a new access
// token — the user would appear to stay signed in after logging out.
export async function clearSession() {
  await deleteItem(ACCESS_TOKEN_KEY);
  await deleteItem(REFRESH_TOKEN_KEY);
}

// Backwards-compatible aliases. Existing callers used these names; keeping them
// avoids a rename across screens that are not otherwise changing.
export const saveSessionToken = (token) => saveSession({ accessToken: token });
export const clearSessionToken = clearSession;