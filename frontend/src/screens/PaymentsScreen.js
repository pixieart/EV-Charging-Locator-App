import React, { useState } from 'react';
import { ScrollView, View, Text, TextInput, Pressable, StyleSheet, Alert } from 'react-native';
import { createPayment } from '../api';

export default function PaymentsScreen({ navigation, token }) {
  const [amount, setAmount] = useState('500');
  const [method, setMethod] = useState('M-Pesa');
  const [phoneNumber, setPhoneNumber] = useState('0712345678');
  const [loading, setLoading] = useState(false);

  const handlePay = async () => {
    setLoading(true);
    try {
      const result = await createPayment(token, { amount: Number(amount), method, phoneNumber });
      if (result.id) {
        Alert.alert('Payment successful', `${method} payment completed.`);
      }
    } catch (error) {
      Alert.alert('Payment failed', 'Unable to process payment.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <Pressable style={styles.backButton} onPress={() => navigation.goBack()}>
        <Text style={styles.backText}>← Back</Text>
      </Pressable>
      <Text style={styles.title}>Mobile Money Payments</Text>
      <Text style={styles.label}>Amount (KES)</Text>
      <TextInput style={styles.input} value={amount} onChangeText={setAmount} keyboardType="numeric" />
      <Text style={styles.label}>Method</Text>
      <TextInput style={styles.input} value={method} onChangeText={setMethod} />
      <Text style={styles.label}>Phone Number</Text>
      <TextInput style={styles.input} value={phoneNumber} onChangeText={setPhoneNumber} keyboardType="phone-pad" />
      <Pressable style={styles.button} onPress={handlePay} disabled={loading}>
        <Text style={styles.buttonText}>{loading ? 'Processing...' : 'Pay Now'}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24, backgroundColor: '#fff' },
  title: { fontSize: 24, fontWeight: '700', marginBottom: 16 },
  label: { fontSize: 14, color: '#64748b', marginBottom: 6 },
  input: { backgroundColor: '#f8fafc', padding: 12, borderRadius: 8, marginBottom: 12 },
  button: { backgroundColor: '#2563eb', padding: 14, borderRadius: 10, alignItems: 'center', marginTop: 8 },
  buttonText: { color: '#fff', fontWeight: '700' },
  backButton: { marginBottom: 16 },
  backText: { color: '#2563eb', fontWeight: '700' }
});
