import React, { useState } from 'react';
import { ScrollView, View, Text, TextInput, Pressable, StyleSheet, Alert } from 'react-native';
import { login } from '../api';
import { setItem } from '../storage';

export default function LoginScreen({ navigation, route }) {
  const [email, setEmail] = useState('demo@ev.app');
  const [password, setPassword] = useState('password123');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const handleLogin = async () => {
    setErrorMessage('');
    setLoading(true);
    try {
      const result = await login(email, password);
      if (result.token) {
        await setItem('ev_token', result.token);
        route.params?.onLogin?.(result.token);
        navigation.replace('Home');
      } else {
        const message = result.message || 'Please try again.';
        setErrorMessage(message);
        Alert.alert('Login failed', message);
      }
    } catch (error) {
      const message = error?.message || 'Unable to reach the backend service.';
      setErrorMessage(message);
      Alert.alert('Network error', message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>EV Charging Locator App</Text>
      <Text style={styles.subtitle}>Find, book, and pay for EV charging in Kenya.</Text>
      <TextInput style={styles.input} value={email} onChangeText={setEmail} placeholder="Email" autoCapitalize="none" />
      <TextInput style={styles.input} value={password} onChangeText={setPassword} placeholder="Password" secureTextEntry />
      {errorMessage ? <Text style={styles.errorText}>{errorMessage}</Text> : null}
      <Pressable style={styles.button} onPress={handleLogin} disabled={loading}>
        <Text style={styles.buttonText}>{loading ? 'Signing in...' : 'Login'}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', padding: 24, backgroundColor: '#0f172a' },
  title: { fontSize: 28, color: '#fff', fontWeight: '700', marginBottom: 8 },
  subtitle: { fontSize: 16, color: '#cbd5e1', marginBottom: 24 },
  input: { backgroundColor: '#fff', padding: 14, borderRadius: 10, marginBottom: 12 },
  button: { backgroundColor: '#22c55e', padding: 14, borderRadius: 10, alignItems: 'center' },
  buttonText: { color: '#fff', fontWeight: '700' },
  errorText: { color: '#fca5a5', marginBottom: 12, textAlign: 'center' }
});
