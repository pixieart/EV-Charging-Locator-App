import React, { useEffect, useState } from 'react';
import { ScrollView, View, Text, TextInput, Pressable, StyleSheet, Platform } from 'react-native';
import { addVehicle, fetchProfile } from '../api';

const vehicleTypes = ['Saloon Car', 'SUV', 'Bus', 'Motorcycle', 'Van', 'Truck'];

export default function VehiclesScreen({ navigation, token }) {
  const [vehicles, setVehicles] = useState([]);
  const [vehicleType, setVehicleType] = useState('Saloon Car');
  const [registration, setRegistration] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [fieldError, setFieldError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    const loadVehicles = async () => {
      try {
        const profile = await fetchProfile(token);
        setVehicles(profile.vehicles || []);
      } catch {
        setMessage('Unable to load your vehicles. Check your connection and try again.');
      } finally {
        setLoading(false);
      }
    };

    loadVehicles();
  }, [token]);

  const handleAddVehicle = async () => {
    const normalizedRegistration = registration.trim().toUpperCase();
    setFieldError('');
    setMessage('');
    if (!normalizedRegistration) {
      setFieldError('Enter the new vehicle registration number.');
      return;
    }

    setSaving(true);
    try {
      const result = await addVehicle(token, { type: vehicleType, registration: normalizedRegistration });
      if (result.vehicle) {
        setVehicles((currentVehicles) => [...currentVehicles, result.vehicle]);
        setRegistration('');
        setMessage(`${result.vehicle.type} ${result.vehicle.registration} was added to your account.`);
      } else {
        setFieldError(result.message || 'Unable to add this vehicle.');
      }
    } catch {
      setFieldError('Unable to add this vehicle. Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView
      style={[styles.screen, Platform.OS === 'web' && styles.webScroll]}
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator
    >
      <Pressable style={styles.backButton} onPress={() => navigation.goBack()}>
        <Text style={styles.backText}>Back to main menu</Text>
      </Pressable>
      <Text style={styles.title}>My Vehicles</Text>
      <Text style={styles.subtitle}>Manage the vehicles available for charging reservations.</Text>

      <View style={styles.list}>
        {loading ? <Text style={styles.mutedText}>Loading vehicles...</Text> : null}
        {!loading && vehicles.length === 0 ? <Text style={styles.mutedText}>No vehicles registered yet.</Text> : null}
        {vehicles.map((vehicle) => (
          <View key={vehicle.registration} style={styles.vehicleCard}>
            <Text style={styles.vehicleType}>{vehicle.type}</Text>
            <Text style={styles.vehicleRegistration}>{vehicle.registration}</Text>
          </View>
        ))}
      </View>

      <Text style={styles.sectionTitle}>Add a vehicle</Text>
      <View style={styles.typeList}>
        {vehicleTypes.map((type) => (
          <Pressable key={type} style={[styles.typeButton, vehicleType === type && styles.typeButtonSelected]} onPress={() => setVehicleType(type)}>
            <Text style={[styles.typeText, vehicleType === type && styles.typeTextSelected]}>{type}</Text>
          </Pressable>
        ))}
      </View>
      <TextInput
        style={[styles.input, fieldError && styles.inputError]}
        value={registration}
        onChangeText={(value) => { setRegistration(value.toUpperCase()); setFieldError(''); setMessage(''); }}
        placeholder="Vehicle registration, e.g. KAA 123A"
        autoCapitalize="characters"
        autoCorrect={false}
        textContentType="none"
      />
      {fieldError ? <Text style={styles.errorText}>{fieldError}</Text> : null}
      {message ? <Text style={styles.successText}>{message}</Text> : null}
      <Pressable style={styles.button} onPress={handleAddVehicle} disabled={saving || loading}>
        <Text style={styles.buttonText}>{saving ? 'Adding vehicle...' : 'Add Vehicle'}</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f8fafc' },
  // React Native Web needs an explicit viewport height and overflow rule for its
  // scrollbar to remain available when the vehicle list extends below the screen.
  webScroll: { height: '100vh', maxHeight: '100vh', overflowY: 'scroll', scrollbarWidth: 'auto' },
  container: { flexGrow: 1, padding: 24, paddingBottom: 56 },
  backButton: { alignSelf: 'flex-start', marginBottom: 18 },
  backText: { color: '#2563eb', fontWeight: '700' },
  title: { color: '#0f172a', fontSize: 26, fontWeight: '700', marginBottom: 6 },
  subtitle: { color: '#475569', marginBottom: 20 },
  list: { marginBottom: 24 },
  vehicleCard: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 8, padding: 12, marginBottom: 8 },
  vehicleType: { color: '#0f172a', fontWeight: '700' },
  vehicleRegistration: { color: '#475569', marginTop: 4 },
  mutedText: { color: '#64748b' },
  sectionTitle: { color: '#0f172a', fontSize: 18, fontWeight: '700', marginBottom: 12 },
  typeList: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  typeButton: { borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8 },
  typeButtonSelected: { backgroundColor: '#0f172a', borderColor: '#0f172a' },
  typeText: { color: '#334155', fontSize: 13, fontWeight: '600' },
  typeTextSelected: { color: '#fff' },
  input: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#cbd5e1', padding: 12, borderRadius: 8, color: '#0f172a' },
  inputError: { borderWidth: 2, borderColor: '#ef4444' },
  errorText: { color: '#b91c1c', marginTop: 8 },
  successText: { color: '#166534', marginTop: 8 },
  button: { backgroundColor: '#16a34a', padding: 14, borderRadius: 8, alignItems: 'center', marginTop: 16 },
  buttonText: { color: '#fff', fontWeight: '700' }
});
