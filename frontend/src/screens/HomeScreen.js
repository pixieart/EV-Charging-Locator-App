import React, { useCallback, useEffect, useRef, useState } from 'react';
import Constants from 'expo-constants';
import { View, Text, TextInput, Pressable, StyleSheet, ScrollView, ActivityIndicator, Platform, Modal } from 'react-native';
import * as Location from 'expo-location';
import { getItem, setItem } from '../storage';
import { cancelBooking, fetchBookings, fetchStations, fetchStationsMeta, getRoadRoute, getRouteSuggestions } from '../api';
import { resolveStations } from '../cacheLogic';
import HomeMap from '../components/HomeMap';
import DataProvenanceBanner from '../components/DataProvenanceBanner';
import NavigationHandoff from '../components/NavigationHandoff';

export default function HomeScreen({ navigation, token, onLogout, route }) {
  const [stations, setStations] = useState([]);
  // Provenance summary for the dataset (real vs simulated, attribution). Null
  // until the server answers; the banner renders nothing when it is absent.
  const [stationMeta, setStationMeta] = useState(null);
  const [reservations, setReservations] = useState([]);
  const [bookingMessage, setBookingMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState('Connecting to the charging network...');
  const [isOffline, setIsOffline] = useState(false);
  // Transient banner shown when connectivity changes, e.g. "You are offline" or "Back online".
  const [connectionNotice, setConnectionNotice] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [cityQuery, setCityQuery] = useState('');
  const [cityFilter, setCityFilter] = useState('All Kenya');
  const [selectedStationId, setSelectedStationId] = useState(null);
  // Drives the Uber-style fly-to animation when the user picks a station.
  const [focusStationId, setFocusStationId] = useState(null);
  // Current location + the AI route suggestion returned for the selected station.
  const [driverLocation, setDriverLocation] = useState(null);
  const [driverLocationLabel, setDriverLocationLabel] = useState('');
  const [driverRoute, setDriverRoute] = useState(null);
  const [locationState, setLocationState] = useState('idle'); // idle | requesting | granted | denied
  const [navigationMode, setNavigationMode] = useState('idle'); // idle | pending | now | later
  const [manualLocationQuery, setManualLocationQuery] = useState('');
  const [manualLocationOpen, setManualLocationOpen] = useState(false);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeNotification, setRouteNotification] = useState('');
  const [suggestion, setSuggestion] = useState(null);
  const [suggestionLoading, setSuggestionLoading] = useState(false);
  const [recommendedStationIds, setRecommendedStationIds] = useState([]);
  // Set after a booking is paid for, so the map can show the route to the booked station.
  const [bookedStationId, setBookedStationId] = useState(null);
  // Track which booking we have already routed for, so returning to Home does not re-prompt.
  const routedBookingRef = useRef(null);

  // Fetch stations, falling back to the offline cache, and report the outcome.
  // Returns true when live server data was used. Shared by the initial load,
  // the reconnect handler, and the native connectivity poll.
  const refreshStations = useCallback(async () => {
    try {
      let remoteStations = [];
      let offline = false;

      try {
        remoteStations = (await fetchStations(token)) || [];
        // Fetch provenance alongside the list so the UI can disclose whether
        // these are real stations or demonstration data. A failure here must not
        // break the station list, so it is caught separately.
        try {
          setStationMeta(await fetchStationsMeta(token));
        } catch {
          setStationMeta(null);
        }
      } catch {
        // Server unreachable or returned an unusable payload: fall back to the cache.
        offline = true;
      }

      const rawCache = await getItem('ev_stations');
      const { stations: stationData, isOffline: resolvedOffline, shouldCache } =
        resolveStations(remoteStations, rawCache, {
          verifiedOnly: Constants.expoConfig?.extra?.verifiedStationsOnly === true
        });

      setStations(stationData);
      if (stationData.length > 0) {
        const firstAvailable = stationData.find((station) => station.isBookable === true) || stationData[0];
        setSelectedStationId((current) => current || firstAvailable.id);
        setFocusStationId((current) => current || firstAvailable.id);
      }

      // Only refresh the cache from live server data.
      if (shouldCache) {
        await setItem('ev_stations', JSON.stringify(stationData));
      }

      // Treat a failed request as offline even if we still had server data to show.
      const nextOffline = resolvedOffline || offline;
      setIsOffline(nextOffline);
      return !nextOffline;
    } catch {
      // Last-resort guard: never leave the screen stuck on the loading state.
      setStations([]);
      setIsOffline(true);
      return false;
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { refreshStations(); }, [refreshStations]);

  // Watch connectivity and notify the user when it changes. On the web we use the
  // browser online/offline events; on a device we poll the server because there is
  // no bundled network-info module. A banner confirms the new state either way.
  useEffect(() => {
    let noticeTimer;
    const showNotice = (message, tone) => {
      setConnectionNotice({ message, tone });
      if (noticeTimer) clearTimeout(noticeTimer);
      noticeTimer = setTimeout(() => setConnectionNotice(null), 5000);
    };

    const goOffline = () => {
      setIsOffline(true);
      showNotice("You're offline — showing saved stations.", 'offline');
    };

    const goOnline = async () => {
      const online = await refreshStations();
      if (online) showNotice('Back online — stations refreshed.', 'online');
    };

    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('offline', goOffline);
      window.addEventListener('online', goOnline);
      return () => {
        if (noticeTimer) clearTimeout(noticeTimer);
        window.removeEventListener('offline', goOffline);
        window.removeEventListener('online', goOnline);
      };
    }

    // Native fallback: periodically re-check whether the server is reachable and
    // announce the change the first time each transition is observed.
    let lastOffline = null;
    const interval = setInterval(async () => {
      let reachable = true;
      try {
        await fetchStations(token);
      } catch {
        reachable = false;
      }
      if (reachable === lastOffline) return;
      if (reachable) {
        if (lastOffline === false) return; // already known to be online
        lastOffline = false;
        await goOnline();
      } else {
        lastOffline = true;
        goOffline();
      }
    }, 15000);

    return () => {
      clearInterval(interval);
      if (noticeTimer) clearTimeout(noticeTimer);
    };
  }, [refreshStations, token]);

  useEffect(() => {
    const loadReservations = async () => {
      try {
        const data = await fetchBookings(token);
        setReservations(Array.isArray(data) ? data.filter((booking) => new Date(booking.slotTime).getTime() > Date.now()).sort((a, b) => new Date(a.slotTime) - new Date(b.slotTime)) : []);
      } catch { setReservations([]); }
    };
    const unsubscribe = navigation.addListener('focus', loadReservations);
    loadReservations();
    return unsubscribe;
  }, [navigation, token]);

  // Signing out is owned by the app root, which clears the stored token and the
  // in-memory session together. Clearing storage here as well duplicated that
  // work and risked the two drifting apart.
  const handleLogout = async () => {
    await onLogout?.();
    navigation.replace('Login');
  };

  // Route the driver to the booked station once payment is done.
  const startPostBookingRoute = (booked, bookingId) => {
    if (!booked?.id || routedBookingRef.current === bookingId) return;
    routedBookingRef.current = bookingId;
    setBookedStationId(booked.id);
    setSelectedStationId(booked.id);
    setFocusStationId(booked.id);
    setLocationState('idle');
    setNavigationMode('pending');
  };

  const changeBooking = async (reservation) => {
    setBookingMessage('');
    try {
      const result = await cancelBooking(token, reservation.id);
      if (!result.walletBalance && result.refundedAmount === undefined) throw new Error(result.message || 'Unable to change booking.');
      setReservations((current) => current.filter((item) => item.id !== reservation.id));
      setBookingMessage(`${result.message} Wallet balance: KES ${Number(result.walletBalance || 0).toFixed(2)}.`);
      navigation.navigate('Booking', { city: 'All Kenya' });
    } catch (error) { setBookingMessage(error.message || 'Unable to change this booking.'); }
  };

  // Handle the focus event when returning from the payment screen.
  useEffect(() => {
    const unsubscribe = navigation.addListener('focus', () => {
      startPostBookingRoute(route?.params?.bookedStation, route?.params?.bookingId);
    });
    return unsubscribe;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigation, route?.params?.bookedStation, route?.params?.bookingId]);

  // Cover the case where the params arrive while Home is already focused.
  useEffect(() => {
    if (route?.params?.bookedStation) {
      startPostBookingRoute(route.params.bookedStation, route.params.bookingId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route?.params?.bookedStation, route?.params?.bookingId]);

  // Stations that can actually be booked right now (have an open slot).
  const bookableStations = stations.filter((station) => station.isBookable === true);
  const rankedStations = recommendedStationIds.length
    ? [...stations].sort((a, b) => {
        const aRank = recommendedStationIds.indexOf(a.id);
        const bRank = recommendedStationIds.indexOf(b.id);
        if (aRank === -1 && bRank === -1) return 0;
        if (aRank === -1) return 1;
        if (bRank === -1) return -1;
        return aRank - bRank;
      })
    : stations;

  // Derive the city list from the `city` field rather than parsing it out of the
  // address string. Imported stations often have no street address, so parsing
  // the address produced junk entries and broke the filter.
  const cities = ['All Kenya', ...new Set(stations.map((station) => station.city).filter(Boolean))];
  const matchingCities = cities.filter((city) => city.toLowerCase().includes(cityQuery.trim().toLowerCase()));
  const visibleStations = rankedStations.filter((station) => cityFilter === 'All Kenya' || station.city === cityFilter);

  const selectCity = (city) => {
    setCityFilter(city);
    setCityQuery(city === 'All Kenya' ? '' : city);
    const firstStation = rankedStations.find((station) => city === 'All Kenya' || station.city === city);
    if (firstStation) {
      setSelectedStationId(firstStation.id);
      setFocusStationId(firstStation.id);
    }
    setPickerOpen(true);
  };

  const manualLocations = [
    ...cities.filter((city) => city !== 'All Kenya').map((city) => {
      const station = stations.find((item) => item.city === city);
      return station ? { id: `city-${city}`, label: city, detail: 'Kenyan city', latitude: Number(station.latitude), longitude: Number(station.longitude) } : null;
    }).filter(Boolean),
    ...stations.map((station) => ({ id: station.id, label: station.name, detail: station.address, latitude: Number(station.latitude), longitude: Number(station.longitude) }))
  ];
  const matchingManualLocations = manualLocations.filter((location) => location.label.toLowerCase().includes(manualLocationQuery.trim().toLowerCase()) || location.detail.toLowerCase().includes(manualLocationQuery.trim().toLowerCase())).slice(0, 6);

  // Default the picker to the first bookable station once data arrives.
  const selectedStation = rankedStations.find((station) => station.id === selectedStationId) || rankedStations[0] || null;

  // Ask the backend to rank the fastest/best route to the chosen station.
  const loadSuggestion = async (station, location) => {
    if (!station || !location) return;
    setSuggestionLoading(true);
    try {
      const result = await getRouteSuggestions(token, {
        currentLocation: location,
        destination: { latitude: station.latitude, longitude: station.longitude, label: station.name },
        batteryLevel: 65,
        trafficLevel: 5
      });
      const rankOrder = (result?.suggestions || []).map((item) => item.stationId).filter(Boolean);
      setRecommendedStationIds(rankOrder);
      setSuggestion(result?.suggestions?.[0] || null);
    } catch {
      setRecommendedStationIds([]);
      setSuggestion(null);
    } finally {
      setSuggestionLoading(false);
    }
  };

  // Record the driver's position: draw the route line immediately, then load the AI suggestion.
  const applyDriverLocation = async (station, location, locationLabel = 'Your current location') => {
    const from = { latitude: Number(location.latitude), longitude: Number(location.longitude) };
    const to = { latitude: Number(station.latitude), longitude: Number(station.longitude) };
    setDriverLocation(location);
    setDriverLocationLabel(locationLabel);
    setLocationState('granted');
    setRouteLoading(true);
    setDriverRoute({ from, to, coordinates: [from, to], isRoadRoute: false });
    try {
      const coordinates = await getRoadRoute(from, to);
      if (coordinates.length > 1) {
        setDriverRoute({ from, to, coordinates, isRoadRoute: true });
        setRouteNotification('Navigation route ready. Follow the highlighted road to your booked station.');
      }
    } catch {
      // Keep the direct line as a visible fallback when road routing is unavailable.
      setRouteNotification('Navigation preview ready. Road details are temporarily unavailable.');
    } finally {
      setRouteLoading(false);
    }
    loadSuggestion(station, location);
  };

  const selectManualLocation = (location) => {
    setManualLocationQuery(location.label);
    setManualLocationOpen(false);
    applyDriverLocation(selectedStation, { latitude: location.latitude, longitude: location.longitude }, location.label);
  };

  const chooseDriveNow = () => {
    setNavigationMode('now');
    setLocationState('idle');
  };

  const chooseDriveLater = () => {
    setNavigationMode('later');
    setLocationState('idle');
  };

  // When the driver picks a station, zoom the map in. Booking and routing come next.
  const handleSelectStation = (station) => {
    setSelectedStationId(station.id);
    setFocusStationId(station.id);
    setPickerOpen(false);
    setSuggestion(null);
    setDriverRoute(null);
    setDriverLocation(null);
    setRouteNotification('');
    setLocationState('idle');
    setNavigationMode('idle');
  };

  // Request the driver's current location and compute the fastest route to the station.
  const handleRequestLocation = async (stationOverride) => {
    const target = stationOverride || selectedStation;
    if (!target) return;
    setLocationState('requesting');
    try {
      if (Platform.OS === 'web') {
        // The browser geolocation prompt stands in for the native permission dialog on web.
        if (typeof navigator === 'undefined' || !navigator.geolocation) {
          setLocationState('denied');
          return;
        }
        navigator.geolocation.getCurrentPosition(
          (position) => {
            applyDriverLocation(target, { latitude: position.coords.latitude, longitude: position.coords.longitude });
          },
          () => setLocationState('denied'),
          { enableHighAccuracy: true, timeout: 10000 }
        );
        return;
      }

      const { status: permission } = await Location.requestForegroundPermissionsAsync();
      if (permission !== 'granted') {
        setLocationState('denied');
        return;
      }
      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      applyDriverLocation(target, { latitude: position.coords.latitude, longitude: position.coords.longitude });
    } catch {
      setLocationState('denied');
    }
  };

  return (
    <ScrollView style={[styles.container, Platform.OS === 'web' && styles.webScroll]} contentContainerStyle={styles.content} showsVerticalScrollIndicator={true} alwaysBounceVertical keyboardShouldPersistTaps="handled">
      <View style={styles.header}>
        <View><Text style={styles.eyebrow}>VOLTWAY</Text><Text style={styles.title}>Charge with confidence.</Text><Text style={styles.subtitle}>Find and reserve EV charging across Kenya.</Text></View>
        <View style={[styles.menuContainer, Platform.OS === 'web' && styles.menuContainerWeb]}>
          <Pressable
            style={({ hovered, pressed }) => [styles.menuButton, hovered && styles.menuButtonHover, pressed && styles.controlPressed, menuOpen && styles.menuButtonOpen]}
            onPress={() => setMenuOpen((open) => !open)}
            accessibilityRole="button"
            accessibilityLabel="Open account menu"
            accessibilityState={{ expanded: menuOpen }}
          >
            <View style={styles.menuLine} />
            <View style={styles.menuLine} />
            <View style={styles.menuLine} />
          </Pressable>
          {menuOpen ? (
            <View style={styles.menuPanel}>
              <Pressable style={({ pressed }) => [styles.menuItem, pressed && styles.controlPressed]} onPress={() => { setMenuOpen(false); navigation.navigate('Wallet', { section: 'refunds' }); }} accessibilityRole="button">
                <Text style={styles.menuItemText}>Refunds & wallet</Text>
              </Pressable>
              <Pressable style={({ pressed }) => [styles.menuItem, pressed && styles.controlPressed]} onPress={() => { setMenuOpen(false); navigation.navigate('Vehicles'); }} accessibilityRole="button">
                <Text style={styles.menuItemText}>Manage my vehicles</Text>
              </Pressable>
              <View style={styles.menuDivider} />
              <Pressable style={({ pressed }) => [styles.menuItem, styles.logoutButton, pressed && styles.controlPressed]} onPress={handleLogout} accessibilityRole="button">
                <Text style={styles.logoutButtonText}>Log out</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      </View>
      {/* Disclosure of what the station data actually is. Rendered high on the
          screen so the nature of the data is clear before the user acts on it. */}
      <DataProvenanceBanner meta={stationMeta} style={styles.provenanceBanner} />
      {/* Connectivity change banner: appears briefly when the user goes offline or reconnects. */}
      {connectionNotice ? (
        <View style={[styles.connectionBanner, connectionNotice.tone === 'offline' ? styles.connectionBannerOffline : styles.connectionBannerOnline]}>
          <Text style={styles.connectionBannerText}>{connectionNotice.message}</Text>
        </View>
      ) : null}
      <View style={styles.statusCard}><View style={[styles.statusDot, isOffline && styles.statusDotOffline]} /><View style={styles.statusCopy}><Text style={styles.statusText}>{bookableStations.length} bookable · {stations.length} stations listed</Text><Text style={styles.statusHint}>{cities.length - 1} Kenyan locations · simulated M-Pesa payments</Text>{isOffline ? <Text style={styles.statusHint}>Showing saved stations — you are offline.</Text> : null}</View></View>

      {/* Station picker: choosing a station zooms the map to it and lets the driver book it. */}
      <View style={styles.pickerSection}>
        <Text style={styles.pickerLabel}>Select a city</Text>
        <TextInput
          style={styles.stationSearch}
          value={cityQuery}
          onChangeText={(value) => {
            setCityQuery(value);
            if (!value.trim()) setCityFilter('All Kenya');
          }}
          placeholder="Search Kenyan city"
          placeholderTextColor="#84958c"
          accessibilityLabel="Search Kenyan city"
        />
        {cityQuery.trim().length > 0 && matchingCities.length > 0 ? (
          <View style={styles.citySuggestions}>
            {matchingCities.filter((city) => city !== 'All Kenya').map((city) => (
              <Pressable key={city} style={({ hovered, pressed }) => [styles.citySuggestion, hovered && styles.citySuggestionHover, pressed && styles.controlPressed]} onPress={() => selectCity(city)}>
                <Text style={styles.citySuggestionText}>{city}</Text>
                <Text style={styles.citySuggestionHint}>Show charging stations</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.cityFilters}>
          {cities.map((city) => (
            <Pressable key={city} style={({ hovered, pressed }) => [styles.cityChip, hovered && styles.cityChipHover, pressed && styles.controlPressed, cityFilter === city && styles.cityChipSelected]} onPress={() => selectCity(city)}>
              <Text style={[styles.cityChipText, cityFilter === city && styles.cityChipTextSelected]}>{city}</Text>
            </Pressable>
          ))}
        </ScrollView>
        <Text style={styles.stationPickerLabel}>Select a charging station</Text>
        <Pressable style={({ hovered, pressed }) => [styles.pickerButton, hovered && styles.pickerButtonHover, pressed && styles.controlPressed, pickerOpen && styles.pickerButtonOpen]} onPress={() => setPickerOpen((open) => !open)}>
          <Text style={styles.pickerButtonText}>{selectedStation ? selectedStation.name : 'No stations available'}</Text>
          <Text style={styles.pickerChevron}>{pickerOpen ? '▲' : '▼'}</Text>
        </Pressable>
        {pickerOpen ? (
          <View style={styles.pickerMenu}>
            {visibleStations.map((station) => (
              <Pressable
                key={station.id}
                style={({ hovered, pressed }) => [styles.pickerItem, hovered && styles.pickerItemHover, pressed && styles.controlPressed, selectedStation && station.id === selectedStation.id && styles.pickerItemSelected]}
                onPress={() => handleSelectStation(station)}
              >
                <View style={styles.pickerItemCopy}>
                  <Text style={[styles.pickerItemName, selectedStation && station.id === selectedStation.id && styles.pickerItemNameSelected]}>{station.name}</Text>
                  <Text style={styles.pickerItemMeta}>{station.address}</Text>
                </View>
                <View style={styles.pickerItemBook}><Text style={styles.pickerItemBookText}>{station.isBookable ? 'Book' : 'Details'}</Text></View>
                <Text style={styles.pickerItemSlots}>{station.isBookable ? `${station.availableSlots} demo slots` : `${station.capacity ?? station.availableSlots} bays · capacity`}</Text>
              </Pressable>
            ))}
            {visibleStations.length === 0 ? <Text style={styles.emptySearch}>No stations match this search.</Text> : null}
          </View>
        ) : null}

        {/* Book now appears only after the driver actively picks a station from the dropdown. */}
        {selectedStationId && selectedStation && selectedStation.isBookable === true ? (
          <Pressable
            style={({ hovered, pressed }) => [styles.bookButton, hovered && styles.bookButtonHover, pressed && styles.controlPressed]}
            onPress={() => navigation.navigate('Booking', { stationId: selectedStation.id, city: cityFilter, recommendedStationIds })}
          >
            <Text style={styles.bookButtonText}>Book now</Text>
            <Text style={styles.bookButtonHint}>Continue to reserve and pay for {selectedStation.name}</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.mapLegend}><Text style={styles.mapLegendText}>{driverRoute?.isRoadRoute ? '📍 Road route shown from your location to the booked station.' : '📍 Tap a pin or use the picker to choose a station. The map zooms to it automatically.'}</Text></View>

      <HomeMap
        style={styles.map}
        stations={stations}
        selectedStationId={selectedStation ? selectedStation.id : null}
        focusStationId={focusStationId}
        driverRoute={driverRoute}
      />

      {selectedStation ? (
        <View style={styles.selectedCard}>
          <View style={styles.stationIcon}><Text style={styles.stationIconText}>⚡</Text></View>
          <View style={styles.stationCopy}>
            <Text style={styles.stationName}>{selectedStation.name}</Text>
            <Text style={styles.stationMeta}>{selectedStation.address}</Text>
            <View style={styles.stationMetaRow}>
              <Text style={styles.stationMetaStrong}>{selectedStation.connectorType}</Text>
              {selectedStation.powerKw ? (
                <>
                  <Text style={styles.metaDot}>·</Text>
                  <Text style={styles.stationMetaStrong}>{selectedStation.powerKw} kW</Text>
                </>
              ) : null}
              <Text style={styles.metaDot}>·</Text>
              {/* A real station imported from OpenStreetMap carries no tariff, so
                  showing a price would invent one. Only simulated stations have a
                  price, and it is labelled as a demo figure. */}
              {selectedStation.dataClass === 'real'
                ? <Text style={styles.stationMetaMuted}>Tariff not published</Text>
                : <Text style={styles.stationMetaStrong}>KES {selectedStation.pricePerKwh}/kWh (demo)</Text>}
            </View>
            {selectedStation.operator ? (
              <Text style={styles.stationMeta}>Operated by {selectedStation.operator}</Text>
            ) : null}
            {selectedStation.attribution ? (
              <Text style={styles.stationAttribution}>{selectedStation.attribution}</Text>
            ) : null}
          </View>
        </View>
      ) : null}

      {bookedStationId && navigationMode === 'later' ? (
        <View style={styles.navigationNotice}>
          <Text style={styles.navigationNoticeTitle}>Booking saved</Text>
          <Text style={styles.navigationNoticeText}>You can get directions to {selectedStation?.name || 'your charging station'} whenever you set off.</Text>
        </View>
      ) : null}

      {bookedStationId && navigationMode === 'pending' ? (
        <Modal transparent visible animationType="fade" onRequestClose={chooseDriveLater}>
          <View style={styles.locationOverlay}>
            <View style={styles.locationCard}>
              <Text style={styles.locationTitle}>Are you heading there now?</Text>
              <Text style={styles.locationHint}>Your booking is confirmed. Show directions now, or keep them for later.</Text>
              <Pressable style={styles.locationButton} onPress={chooseDriveNow}><Text style={styles.locationButtonText}>Show directions</Text></Pressable>
              <Pressable style={styles.laterButton} onPress={chooseDriveLater}><Text style={styles.laterButtonText}>Later</Text></Pressable>
            </View>
          </View>
        </Modal>
      ) : null}

      {/* After booking: ask for the driver's location so the fastest route can be mapped. */}
      {bookedStationId && navigationMode === 'now' && locationState !== 'granted' ? (
        <Modal transparent visible animationType="fade" onRequestClose={() => setLocationState('denied')}>
          <View style={styles.locationOverlay}>
            <View style={styles.locationCard}>
          <Text style={styles.locationTitle}>Payment confirmed. Get directions?</Text>
          <Text style={styles.locationHint}>Allow location access, or choose a familiar place below. The AI will map the road route from that starting point to {selectedStation?.name || 'your booked station'}.</Text>
          <Pressable style={styles.locationButton} onPress={() => handleRequestLocation()} disabled={locationState === 'requesting'}>
            <Text style={styles.locationButtonText}>{locationState === 'requesting' ? 'Checking your location...' : 'Use my current location'}</Text>
          </Pressable>
          <Text style={styles.manualLocationLabel}>No location access? Search for your current place</Text>
          <TextInput
            style={styles.manualLocationSearch}
            value={manualLocationQuery}
            onChangeText={(value) => { setManualLocationQuery(value); setManualLocationOpen(true); }}
            onFocus={() => setManualLocationOpen(true)}
            placeholder="Search city or mapped station"
            placeholderTextColor="#71859a"
            accessibilityLabel="Search current location"
          />
          {manualLocationOpen && manualLocationQuery.trim().length > 0 ? (
            <View style={styles.manualLocationResults}>
              {matchingManualLocations.map((location) => (
                <Pressable key={location.id} style={styles.manualLocationResult} onPress={() => selectManualLocation(location)}>
                  <Text style={styles.manualLocationResultTitle}>{location.label}</Text>
                  <Text style={styles.manualLocationResultDetail}>{location.detail}</Text>
                </Pressable>
              ))}
              {matchingManualLocations.length === 0 ? <Text style={styles.locationError}>No mapped Kenyan location found.</Text> : null}
            </View>
          ) : null}
          <Text style={styles.manualLocationHint}>Choose a city or charging station. Its mapped position will be used as your route starting point.</Text>
          {locationState === 'denied' ? <Text style={styles.locationError}>Location access was unavailable. Enter latitude and longitude to continue.</Text> : null}
          {routeLoading ? <Text style={styles.routeLoading}>Loading the road route...</Text> : null}
            </View>
          </View>
        </Modal>
      ) : null}

      {/* AI route suggestion once the location is known (post-booking). */}
      {locationState === 'granted' && suggestion ? (
        <View style={styles.suggestionCard}>
          <View style={styles.suggestionHeader}><Text style={styles.suggestionLabel}>FASTEST OPTION</Text><Text style={styles.suggestionLeaf}>♻</Text></View>
          <Text style={styles.suggestionStation}>{suggestion.stationName}</Text>
          <Text style={styles.routeFromText}>Route from {driverLocationLabel || 'your selected location'}</Text>
          <Text style={styles.routeToText}>Booked destination: {selectedStation?.name || suggestion.stationName}</Text>
          <View style={styles.suggestionMetrics}>
            <View><Text style={styles.suggestionValue}>{suggestion.etaMinutes} min</Text><Text style={styles.suggestionMetricLabel}>estimated driving</Text></View>
            <View><Text style={styles.suggestionValue}>KES {suggestion.estimatedCost}</Text><Text style={styles.suggestionMetricLabel}>est. cost (demo)</Text></View>
            <View><Text style={styles.suggestionValue}>{suggestion.availableSlots}</Text><Text style={styles.suggestionMetricLabel}>bays (capacity)</Text></View>
          </View>
          {/* This was previously "Navigation ready", which overstated a heuristic
              ranking and a demo OSRM line as real navigation. */}
          <Text style={styles.suggestionReason}>Demo ranking based on distance, a fixed traffic input, station price, and bay capacity. Not live navigation or traffic data.</Text>
        </View>
      ) : null}
      {locationState === 'granted' && routeNotification ? <View style={styles.routeNotification}><Text style={styles.routeNotificationText}>✓ {routeNotification}</Text></View> : null}
      {locationState === 'granted' && suggestionLoading ? (
        <View style={styles.suggestionLoading}><ActivityIndicator /><Text style={styles.suggestionLoadingText}>Finding the fastest route...</Text></View>
      ) : null}

      {/* Real navigation, handed off to an app that actually provides it. */}
      {bookedStationId && locationState === 'granted' && selectedStation ? (
        <NavigationHandoff station={selectedStation} style={styles.handoffCard} />
      ) : null}

      {reservations.length > 0 ? (
        <View style={styles.reservationsSection}>
          <Text style={styles.reservationsHeading}>Your booked charging slots</Text>
          {bookingMessage ? <Text style={styles.bookingMessage}>{bookingMessage}</Text> : null}
          {reservations.map((reservation) => (
            <View key={reservation.id} style={styles.reservationNotice}>
              <View style={styles.reservationCopy}>
                <Text style={styles.reservationTitle}>{reservation.stationName}</Text>
                <Text style={styles.reservationStatus}>Booking confirmed</Text>
                <Text style={styles.reservationText}>{new Date(reservation.slotTime).toLocaleString()}</Text>
              </View>
              <Pressable
                style={styles.reservationButton}
                onPress={() => startPostBookingRoute({ id: reservation.stationId, name: reservation.stationName }, reservation.id)}
              >
                <Text style={styles.reservationButtonText}>Show directions</Text>
              </Pressable>
              <Pressable style={styles.changeReservationButton} onPress={() => changeBooking(reservation)}>
                <Text style={styles.changeReservationButtonText}>Change booking and refund to wallet</Text>
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
      {loading ? <Text style={styles.loading}>Loading nearby stations...</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f5f7f4' }, webScroll: { flex: 0, height: '100vh', maxHeight: '100vh', overflowY: 'scroll', scrollbarWidth: 'auto' }, content: { paddingBottom: 60 }, header: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 28, paddingBottom: 26, backgroundColor: '#0e2a22', zIndex: 20, elevation: 20 }, eyebrow: { color: '#8ee3b1', fontWeight: '800', fontSize: 11, letterSpacing: 1.4 }, title: { color: '#fff', fontSize: 28, fontWeight: '800', marginTop: 8 }, subtitle: { color: '#d5e5dc', fontSize: 14, marginTop: 7, maxWidth: 260, lineHeight: 20 }, menuContainer: { position: 'relative', alignItems: 'flex-end', zIndex: 30 }, menuContainerWeb: { position: 'fixed', top: 20, right: 18, zIndex: 1000 }, menuButton: { width: 42, height: 42, borderRadius: 10, alignItems: 'center', justifyContent: 'center', gap: 4, backgroundColor: '#1cb81c', shadowColor: '#061b13', shadowOpacity: 0.3, shadowRadius: 7, shadowOffset: { width: 0, height: 3 }, elevation: 5 }, menuButtonHover: { backgroundColor: '#35d235', transform: [{ scale: 1.04 }] }, menuButtonOpen: { backgroundColor: '#168f16' }, menuLine: { width: 22, height: 2, borderRadius: 1, backgroundColor: '#f3fff7' }, menuPanel: { position: 'absolute', top: 48, right: 0, minWidth: 180, backgroundColor: '#fff', borderRadius: 10, padding: 5, borderWidth: 1, borderColor: '#dbe4de', shadowColor: '#102a20', shadowOpacity: 0.16, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 24, zIndex: 1000 }, menuItem: { paddingHorizontal: 12, paddingVertical: 10 }, menuItemText: { color: '#19362c', fontWeight: '800' }, menuDivider: { height: 1, backgroundColor: '#e4ece7', marginHorizontal: 8, marginVertical: 4 }, logoutButton: { borderTopWidth: 0 }, logoutButtonText: { color: '#b43830', fontWeight: '800' }, controlPressed: { opacity: 0.78 },
  statusCard: { marginHorizontal: 16, marginTop: 10, backgroundColor: '#fff', borderRadius: 14, padding: 14, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#e1e8e3' }, statusDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#20a464', marginRight: 10 }, statusDotOffline: { backgroundColor: '#d98a14' }, statusCopy: { flex: 1 }, statusText: { fontWeight: '700', color: '#19362c' }, statusHint: { color: '#697a72', fontSize: 12, marginTop: 4 },
  connectionBanner: { marginHorizontal: 16, marginTop: 10, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, borderWidth: 1 }, connectionBannerOffline: { backgroundColor: '#fdf1dd', borderColor: '#e6b565' }, connectionBannerOnline: { backgroundColor: '#e6f6ec', borderColor: '#7fc9a1' }, connectionBannerText: { fontWeight: '800', color: '#19362c' },
  // Horizontal padding so the provenance banner lines up with the other cards.
  provenanceBanner: { marginHorizontal: 16 },
  // Station picker dropdown, merged with the Book button above the map.
  pickerSection: { marginHorizontal: 16, marginTop: 14, marginBottom: 12, zIndex: 2 }, pickerLabel: { color: '#3c5148', fontSize: 12, fontWeight: '700', marginBottom: 6 }, stationSearch: { backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: '#c8d6cd', paddingHorizontal: 14, paddingVertical: 12, color: '#12291f', marginBottom: 9 }, citySuggestions: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#dbe4de', borderRadius: 12, marginBottom: 9, overflow: 'hidden', shadowColor: '#102a20', shadowOpacity: 0.1, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 3 }, citySuggestion: { paddingHorizontal: 14, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: '#eef3f0', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, citySuggestionHover: { backgroundColor: '#eef8f1' }, citySuggestionText: { color: '#19362c', fontWeight: '800' }, citySuggestionHint: { color: '#697a72', fontSize: 11 }, cityFilters: { gap: 8, paddingBottom: 10 }, cityChip: { borderWidth: 1, borderColor: '#c8d6cd', backgroundColor: '#fff', borderRadius: 18, paddingHorizontal: 12, paddingVertical: 8 }, cityChipHover: { backgroundColor: '#eef8f1', borderColor: '#1cb81c' }, cityChipSelected: { backgroundColor: '#1cb81c', borderColor: '#1cb81c' }, cityChipText: { color: '#496157', fontSize: 12, fontWeight: '700' }, cityChipTextSelected: { color: '#fff' }, stationPickerLabel: { color: '#3c5148', fontSize: 12, fontWeight: '700', marginTop: 3, marginBottom: 6 }, pickerButton: { backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: '#c8d6cd', paddingHorizontal: 14, paddingVertical: 13, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, pickerButtonHover: { borderColor: '#1cb81c', backgroundColor: '#f4fff6' }, pickerButtonOpen: { borderColor: '#16814e', borderWidth: 2 }, pickerButtonText: { color: '#12291f', fontSize: 15, fontWeight: '700', flex: 1 }, pickerChevron: { color: '#607168', fontSize: 12, marginLeft: 8 },
  pickerMenu: { backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: '#dbe4de', marginTop: 6, overflow: 'hidden', shadowColor: '#102a20', shadowOpacity: 0.12, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 4 }, pickerItem: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#eef3f0' }, pickerItemHover: { backgroundColor: '#eef8f1' }, pickerItemSelected: { backgroundColor: '#eef8f1' }, pickerItemCopy: { flex: 1 }, pickerItemName: { color: '#19362c', fontSize: 14, fontWeight: '700' }, pickerItemNameSelected: { color: '#0f6135' }, pickerItemMeta: { color: '#5b6f66', fontSize: 12, marginTop: 2 }, pickerItemSlots: { color: '#0f6135', fontSize: 12, fontWeight: '800', marginLeft: 8 }, pickerItemBook: { backgroundColor: '#16814e', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, marginLeft: 8 }, pickerItemBookText: { color: '#fff', fontSize: 12, fontWeight: '800' }, emptySearch: { color: '#697a72', padding: 14, fontSize: 13 },
  bookButton: { backgroundColor: '#16814e', borderRadius: 12, alignItems: 'center', padding: 16, marginTop: 10 }, bookButtonHover: { backgroundColor: '#1ca85e', transform: [{ translateY: -1 }] }, bookButtonText: { color: '#fff', fontWeight: '800', fontSize: 16 }, bookButtonHint: { color: '#d5f2df', fontSize: 11, marginTop: 4 },
  // Taller map: the bottom section was removed to free up space.
  map: { height: 420, marginHorizontal: 16, borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: '#dbe4de' }, mapLegend: { marginHorizontal: 16, marginTop: 10 }, mapLegendText: { color: '#697a72', fontSize: 12, lineHeight: 17 },
  // Card summarising the station currently shown on the map.
  selectedCard: { marginHorizontal: 16, marginTop: 12, backgroundColor: '#fff', borderRadius: 14, padding: 15, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#dbe4de', shadowColor: '#102a20', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 2 },
  stationIcon: { width: 44, height: 44, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: '#e4f6ea', marginRight: 12 }, stationIconText: { fontSize: 20 }, stationCopy: { flex: 1 }, stationName: { color: '#12291f', fontWeight: '800', fontSize: 16, marginBottom: 4 }, stationMeta: { color: '#4a5d54', fontSize: 13, lineHeight: 19 }, stationMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4 }, stationMetaStrong: { color: '#19362c', fontSize: 13, fontWeight: '700' }, metaDot: { color: '#8a9a91', fontSize: 13 }, stationMetaMuted: { color: '#7b8b83', fontSize: 13, fontStyle: 'italic' }, stationAttribution: { color: '#8a9a91', fontSize: 10, marginTop: 5, lineHeight: 14 },
  // Location request + AI route suggestion cards.
  locationOverlay: { flex: 1, backgroundColor: 'rgba(10, 31, 23, 0.42)', justifyContent: 'center', padding: 20 }, locationCard: { backgroundColor: '#eef4ff', borderRadius: 14, padding: 15, borderWidth: 1, borderColor: '#c9d9f7', shadowColor: '#102a20', shadowOpacity: 0.2, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 8 }, locationTitle: { color: '#12291f', fontWeight: '800', fontSize: 15, marginBottom: 5 }, locationHint: { color: '#4a5d6e', fontSize: 13, lineHeight: 19 }, locationButton: { backgroundColor: '#1242d6', borderRadius: 11, alignItems: 'center', padding: 14, marginTop: 12 }, locationButtonText: { color: '#fff', fontWeight: '800', fontSize: 14 }, laterButton: { borderWidth: 1, borderColor: '#9eb4c9', borderRadius: 11, alignItems: 'center', padding: 13, marginTop: 9 }, laterButtonText: { color: '#36536e', fontWeight: '800', fontSize: 14 }, manualLocationLabel: { color: '#4a5d6e', fontSize: 12, fontWeight: '700', marginTop: 14, marginBottom: 7 }, manualLocationSearch: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#c9d9f7', borderRadius: 9, padding: 11, color: '#12291f' }, manualLocationResults: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#d3e0f0', borderRadius: 9, marginTop: 6, overflow: 'hidden' }, manualLocationResult: { paddingHorizontal: 11, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: '#edf2f7' }, manualLocationResultTitle: { color: '#12291f', fontWeight: '800', fontSize: 13 }, manualLocationResultDetail: { color: '#607589', fontSize: 11, marginTop: 2 }, manualLocationHint: { color: '#607589', fontSize: 11, lineHeight: 16, marginTop: 7 }, locationError: { color: '#b43830', fontSize: 12, marginTop: 8, padding: 10 }, routeLoading: { color: '#4a5d6e', fontSize: 12, marginTop: 8 }, navigationNotice: { marginHorizontal: 16, marginTop: 12, backgroundColor: '#e8f7ee', borderWidth: 1, borderColor: '#b9e5c7', borderRadius: 14, padding: 14 }, navigationNoticeTitle: { color: '#19362c', fontWeight: '800', fontSize: 15 }, navigationNoticeText: { color: '#356447', fontSize: 12, lineHeight: 18, marginTop: 4 }, navigationNoticeButton: { alignSelf: 'flex-start', backgroundColor: '#16814e', borderRadius: 9, paddingHorizontal: 12, paddingVertical: 9, marginTop: 10 }, navigationNoticeButtonText: { color: '#fff', fontWeight: '800', fontSize: 12 },
  suggestionCard: { marginHorizontal: 16, marginTop: 12, backgroundColor: '#fff', borderRadius: 14, padding: 15, borderWidth: 1, borderColor: '#dce7df', shadowColor: '#102a20', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 2 }, suggestionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, suggestionLabel: { color: '#16814e', fontSize: 10, fontWeight: '800', letterSpacing: 1.2 }, suggestionLeaf: { fontSize: 22 }, suggestionStation: { color: '#19362c', fontSize: 18, fontWeight: '800', marginTop: 5 }, routeFromText: { color: '#356447', fontSize: 12, fontWeight: '700', marginTop: 5 }, routeToText: { color: '#607168', fontSize: 12, marginTop: 3 }, suggestionMetrics: { flexDirection: 'row', justifyContent: 'space-between', backgroundColor: '#eff8f1', padding: 12, borderRadius: 10, marginTop: 12 }, suggestionValue: { color: '#19362c', fontWeight: '800', fontSize: 15 }, suggestionMetricLabel: { color: '#607168', fontSize: 10, marginTop: 3 }, suggestionReason: { color: '#5b6f66', fontSize: 12, lineHeight: 18, marginTop: 10 }, stopNavigationButton: { alignSelf: 'flex-start', borderWidth: 1, borderColor: '#c9d9d0', borderRadius: 9, paddingHorizontal: 12, paddingVertical: 9, marginTop: 12 }, stopNavigationButtonText: { color: '#b43830', fontWeight: '800', fontSize: 12 },
  suggestionLoading: { marginHorizontal: 16, marginTop: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }, suggestionLoadingText: { color: '#697a72', fontSize: 13 },
  handoffCard: { marginHorizontal: 16, marginTop: 12 },
  handoffCard: { marginHorizontal: 16, marginTop: 12 },
  routeNotification: { marginHorizontal: 16, marginTop: 10, backgroundColor: '#e8f7ee', borderWidth: 1, borderColor: '#b9e5c7', borderRadius: 10, padding: 11 }, routeNotificationText: { color: '#356447', fontSize: 12, lineHeight: 17, fontWeight: '700' },
  reservationsSection: { marginTop: 14 }, reservationsHeading: { marginHorizontal: 16, color: '#19362c', fontSize: 15, fontWeight: '800', marginBottom: 8 }, bookingMessage: { marginHorizontal: 16, color: '#356447', fontSize: 12, marginBottom: 8 }, reservationNotice: { marginHorizontal: 16, marginBottom: 9, padding: 13, backgroundColor: '#eaf7ee', borderWidth: 1, borderColor: '#b5e6c5', borderRadius: 12 }, reservationCopy: { flex: 1 }, reservationTitle: { color: '#167343', fontWeight: '800', marginBottom: 3 }, reservationStatus: { color: '#356447', fontSize: 12, fontWeight: '700', marginBottom: 4 }, reservationText: { color: '#356447', fontSize: 13, lineHeight: 18 }, reservationButton: { alignSelf: 'flex-start', backgroundColor: '#16814e', borderRadius: 9, paddingHorizontal: 12, paddingVertical: 9, marginTop: 10 }, reservationButtonText: { color: '#fff', fontWeight: '800', fontSize: 12 }, changeReservationButton: { alignSelf: 'flex-start', borderWidth: 1, borderColor: '#16814e', borderRadius: 9, paddingHorizontal: 12, paddingVertical: 9, marginTop: 8 }, changeReservationButtonText: { color: '#16814e', fontWeight: '800', fontSize: 12 }, vehicleLink: { alignSelf: 'center', padding: 16 }, vehicleLinkText: { color: '#16814e', fontWeight: '800', fontSize: 13 }, loading: { padding: 12, textAlign: 'center', color: '#697a72' }
});
