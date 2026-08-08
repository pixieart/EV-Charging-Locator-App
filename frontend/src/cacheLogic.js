function selectStations(remoteStations = [], cachedStations = []) {
  const normalizedRemote = Array.isArray(remoteStations) ? remoteStations : [];
  if (normalizedRemote.length > 0) {
    return normalizedRemote;
  }

  const normalizedCached = Array.isArray(cachedStations) ? cachedStations : [];
  return normalizedCached;
}

module.exports = { selectStations };
