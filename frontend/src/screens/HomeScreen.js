import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Alert } from 'react-native';
import Constants from 'expo-constants';
import { getItem, setItem, deleteItem } from '../storage';
import { fetchStations } from '../api';
import { selectStations } from '../cacheLogic';
import HomeMap from '../components/HomeMap';

export default function HomeScreen({ navigation, token, onLogout }) {
  const [stations, setStations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState('Connecting to charging network...');

  useEffect(() => {
    const loadStations = async () => {
      try {
        const cached = await getItem('ev_stations');
        const cachedStations = cached ? JSON.parse(cached) : [];
        const data = await fetchStations(token);
        const mergedStations = selectStations(data || [], cachedStations);
        setStations(mergedStations);
        await setItem('ev_stations', JSON.stringify(mergedStations));
        setStatus(`Connected • ${mergedStations.length} stations available`);
      } catch (error) {
        const cached = await getItem('ev_stations');
        const cachedStations = cached ? JSON.parse(cached) : [];
        setStations(cachedStations);
        setStatus('Offline mode • showing cached stations');
        Alert.alert('Offline mode', 'Showing cached stations because the backend is unavailable.');
      } finally {
        setLoading(false);
      }
    };

    loadStations();
  }, [token]);

  const handleLogout = async () => {
    await deleteItem('ev_token');
    onLogout();
    navigation.replace('Login');
  };

  const mapApiKey = Constants.expoConfig?.extra?.googleMapsApiKey || '';

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>EV Station Map</Text>
          <Text style={styles.subtitle}>Fast charging for your next route</Text>
        </View>
        <Pressable onPress={handleLogout}><Text style={styles.link}>Logout</Text></Pressable>
      </View>
      <View style={styles.statusCard}>
        <Text style={styles.statusText}>{status}</Text>
        <Text style={styles.statusHint}>{mapApiKey ? 'Google Maps API key configured' : 'Add a Google Maps API key to enable full map rendering'}</Text>
      </View>
      <HomeMap style={styles.map} stations={stations} />
      <View style={styles.menu}>
        <Pressable style={styles.card} onPress={() => navigation.navigate('Booking')}><Text style={styles.cardText}>Book Slot</Text></Pressable>
        <Pressable style={styles.card} onPress={() => navigation.navigate('Payments')}><Text style={styles.cardText}>Payments</Text></Pressable>
        <Pressable style={styles.card} onPress={() => navigation.navigate('Routes')}><Text style={styles.cardText}>Routes</Text></Pressable>
      </View>
      {loading ? <Text style={styles.loading}>Loading nearby stations</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc' },
  header: { flexDirection: 'row', justifyContent: 'space-between', padding: 16, backgroundColor: '#0f172a' },
  title: { color: '#fff', fontSize: 20, fontWeight: '700' },
  subtitle: { color: '#cbd5e1', fontSize: 13, marginTop: 4 },
  link: { color: '#38bdf8', fontWeight: '600' },
  statusCard: { margin: 12, backgroundColor: '#fff', borderRadius: 12, padding: 12, borderWidth: 1, borderColor: '#e2e8f0' },
  statusText: { fontWeight: '700', color: '#0f172a' },
  statusHint: { color: '#64748b', fontSize: 12, marginTop: 4 },
  map: { flex: 1 },
  mapPlaceholder: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#e2e8f0', borderRadius: 12, margin: 12 },
  mapPlaceholderText: { color: '#334155', fontSize: 16, textAlign: 'center', paddingHorizontal: 12 },
  menu: { flexDirection: 'row', justifyContent: 'space-between', padding: 12, backgroundColor: '#fff' },
  card: { flex: 1, backgroundColor: '#22c55e', marginHorizontal: 4, padding: 12, borderRadius: 10, alignItems: 'center' },
  cardText: { color: '#fff', fontWeight: '600' },
  loading: { padding: 12, textAlign: 'center', color: '#64748b' }
});
