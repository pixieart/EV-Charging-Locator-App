import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, View, Text, TextInput, Pressable, StyleSheet, Alert } from 'react-native';
import { createBooking, fetchStations } from '../api';

const generateSlotOptions = (availableSlots) => {
  const now = new Date();
  const startHour = 6;
  const slotDurationHours = 1;

  return Array.from({ length: availableSlots }, (_, index) => {
    const date = new Date(now);
    const hour = startHour + Math.floor(index / 2);
    const minute = index % 2 === 0 ? 0 : 30;
    date.setHours(hour, minute, 0, 0);

    const formattedLabel = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
    return {
      label: formattedLabel,
      value: date.toISOString()
    };
  });
};

export default function BookingScreen({ navigation, token }) {
  const [stations, setStations] = useState([]);
  const [stationId, setStationId] = useState(null);
  const [slotTime, setSlotTime] = useState('');
  const [loading, setLoading] = useState(false);
  const [stationDropdownOpen, setStationDropdownOpen] = useState(false);
  const [stationQuery, setStationQuery] = useState('');
  const [showBackToTop, setShowBackToTop] = useState(false);
  const [manualTime, setManualTime] = useState('');
  const formScrollRef = useRef(null);

  useEffect(() => {
    const loadStations = async () => {
      const data = await fetchStations(token);
      const stationList = data || [];
      setStations(stationList);
      if (stationList?.[0]?.id) {
        setStationId(stationList[0].id);
      }
    };
    loadStations();
  }, [token]);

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

  const filteredStations = stations.filter((station) => {
    const query = stationQuery.toLowerCase();
    return (
      station.name.toLowerCase().includes(query) ||
      station.address.toLowerCase().includes(query) ||
      station.connectorType.toLowerCase().includes(query)
    );
  });

  const selectedStation = stations.find((station) => station.id === stationId);

  const handleBooking = async () => {
    if (!stationId || !slotTime) {
      return Alert.alert('Choose a slot', 'Please select a station and an available slot before booking.');
    }

    setLoading(true);
    try {
      const result = await createBooking(token, stationId, slotTime);
      if (result.id) {
        Alert.alert('Slot booked', `Your slot at ${result.stationName} is reserved.`);
        navigation.goBack();
      } else {
        Alert.alert('Unavailable', result.message || 'Station or slot unavailable at this time.');
      }
    } catch (error) {
      Alert.alert('Unavailable', 'Station or slot unavailable at this time.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView style={styles.scrollView} contentContainerStyle={styles.container} nestedScrollEnabled keyboardShouldPersistTaps="handled">
      <Pressable style={styles.backButton} onPress={() => navigation.goBack()}>
        <Text style={styles.backText}>← Back</Text>
      </Pressable>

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
          showsVerticalScrollIndicator={false}
          onScroll={(event) => {
            const offsetY = event.nativeEvent.contentOffset.y;
            setShowBackToTop(offsetY > 80);
          }}
          scrollEventThrottle={100}
        >
          <Text style={styles.label}>Search stations</Text>
          <TextInput
            style={styles.searchInput}
            placeholder="Search by station name, address, or connector"
            value={stationQuery}
            onChangeText={setStationQuery}
          />

          <Text style={styles.label}>Station</Text>
          <Pressable
            style={styles.dropdown}
            onPress={() => setStationDropdownOpen((value) => !value)}
          >
            <Text style={styles.dropdownText}>{selectedStation?.name || 'Select a station'}</Text>
            <Text style={styles.dropdownCaret}>{stationDropdownOpen ? '▲' : '▼'}</Text>
          </Pressable>

          {stationDropdownOpen && (
            <View style={styles.dropdownList}>
              {filteredStations.map((station) => (
                <Pressable
                  key={station.id}
                  style={styles.dropdownItem}
                  onPress={() => {
                    setStationId(station.id);
                    setStationDropdownOpen(false);
                    setSlotDropdownOpen(false);
                  }}
                >
                  <Text style={styles.itemTitle}>{station.name}</Text>
                  <Text style={styles.itemDetail}>{station.address}</Text>
                  <Text style={styles.itemMeta}>
                    {station.connectorType} • {station.availableSlots} slot(s) available • KES {station.pricePerKwh}/kWh
                  </Text>
                </Pressable>
              ))}
              {filteredStations.length === 0 && (
                <Text style={styles.noResultsText}>No stations found for that search.</Text>
              )}
            </View>
          )}

          {selectedStation ? (
            <View style={styles.summaryCard}>
              <Text style={styles.summaryTitle}>Selected station details</Text>
              <Text style={styles.summaryText}>Address: {selectedStation.address}</Text>
              <Text style={styles.summaryText}>Connector: {selectedStation.connectorType}</Text>
              <Text style={styles.summaryText}>Available slots: {selectedStation.availableSlots}</Text>
              <Text style={styles.summaryText}>Price: KES {selectedStation.pricePerKwh} / kWh</Text>
            </View>
          ) : null}

          <Text style={styles.label}>Choose your slot time (24-hour)</Text>
          <TextInput
            style={styles.searchInput}
            placeholder="Type a time, e.g. 14:30"
            value={manualTime}
            onChangeText={(value) => {
              setManualTime(value);
              if (value) {
                const [hours, minutes] = value.split(':').map((part) => Number(part));
                if (!Number.isNaN(hours) && !Number.isNaN(minutes)) {
                  const selectedDate = new Date();
                  selectedDate.setHours(hours, minutes, 0, 0);
                  setSlotTime(selectedDate.toISOString());
                }
              } else {
                setSlotTime('');
              }
            }}
          />
          <Text style={styles.helperText}>Enter any time in 24-hour format, such as 08:00 or 18:30.</Text>

          <Pressable style={styles.button} onPress={handleBooking} disabled={loading || !slotTime}>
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
  button: { backgroundColor: '#0f172a', padding: 14, borderRadius: 10, alignItems: 'center' },
  buttonText: { color: '#fff', fontWeight: '700' },
  backButton: { marginBottom: 16 },
  backText: { color: '#2563eb', fontWeight: '700' }
});
