// Prefer fresh server data when available; fall back to cached stations offline.
function selectStations(remoteStations = [], cachedStations = []) {
  const normalizedRemote = Array.isArray(remoteStations) ? remoteStations : [];
  if (normalizedRemote.length > 0) {
    return normalizedRemote;
  }

  const normalizedCached = Array.isArray(cachedStations) ? cachedStations : [];
  return normalizedCached;
}

// Read the station cache without ever throwing on missing or corrupt data.
function parseCachedStations(rawCache) {
  if (!rawCache || typeof rawCache !== 'string') {
    return [];
  }

  try {
    const parsed = JSON.parse(rawCache);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

// Decide what to render and whether the screen should show the offline label.
// Offline means the server did not supply usable stations and we are showing cache.
function resolveStations(remoteStations = [], rawCache = '', { verifiedOnly = false } = {}) {
  const isVerifiedRealStation = (station) => (
    station?.dataClass === 'real' && station?.verificationStatus === 'verified'
  );
  const parsedCache = parseCachedStations(rawCache);
  const cachedStations = verifiedOnly ? parsedCache.filter(isVerifiedRealStation) : parsedCache;
  const parsedRemote = Array.isArray(remoteStations) ? remoteStations : [];
  const remote = verifiedOnly ? parsedRemote.filter(isVerifiedRealStation) : parsedRemote;

  if (remote.length > 0) {
    return { stations: remote, isOffline: false, shouldCache: true, cachedStations };
  }

  return { stations: cachedStations, isOffline: true, shouldCache: false, cachedStations };
}

module.exports = { selectStations, parseCachedStations, resolveStations };
