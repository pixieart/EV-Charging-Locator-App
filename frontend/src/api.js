import Constants from 'expo-constants';
import { Platform } from 'react-native';

function getApiBaseUrl() {
  const configuredUrl = Constants.expoConfig?.extra?.apiBaseUrl;
  if (configuredUrl) {
    return configuredUrl;
  }

  if (Platform.OS === 'web') {
    return 'http://localhost:3000';
  }

  const developmentHost = Constants.expoConfig?.hostUri
    || Constants.manifest2?.extra?.expoGo?.debuggerHost
    || Constants.manifest?.debuggerHost;
  const host = developmentHost?.replace(/^https?:\/\//, '').split(':')[0];

  // Expo Go and the API run on the same development machine during local development.
  return host ? `http://${host}:3000` : 'http://10.0.2.2:3000';
}

const API_BASE_URL = getApiBaseUrl();

// ---------------------------------------------------------------------------
// Shared request helper
// ---------------------------------------------------------------------------
// Every call used to be an open-coded `fetch` + `response.json()`, which silently
// returned error bodies as if they were successful data. This helper centralizes
// the checks so callers always either get parsed data or a thrown ApiError.

// Error carrying the HTTP status, so screens can distinguish an expired session
// (401) from a genuine failure.
export class ApiError extends Error {
  constructor(message, status, body) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

// Invoked when the API rejects the token, so the app can sign the user out from
// one place instead of every screen handling it separately.
let unauthorizedHandler = null;
export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
}

// Supplies the current refresh token, and persists a rotated one after a
// successful exchange. Injected rather than imported so this module has no
// dependency on the storage layer, which keeps it testable.
let refreshTokenProvider = null;
let sessionRefreshedHandler = null;
export function setRefreshTokenProvider(provider) {
  refreshTokenProvider = provider;
}
export function setSessionRefreshedHandler(handler) {
  sessionRefreshedHandler = handler;
}

// A single in-flight refresh shared by all callers.
//
// This guard is essential rather than an optimisation. Refresh tokens rotate, so
// if three requests each got a 401 at the same moment and each spent the same
// refresh token, the second and third would present an already-consumed token —
// which the server correctly reads as theft and answers by revoking the whole
// family. One shared promise means one exchange.
let inFlightRefresh = null;

async function refreshAccessToken() {
  if (inFlightRefresh) return inFlightRefresh;

  inFlightRefresh = (async () => {
    if (!refreshTokenProvider) return null;
    const refreshToken = await refreshTokenProvider();
    if (!refreshToken) return null;

    const response = await fetch(`${API_BASE_URL}/api/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken })
    });

    if (!response.ok) return null;

    const payload = await response.json().catch(() => null);
    if (!payload?.accessToken) return null;

    // The new refresh token must be stored: the one just sent is now dead.
    if (sessionRefreshedHandler) await sessionRefreshedHandler(payload);
    return payload.accessToken;
  })();

  try {
    return await inFlightRefresh;
  } finally {
    // Cleared on both paths so a later 401 can attempt a fresh exchange.
    inFlightRefresh = null;
  }
}

async function request(path, { method = 'GET', token, body, headers = {}, allowRefresh = true } = {}) {
  const finalHeaders = { ...headers };
  if (body !== undefined) finalHeaders['Content-Type'] = 'application/json';
  // Recorded separately because the distinction matters below: a 401 on a request
  // that carried a token means the session is dead, whereas a 401 on a request
  // that carried none is just a rejected credential (a wrong password).
  const sentToken = Boolean(token);
  if (sentToken) finalHeaders.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers: finalHeaders,
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    });
  } catch (networkError) {
    // Transport failure: the server is unreachable, not returning an error.
    throw new ApiError('Unable to reach the service. Check your connection and try again.', 0);
  }

  // Parse defensively: a proxy or crash can return HTML instead of JSON.
  let payload = null;
  const text = await response.text();
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (response.status === 401) {
    // Only a rejected *token* ends the session. A 401 on a tokenless request
    // (a failed sign-in) must not fire the global sign-out: there is no session
    // to end, and doing so cleared storage the user had not written yet.
    if (!sentToken) {
      throw new ApiError(payload?.message || 'Those details were not recognised.', 401, payload);
    }

    // Before signing the user out, try to renew the session silently. This is
    // what turns "expired token" from an ejection into an invisible retry.
    if (allowRefresh && refreshTokenProvider && !path.startsWith('/api/auth/')) {
      const renewed = await refreshAccessToken();
      if (renewed) {
        // Retry once with the new token. allowRefresh is false so a second 401
        // cannot loop.
        return request(path, { method, token: renewed, body, headers, allowRefresh: false });
      }
    }

    if (unauthorizedHandler) unauthorizedHandler();
    throw new ApiError(payload?.message || 'Your session has expired. Please sign in again.', 401, payload);
  }

  if (!response.ok) {
    throw new ApiError(payload?.message || `Request failed (${response.status}).`, response.status, payload);
  }

  return payload;
}

// Authentication request used by the login screen.
export async function login(email, password) {
  return request('/api/auth/login', { method: 'POST', body: { email, password } });
}

// Sign out the current session on the server, then clear it locally.
//
// This is what the stateless token could not do: without it, logging out only
// made the device forget its token, while the refresh token stayed valid for 30
// days if it had leaked.
export async function logout(refreshToken) {
  return request('/api/auth/logout', { method: 'POST', body: { refreshToken } });
}

// Exchange a refresh token for a new access token. Used by the shared refresh
// path in request(); exposed for callers that manage the flow themselves.
export async function refreshSession(refreshToken) {
  return request('/api/auth/refresh', { method: 'POST', body: { refreshToken } });
}

// Create a driver account with one or more registered vehicles.
export async function register(payload) {
  return request('/api/auth/register', { method: 'POST', body: payload });
}

// Retrieve the signed-in driver's profile and registered vehicles.
export async function fetchProfile(token) {
  return request('/api/auth/me', { token });
}

// Add a newly acquired vehicle to the signed-in driver's profile.
export async function addVehicle(token, vehicle) {
  return request('/api/auth/vehicles', { method: 'POST', token, body: vehicle });
}

// Pull the current charging-station list for the home map and booking screen.
// Throws on failure so the caller can fall back to the offline cache.
export async function fetchStations(token) {
  const data = await request('/api/stations', { token });
  if (!Array.isArray(data)) throw new ApiError('Stations response was not a list', 0, data);
  return data;
}

// Provenance metadata for the station dataset: how many records are real versus
// simulated, whether live occupancy exists, and any attribution the source
// licence requires. Used to disclose the nature of the data in the UI.
export async function fetchStationsMeta(token) {
  return request('/api/stations/meta', { token });
}

// Retrieve the signed-in driver's reserved charging slots.
export async function fetchBookings(token) {
  return request('/api/bookings', { token });
}

// Reserve a charging slot for a given station and time.
export async function createBooking(token, stationId, slotTime, vehicleType, vehicleRegistration) {
  return request('/api/bookings', {
    method: 'POST',
    token,
    body: { stationId, slotTime, vehicleType, vehicleRegistration }
  });
}

export async function cancelBooking(token, bookingId) {
  return request(`/api/bookings/${encodeURIComponent(bookingId)}/cancel`, { method: 'POST', token });
}

export async function fetchWallet(token) {
  return request('/api/wallet', { token });
}

// Start a simulated M-Pesa wallet top-up. Returns a pending request whose
// outcome is polled with fetchPaymentStatus using the checkoutRequestId.
export async function topUpWallet(token, payload) {
  return request('/api/wallet/topup', { method: 'POST', token, body: payload });
}

// Send wallet funds back out to a simulated M-Pesa number.
export async function withdrawWallet(token, payload) {
  return request('/api/wallet/withdraw', { method: 'POST', token, body: payload });
}

// Submit a simulated mobile-money payment request.
export async function createPayment(token, payload) {
  return request('/api/payments', { method: 'POST', token, body: payload });
}

// Initiate a simulated M-Pesa STK Push. The response is usually 'pending' for
// mobile money; the caller then polls fetchPaymentStatus until it settles.
export async function initiatePayment(token, payload) {
  return request('/api/payments/stkpush', { method: 'POST', token, body: payload });
}

// Poll the outcome of an STK Push request by its CheckoutRequestID.
export async function fetchPaymentStatus(token, checkoutRequestId) {
  return request(`/api/payments/${encodeURIComponent(checkoutRequestId)}/status`, { token });
}

// Ask the backend to rank stations for an efficient route suggestion.
export async function getRouteSuggestions(token, payload) {
  return request('/api/route-optimization', { method: 'POST', token, body: payload });
}

// Request road-following geometry for display; station ranking remains handled by the backend.
export async function getRoadRoute(from, to) {
  const coordinates = `${Number(from.longitude)},${Number(from.latitude)};${Number(to.longitude)},${Number(to.latitude)}`;
  const response = await fetch(`https://router.project-osrm.org/route/v1/driving/${coordinates}?overview=full&geometries=geojson&steps=false`);
  if (!response.ok) throw new ApiError('Road route unavailable', response.status);
  const data = await response.json();
  const points = data?.routes?.[0]?.geometry?.coordinates || [];
  return points.map(([longitude, latitude]) => ({ latitude, longitude }));
}

// Train the demo route model using user-provided samples.
export async function trainRouteModel(token, samples) {
  return request('/api/ai-route/train', { method: 'POST', token, body: { samples } });
}

// Predict route outcomes from the trained demo model.
export async function predictRouteModel(token, payload) {
  return request('/api/ai-route/predict', { method: 'POST', token, body: payload });
}
