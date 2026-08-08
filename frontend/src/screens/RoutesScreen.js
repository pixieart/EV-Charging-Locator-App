import React, { useState } from 'react';
import { ScrollView, View, Text, TextInput, Pressable, StyleSheet, Alert } from 'react-native';
import { getRouteSuggestions } from '../api';

export default function RoutesScreen({ navigation, token }) {
  const [batteryLevel, setBatteryLevel] = useState('72');
  const [destination, setDestination] = useState('Nakuru');
  const [suggestions, setSuggestions] = useState([]);
  const [loading, setLoading] = useState(false);

  const handleRoute = async () => {
    setLoading(true);
    try {
      const result = await getRouteSuggestions(token, {
        batteryLevel: Number(batteryLevel),
        currentLocation: { latitude: -1.2921, longitude: 36.8219 },
        destination
      });
      setSuggestions(result.suggestions || []);
    } catch (error) {
      Alert.alert('Route search failed', 'Unable to get route suggestions.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <Pressable style={styles.backButton} onPress={() => navigation.goBack()}>
        <Text style={styles.backText}>← Back</Text>
      </Pressable>
      <Text style={styles.title}>AI Route Suggestions</Text>
      <Text style={styles.label}>Battery Level (%)</Text>
      <TextInput style={styles.input} value={batteryLevel} onChangeText={setBatteryLevel} keyboardType="numeric" />
      <Text style={styles.label}>Destination</Text>
      <TextInput style={styles.input} value={destination} onChangeText={setDestination} />
      <Pressable style={styles.button} onPress={handleRoute} disabled={loading}>
        <Text style={styles.buttonText}>{loading ? 'Planning...' : 'Suggest Route'}</Text>
      </Pressable>
      {suggestions.map((item) => (
        <View key={item.stationId} style={styles.card}>
          <Text style={styles.cardTitle}>{item.stationName}</Text>
          <Text>ETA: {item.etaMinutes} min</Text>
          <Text>Estimated cost: KES {item.estimatedCost}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24, backgroundColor: '#fff' },
  title: { fontSize: 24, fontWeight: '700', marginBottom: 16 },
  label: { fontSize: 14, color: '#64748b', marginBottom: 6 },
  input: { backgroundColor: '#f8fafc', padding: 12, borderRadius: 8, marginBottom: 12 },
  button: { backgroundColor: '#f59e0b', padding: 14, borderRadius: 10, alignItems: 'center', marginBottom: 12 },
  buttonText: { color: '#fff', fontWeight: '700' },
  backButton: { marginBottom: 16 },
  backText: { color: '#2563eb', fontWeight: '700' },
  card: { borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 10, padding: 12, marginBottom: 8 }
});
