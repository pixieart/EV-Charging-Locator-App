import React, { useState } from 'react';
import { ScrollView, View, Text, TextInput, Pressable, StyleSheet } from 'react-native';
import { register } from '../api';
import { saveSession } from '../session';
import PasswordVisibilityToggle from '../components/PasswordVisibilityToggle';

const vehicleTypes = ['Saloon Car', 'SUV', 'Bus', 'Motorcycle', 'Van', 'Truck'];

export default function RegisterScreen({ navigation, onRegister }) {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [vehicles, setVehicles] = useState([{ type: 'Saloon Car', registration: '' }]);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  const updateVehicle = (index, changes) => {
    setVehicles((currentVehicles) => currentVehicles.map((vehicle, vehicleIndex) => (
      vehicleIndex === index ? { ...vehicle, ...changes } : vehicle
    )));
  };

  const removeVehicle = (index) => {
    setVehicles((currentVehicles) => currentVehicles.filter((_, vehicleIndex) => vehicleIndex !== index));
  };

  const handleRegistration = async () => {
    setErrorMessage('');
    const normalizedRegistrations = vehicles.map((vehicle) => vehicle.registration.trim().toUpperCase());
    const errors = {};
    if (!fullName.trim()) errors.fullName = 'Enter your full name.';
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) errors.email = 'Enter a valid email address.';
    if (!/^\+?\d{9,15}$/.test(phoneNumber.replace(/[\s-]/g, ''))) errors.phoneNumber = 'Enter a valid telephone number.';
    if (password.length < 8) errors.password = 'Use at least 8 characters for your password.';
    if (normalizedRegistrations.some((registration) => !registration)) errors.vehicles = 'Enter a registration number for every vehicle.';
    if (new Set(normalizedRegistrations).size !== normalizedRegistrations.length) errors.vehicles = 'Each vehicle registration must be different.';
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setLoading(true);
    try {
      const result = await register({ fullName, email, phoneNumber, password, vehicles });
      // A rejected registration throws from the API layer rather than returning
      // a message, so reaching here means the account was created.
      if (result?.token) {
        await saveSession({ accessToken: result.accessToken || result.token, refreshToken: result.refreshToken });
        onRegister(result.token);
        navigation.replace('Home');
        return;
      }
      setErrorMessage('The service did not return a session. Please try again.');
    } catch (error) {
      setErrorMessage(error?.message || 'Unable to create your account.');
      setErrorMessage('Unable to reach the backend service.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={true}>
      <Pressable style={styles.backButton} onPress={() => navigation.goBack()}>
        <Text style={styles.backText}>Back to login</Text>
      </Pressable>
      <Text style={styles.title}>Create your account</Text>
      <Text style={styles.subtitle}>Add your driver details and the vehicles you charge.</Text>
      <TextInput style={[styles.input, fieldErrors.fullName && styles.inputError]} value={fullName} onChangeText={(value) => { setFullName(value); setFieldErrors((current) => ({ ...current, fullName: '' })); }} placeholder="Full name" />
      {fieldErrors.fullName ? <Text style={styles.fieldErrorText}>{fieldErrors.fullName}</Text> : null}
      <TextInput style={[styles.input, fieldErrors.email && styles.inputError]} value={email} onChangeText={(value) => { setEmail(value); setFieldErrors((current) => ({ ...current, email: '' })); }} placeholder="Email address" autoCapitalize="none" keyboardType="email-address" />
      {fieldErrors.email ? <Text style={styles.fieldErrorText}>{fieldErrors.email}</Text> : null}
      <TextInput style={[styles.input, fieldErrors.phoneNumber && styles.inputError]} value={phoneNumber} onChangeText={(value) => { setPhoneNumber(value); setFieldErrors((current) => ({ ...current, phoneNumber: '' })); }} placeholder="Telephone number" keyboardType="phone-pad" />
      {fieldErrors.phoneNumber ? <Text style={styles.fieldErrorText}>{fieldErrors.phoneNumber}</Text> : null}
      <View style={[styles.passwordRow, fieldErrors.password && styles.inputError]}>
        <TextInput
          style={styles.passwordInput}
          value={password}
          onChangeText={(value) => { setPassword(value); setFieldErrors((current) => ({ ...current, password: '' })); }}
          placeholder="Password (at least 8 characters)"
          secureTextEntry={!showPassword}
        />
        <PasswordVisibilityToggle
          visible={showPassword}
          onToggle={() => setShowPassword((current) => !current)}
          style={styles.passwordToggle}
          textStyle={styles.passwordToggleText}
        />
      </View>
      {fieldErrors.password ? <Text style={styles.fieldErrorText}>{fieldErrors.password}</Text> : null}

      <Text style={styles.sectionTitle}>Your vehicles</Text>
      {vehicles.map((vehicle, index) => (
        <View key={`vehicle-${index}`} style={[styles.vehicleCard, fieldErrors.vehicles && styles.vehicleCardError]}>
          <Text style={styles.vehicleLabel}>Vehicle {index + 1}</Text>
          <View style={styles.vehicleTypes}>
            {vehicleTypes.map((type) => (
              <Pressable
                key={type}
                style={[styles.typeButton, vehicle.type === type && styles.typeButtonSelected]}
                onPress={() => updateVehicle(index, { type })}
              >
                <Text style={[styles.typeText, vehicle.type === type && styles.typeTextSelected]}>{type}</Text>
              </Pressable>
            ))}
          </View>
          <TextInput
            style={styles.input}
            value={vehicle.registration}
            onChangeText={(registration) => { updateVehicle(index, { registration: registration.toUpperCase() }); setFieldErrors((current) => ({ ...current, vehicles: '' })); }}
            placeholder="Vehicle registration, e.g. KAA 123A"
            autoCapitalize="characters"
            autoCorrect={false}
            textContentType="none"
          />
          {vehicles.length > 1 ? (
            <Pressable onPress={() => removeVehicle(index)}>
              <Text style={styles.removeText}>Remove vehicle</Text>
            </Pressable>
          ) : null}
        </View>
      ))}
      {fieldErrors.vehicles ? <Text style={styles.fieldErrorText}>{fieldErrors.vehicles}</Text> : null}
      <Pressable style={styles.secondaryButton} onPress={() => setVehicles((currentVehicles) => [...currentVehicles, { type: 'Saloon Car', registration: '' }])}>
        <Text style={styles.secondaryButtonText}>Add another vehicle</Text>
      </Pressable>
      {errorMessage ? <Text style={styles.errorText}>{errorMessage}</Text> : null}
      <Pressable style={styles.button} onPress={handleRegistration} disabled={loading}>
        <Text style={styles.buttonText}>{loading ? 'Creating account...' : 'Create account'}</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f8fafc' },
  container: { padding: 24, paddingBottom: 40 },
  backButton: { alignSelf: 'flex-start', marginBottom: 18 },
  backText: { color: '#2563eb', fontWeight: '700' },
  title: { color: '#0f172a', fontSize: 26, fontWeight: '700', marginBottom: 6 },
  subtitle: { color: '#475569', marginBottom: 24 },
  input: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#cbd5e1', padding: 12, borderRadius: 8, marginBottom: 12, color: '#0f172a' },
  inputError: { borderWidth: 2, borderColor: '#ef4444' },
  passwordRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 8, marginBottom: 12, paddingRight: 12 },
  passwordInput: { flex: 1, padding: 12, color: '#0f172a' },
  passwordToggle: { paddingHorizontal: 4, paddingVertical: 6 },
  passwordToggleText: { color: '#167343', fontWeight: '800', fontSize: 13 },
  sectionTitle: { color: '#0f172a', fontSize: 18, fontWeight: '700', marginTop: 8, marginBottom: 12 },
  vehicleCard: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 8, padding: 12, marginBottom: 12 },
  vehicleCardError: { borderColor: '#ef4444', borderWidth: 2 },
  vehicleLabel: { color: '#334155', fontWeight: '700', marginBottom: 8 },
  vehicleTypes: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  typeButton: { borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8 },
  typeButtonSelected: { backgroundColor: '#0f172a', borderColor: '#0f172a' },
  typeText: { color: '#334155', fontSize: 13, fontWeight: '600' },
  typeTextSelected: { color: '#fff' },
  removeText: { color: '#b91c1c', fontWeight: '600' },
  secondaryButton: { borderWidth: 1, borderColor: '#2563eb', borderRadius: 8, padding: 12, alignItems: 'center', marginBottom: 16 },
  secondaryButtonText: { color: '#2563eb', fontWeight: '700' },
  button: { backgroundColor: '#16a34a', borderRadius: 8, padding: 14, alignItems: 'center' },
  buttonText: { color: '#fff', fontWeight: '700' },
  errorText: { color: '#b91c1c', marginBottom: 12 },
  fieldErrorText: { color: '#b91c1c', marginTop: -8, marginBottom: 12 }
});
