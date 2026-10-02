import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, View, Text, TextInput, Pressable, StyleSheet } from 'react-native';
import { createBooking, fetchProfile, fetchStations } from '../api';

// Build future slot times only. Past reservations are intentionally excluded from
// the active booking list, so the booking form must never default to a past time.
const generateSlotOptions = (availableSlots) => {
  const nextSlot = new Date();
  nextSlot.setSeconds(0, 0);
  nextSlot.setMinutes(nextSlot.getMinutes() < 30 ? 30 : 0);
  if (nextSlot.getMinutes() === 0) nextSlot.setHours(nextSlot.getHours() + 1);

  return Array.from({ length: availableSlots }, (_, index) => {
    const date = new Date(nextSlot);
    date.setMinutes(date.getMinutes() + index * 30);

    const formattedLabel = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
    return {
      label: formattedLabel,
      value: date.toISOString()
    };
  });
};

export default function BookingScreen({ navigation, token, route }) {
  // Booking state keeps the selected station, time, and filter UI in sync.
  const [stations, setStations] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [stationId, setStationId] = useState(null);
  const [slotTime, setSlotTime] = useState('');
  const [loading, setLoading] = useState(false);
  const [stationDropdownOpen, setStationDropdownOpen] = useState(false);
  const [stationQuery, setStationQuery] = useState('');
  const [showBackToTop, setShowBackToTop] = useState(false);
  const recommendedStationIds = route?.params?.recommendedStationIds || [];
  const selectedCity = route?.params?.city || 'All Kenya';
  const [manualTime, setManualTime] = useState('');
  const [vehicleType, setVehicleType] = useState('Saloon Car');
  const [vehicleRegistration, setVehicleRegistration] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [bookingError, setBookingError] = useState('');
  const [suggestedSlotTime, setSuggestedSlotTime] = useState('');
  const [slotNotice, setSlotNotice] = useState('');
  const formScrollRef = useRef(null);

  // Populate the booking form with the current station list from the API.
  useEffect(() => {
    const loadStations = async () => {
      const [stationData, profile] = await Promise.all([fetchStations(token), fetchProfile(token)]);
      const stationList = stationData || [];
      const registeredVehicles = profile?.vehicles || [];
      setStations(stationList);
      setVehicles(registeredVehicles);
      const requestedStationId = route?.params?.stationId;
      if (requestedStationId && stationList.some((station) => station.id === requestedStationId && station.isBookable && (selectedCity === 'All Kenya' || station.address.endsWith(selectedCity)))) {
        setStationId(requestedStationId);
      } else if (stationList.find((station) => station.isBookable && (selectedCity === 'All Kenya' || station.address.endsWith(selectedCity)))?.id) {
        setStationId(stationList.find((station) => station.isBookable && (selectedCity === 'All Kenya' || station.address.endsWith(selectedCity))).id);
      }
      if (registeredVehicles?.[0]) {
        setVehicleType(registeredVehicles[0].type);
        setVehicleRegistration(registeredVehicles[0].registration);
      }
    };
    loadStations().catch(() => setBookingError('Unable to load booking details. Check your connection and try again.'));
  }, [token]);

  // Keep the default slot aligned with the selected station's availability.
  useEffect(() => {
    const selectedStation = stations.find((station) => station.id === stationId);
    if (!selectedStation) {
      setSlotTime('');
      setManualTime('');
      return;
    }

    const options = generateSlotOptions(selectedStation.availableSlots);
    if (options.length > 0 && !manualTime) {
      setSlotTime(options[0].value);
      setManualTime(options[0].label);
    }
  }, [stationId, stations, manualTime]);

  // Search narrows the station list by name, address, or connector type.
  const filteredStations = [...stations]
    .filter((station) => {
      if (!station.isBookable) return false;
      const query = stationQuery.toLowerCase();
      const matchesCity = selectedCity === 'All Kenya' || station.address.endsWith(selectedCity);
      return matchesCity && (
        station.name.toLowerCase().includes(query) ||
        station.address.toLowerCase().includes(query) ||
        station.connectorType.toLowerCase().includes(query)
      );
    })
    .sort((a, b) => {
      const aRank = recommendedStationIds.indexOf(a.id);
      const bRank = recommendedStationIds.indexOf(b.id);
      if (aRank === -1 && bRank === -1) return 0;
      if (aRank === -1) return 1;
      if (bRank === -1) return -1;
      return aRank - bRank;
    });

  const selectedStation = stations.find((station) => station.id === stationId);

  const updateSlotTime = (value) => {
    setManualTime(value);
    setBookingError('');
    setSuggestedSlotTime('');
    setSlotNotice('');
    const match = value.trim().match(/^([01]\d|2[0-3]):([0-5]\d)$/);
    if (!match) {
      setSlotTime('');
      setFieldErrors((current) => ({ ...current, slotTime: value ? 'Use the 24-hour format HH:MM, for example 14:30.' : 'Enter a charging time.' }));
      return;
    }

    const selectedDate = new Date();
    selectedDate.setHours(Number(match[1]), Number(match[2]), 0, 0);
    // A time entered earlier than the current time is interpreted as tomorrow,
    // preventing a booking from disappearing after the active-list refresh.
    if (selectedDate.getTime() <= Date.now()) {
      selectedDate.setDate(selectedDate.getDate() + 1);
      setSlotNotice(`That time has passed today, so the reservation is scheduled for tomorrow at ${value}.`);
    }
    setSlotTime(selectedDate.toISOString());
    setFieldErrors((current) => ({ ...current, slotTime: '' }));
  };

  // Send the booking request to the backend and report success or conflicts.
  const handleBooking = async () => {
    setBookingError('');
    setSuggestedSlotTime('');
    const errors = {};
    const selectedStation = stations.find((station) => station.id === stationId);
    if (!selectedStation?.isBookable) errors.station = 'This listing has no live availability, so it cannot be reserved.';
    if (!slotTime) errors.slotTime = 'Enter a valid charging time in HH:MM format.';
    if (!vehicleRegistration.trim()) errors.vehicle = 'Choose one of your registered vehicles.';
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setLoading(true);
    try {
      const result = await createBooking(token, stationId, slotTime, vehicleType, vehicleRegistration);
      if (result.id) {
        const selectedStation = stations.find((station) => station.id === stationId);
        navigation.replace('Payments', {
          booking: result,
          station: selectedStation,
          suggestedAmount: selectedStation?.pricePerKwh || 500
        });
      } else {
        setBookingError(result.message || 'Station or slot is unavailable at this time.');
        setSuggestedSlotTime(result.suggestedSlotTime || '');
      }
    } catch (error) {
      setBookingError('Unable to reserve this slot. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView style={styles.scrollView} contentContainerStyle={styles.container} nestedScrollEnabled keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={true}>
      {/* Back navigation returns the user to the home hub. */}
      <Pressable style={styles.backButton} onPress={() => navigation.goBack()}>
        <Text style={styles.backText}>← Back</Text>
      </Pressable>

      {/* Booking form for the charger reservation flow. */}
      <Text style={styles.title}>Book a Charging Slot</Text>

      <View style={styles.formShell}>
        {showBackToTop ? (
          <Pressable style={styles.scrollButton} onPress={() => formScrollRef.current?.scrollTo({ y: 0, animated: true })}>
            <Text style={styles.scrollButtonText}>↑ Back to top</Text>
          </Pressable>
        ) : null}

        <ScrollView
          ref={formScrollRef}
          style={styles.formScroll}
          contentContainerStyle={styles.formContent}
          nestedScrollEnabled
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={true}
          onScroll={(event) => {
            const offsetY = event.nativeEvent.contentOffset.y;
            setShowBackToTop(offsetY > 80);
          }}
          scrollEventThrottle={100}
        >
          <View style={styles.cityScope}>
            <Text style={styles.cityScopeLabel}>BOOKING LOCATION</Text>
            <Text style={styles.cityScopeText}>{selectedCity === 'All Kenya' ? 'All Kenya' : selectedCity}</Text>
          </View>
          {stations.length > 0 && !stations.some((station) => station.isBookable) ? (
            <Text style={styles.helperText}>Verified station locations are available, but they provide capacity rather than live slot availability. Reservations are paused.</Text>
          ) : null}
          <Text style={styles.label}>Search stations</Text>
          <TextInput
            style={styles.searchInput}
            placeholder="Search by station name, address, or connector"
            value={stationQuery}
            onFocus={() => setStationDropdownOpen(true)}
            onChangeText={(value) => {
              setStationQuery(value);
              setStationDropdownOpen(true);
            }}
          />

          {/* Station picker shows the filtered charging network list. */}
          <Text style={styles.label}>Station</Text>
          <Pressable
            style={[styles.dropdown, fieldErrors.station && styles.inputError]}
            onPress={() => setStationDropdownOpen((value) => !value)}
          >
            <Text style={styles.dropdownText}>{selectedStation?.name || 'Select a station'}</Text>
            <Text style={styles.dropdownCaret}>{stationDropdownOpen ? '▲' : '▼'}</Text>
          </Pressable>
          {fieldErrors.station ? <Text style={styles.fieldErrorText}>{fieldErrors.station}</Text> : null}

          {(stationDropdownOpen || stationQuery.trim().length > 0) && (
            <View style={styles.dropdownList}>
              {filteredStations.map((station) => (
                <Pressable
                  key={station.id}
                  style={styles.dropdownItem}
                  onPress={() => {
                    setStationId(station.id);
                    setStationDropdownOpen(false);
                    setFieldErrors((current) => ({ ...current, station: '' }));
                  }}
                >
                  <Text style={styles.itemTitle}>{station.name}</Text>
                  <Text style={styles.itemDetail}>{station.address}</Text>
                  <Text style={styles.itemMeta}>
                    {station.connectorType} • {station.capacity ?? station.availableSlots} bay(s) • {station.dataClass === 'real' ? 'tariff not published' : `KES ${station.pricePerKwh}/kWh (demo)`}
                  </Text>
                </Pressable>
              ))}
              {filteredStations.length === 0 && (
                <Text style={styles.noResultsText}>No stations found for that search.</Text>
              )}
            </View>
          )}

          {selectedStation ? (
            // Selected station summary helps the user confirm the reservation target.
            <View style={styles.summaryCard}>
              <Text style={styles.summaryTitle}>Selected station details</Text>
              <Text style={styles.summaryText}>Address: {selectedStation.address}</Text>
              <Text style={styles.summaryText}>Connector: {selectedStation.connectorType}</Text>
              {/* Capacity is what the source data provides; live occupancy is not
                  available from any source used by this app. */}
              <Text style={styles.summaryText}>Bays (capacity): {selectedStation.capacity ?? selectedStation.availableSlots}</Text>
              <Text style={styles.summaryText}>
                {selectedStation.dataClass === 'real'
                  ? 'Price: not published in source data'
                  : `Price: KES ${selectedStation.pricePerKwh} / kWh (simulated)`}
              </Text>
              {selectedStation.operator ? (
                <Text style={styles.summaryText}>Operator: {selectedStation.operator}</Text>
              ) : null}
            </View>
          ) : null}

          <Text style={styles.label}>Choose your slot time (24-hour)</Text>
          <TextInput
            style={[styles.searchInput, fieldErrors.slotTime && styles.inputError]}
            placeholder="Type a time, e.g. 14:30"
            value={manualTime}
            onChangeText={updateSlotTime}
          />
          <Text style={styles.helperText}>Enter a time in 24-hour format, such as 08:00 or 18:30. Past times are automatically scheduled for tomorrow.</Text>
          {slotNotice ? <Text style={styles.slotNoticeText}>{slotNotice}</Text> : null}
          {fieldErrors.slotTime ? <Text style={styles.fieldErrorText}>{fieldErrors.slotTime}</Text> : null}

          <Text style={styles.label}>Registered vehicle</Text>
          <View style={[styles.vehicleTypes, fieldErrors.vehicle && styles.vehicleTypesError]}>
            {vehicles.map((vehicle) => (
              <Pressable
                key={vehicle.registration}
                style={[styles.vehicleTypeButton, vehicleRegistration === vehicle.registration && styles.vehicleTypeButtonSelected]}
                onPress={() => {
                  setVehicleType(vehicle.type);
                  setVehicleRegistration(vehicle.registration);
                  setFieldErrors((current) => ({ ...current, vehicle: '' }));
                }}
              >
                <Text style={[styles.vehicleTypeText, vehicleRegistration === vehicle.registration && styles.vehicleTypeTextSelected]}>{vehicle.type}: {vehicle.registration}</Text>
              </Pressable>
            ))}
            {vehicles.length === 0 ? <Text style={styles.noResultsText}>No registered vehicles are available for this account.</Text> : null}
          </View>
          {fieldErrors.vehicle ? <Text style={styles.fieldErrorText}>{fieldErrors.vehicle}</Text> : null}

          {bookingError ? (
            <View style={styles.bookingFeedback}>
              <Text style={styles.bookingErrorText}>{bookingError}</Text>
              {suggestedSlotTime ? (
                <Pressable
                  style={styles.suggestionButton}
                  onPress={() => {
                    setSlotTime(suggestedSlotTime);
                    setManualTime(new Date(suggestedSlotTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }));
                    setBookingError('');
                    setSuggestedSlotTime('');
                    setFieldErrors((current) => ({ ...current, slotTime: '' }));
                  }}
                >
                  <Text style={styles.suggestionButtonText}>Use suggested time: {new Date(suggestedSlotTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })}</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {/* Final action submits the booking to the backend. */}
          <Pressable style={({ hovered, pressed }) => [styles.button, hovered && styles.buttonHover, pressed && styles.buttonPressed]} onPress={handleBooking} disabled={loading || !slotTime || !vehicleRegistration.trim()}>
            <Text style={styles.buttonText}>{loading ? 'Booking...' : 'Reserve Slot'}</Text>
          </Pressable>
        </ScrollView>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: 24, backgroundColor: '#fff' },
  title: { fontSize: 24, fontWeight: '700', marginBottom: 16 },
  formShell: { borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 14, padding: 10, backgroundColor: '#f8fafc' },
  scrollButton: { backgroundColor: '#0f172a', paddingVertical: 10, borderRadius: 8, alignItems: 'center', marginBottom: 8 },
  scrollButtonText: { color: '#fff', fontWeight: '700' },
  formScroll: { maxHeight: 420 },
  formContent: { paddingBottom: 8 },
  cityScope: { backgroundColor: '#e8f7ee', borderWidth: 1, borderColor: '#b9e5c7', borderRadius: 10, padding: 11, marginBottom: 16 },
  cityScopeLabel: { color: '#16814e', fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  cityScopeText: { color: '#19362c', fontWeight: '800', marginTop: 4 },
  label: { fontSize: 14, color: '#64748b', marginBottom: 6 },
  dropdown: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#f8fafc',
    padding: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    marginBottom: 12
  },
  dropdownText: { color: '#0f172a', fontWeight: '600' },
  dropdownCaret: { color: '#64748b' },
  dropdownList: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 10,
    marginBottom: 16,
    overflow: 'hidden',
    maxHeight: 240,
  },
  scrollView: {
    flex: 1,
  },
  searchInput: {
    backgroundColor: '#f8fafc',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    marginBottom: 16,
    color: '#0f172a'
  },
  helperText: { color: '#64748b', fontSize: 12, lineHeight: 18, marginTop: -6, marginBottom: 12 },
  inputError: { borderWidth: 2, borderColor: '#ef4444' },
  vehicleTypes: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  vehicleTypesError: { borderWidth: 2, borderColor: '#ef4444', borderRadius: 8, padding: 8 },
  vehicleTypeButton: { borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, backgroundColor: '#fff' },
  vehicleTypeButtonSelected: { backgroundColor: '#0f172a', borderColor: '#0f172a' },
  vehicleTypeText: { color: '#334155', fontSize: 13, fontWeight: '600' },
  vehicleTypeTextSelected: { color: '#fff' },
  dropdownItem: {
    padding: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0'
  },
  itemTitle: { color: '#0f172a', fontWeight: '700', marginBottom: 4 },
  itemDetail: { color: '#475569', marginBottom: 4 },
  itemMeta: { color: '#64748b', fontSize: 12 },
  noResultsText: { color: '#64748b', padding: 14 },
  summaryCard: {
    backgroundColor: '#f8fafc',
    padding: 14,
    borderRadius: 10,
    marginBottom: 16
  },
  summaryTitle: { fontWeight: '700', marginBottom: 6, color: '#0f172a' },
  summaryText: { color: '#334155', marginBottom: 4 },
  noSlotsText: { color: '#ef4444', fontSize: 14, padding: 14 },
  fieldErrorText: { color: '#b91c1c', fontSize: 13, marginTop: 0, marginBottom: 12 },
  slotNoticeText: { color: '#166534', fontSize: 12, lineHeight: 18, marginTop: -6, marginBottom: 12 },
  bookingFeedback: { backgroundColor: '#fef2f2', borderWidth: 1, borderColor: '#fca5a5', borderRadius: 8, padding: 12, marginBottom: 16 },
  bookingErrorText: { color: '#b91c1c', marginBottom: 8 },
  suggestionButton: { backgroundColor: '#b91c1c', padding: 10, borderRadius: 6, alignItems: 'center' },
  suggestionButtonText: { color: '#fff', fontWeight: '700' },
  button: { backgroundColor: '#0f172a', padding: 14, borderRadius: 10, alignItems: 'center' },
  buttonHover: { backgroundColor: '#243b5a', transform: [{ translateY: -1 }] },
  buttonPressed: { opacity: 0.78 },
  buttonText: { color: '#fff', fontWeight: '700' },
  backButton: { marginBottom: 16 },
  backText: { color: '#2563eb', fontWeight: '700' }
});
