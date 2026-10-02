import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, Pressable, StyleSheet, ScrollView, ActivityIndicator } from 'react-native';
import { initiatePayment, fetchPaymentStatus, fetchWallet } from '../api';

export default function PaymentsScreen({ navigation, route, token }) {
  const booking = route?.params?.booking;
  const station = route?.params?.station;
  const [amount, setAmount] = useState(String(route?.params?.suggestedAmount || 500));
  const [phoneNumber, setPhoneNumber] = useState('0712345678');
  const [paymentMethod, setPaymentMethod] = useState('M-Pesa');
  const [wallet, setWallet] = useState({ balance: 0 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  // 'form' -> collecting details, 'waiting' -> STK prompt on the handset,
  // 'success' | 'failed' -> final receipt view.
  const [phase, setPhase] = useState('form');
  const [receipt, setReceipt] = useState(null);
  const pollTimer = useRef(null);

  useEffect(() => { fetchWallet(token).then((data) => setWallet(data?.balance !== undefined ? data : { balance: 0 })).catch(() => {}); }, [token]);

  // Stop polling if the screen unmounts mid-confirmation.
  useEffect(() => () => { if (pollTimer.current) clearTimeout(pollTimer.current); }, []);

  // Poll the payment status until the simulated callback settles it.
  const pollStatus = (checkoutRequestId, attempts = 0) => {
    pollTimer.current = setTimeout(async () => {
      try {
        const status = await fetchPaymentStatus(token, checkoutRequestId);
        if (status.status === 'succeeded') return setReceipt(status), setPhase('success');
        if (status.status === 'failed') return setReceipt(status), setPhase('failed');
        if (attempts >= 30) return setError('The payment request timed out. Please try again.'), setPhase('form');
        pollStatus(checkoutRequestId, attempts + 1);
      } catch {
        setError('Could not confirm the payment. Please try again.');
        setPhase('form');
      }
    }, 1500);
  };

  const pay = async () => {
    setError('');
    if (!Number.isFinite(Number(amount)) || Number(amount) <= 0) return setError('Enter a valid amount in KES.');
    if (paymentMethod === 'M-Pesa' && !/^\+?\d{9,15}$/.test(phoneNumber.replace(/[\s-]/g, ''))) return setError('Enter a valid M-Pesa phone number.');
    setLoading(true);
    try {
      const result = await initiatePayment(token, { amount: Number(amount), method: paymentMethod, phoneNumber, bookingId: booking?.id });
      if (!result.id) return setError(result.message || 'Payment was rejected.');
      // Wallet settles instantly; mobile money waits for the handset callback.
      if (result.status === 'succeeded') { setReceipt(result); setPhase('success'); return; }
      if (result.status === 'failed') { setReceipt(result); setPhase('failed'); return; }
      setPhase('waiting');
      pollStatus(result.checkoutRequestId);
    } catch { setError('Payment could not be processed.'); } finally { setLoading(false); }
  };

  const goHome = () => navigation.navigate('Home', { bookedStation: station || { id: booking?.stationId, name: booking?.stationName }, bookingId: booking?.id });

  // Waiting for the customer to authorise on their phone (STK push pending).
  if (phase === 'waiting') return (
    <ScrollView contentContainerStyle={styles.success}>
      <ActivityIndicator size="large" color="#16814e" />
      <Text style={styles.successTitle}>Check your phone</Text>
      <Text style={styles.successText}>An M-Pesa request for KES {amount} was sent to {phoneNumber}. Enter your M-Pesa PIN to complete the payment.</Text>
      <View style={styles.card}>
        <Text>Status: pending</Text>
        <Text>CheckoutRequestID: {receipt?.checkoutRequestId || '—'}</Text>
      </View>
      <Text style={styles.hint}>Waiting for Safaricom to confirm… no money is transferred in this simulation.</Text>
    </ScrollView>
  );

  if (phase === 'success') return (
    <ScrollView contentContainerStyle={styles.success}>
      <Text style={styles.successTitle}>Payment successful</Text>
      <Text style={styles.successText}>{paymentMethod === 'Wallet' ? 'Wallet funds were used.' : 'Your simulated M-Pesa payment was completed.'}</Text>
      <View style={styles.card}>
        <Text style={styles.amount}>KES {amount}</Text>
        {receipt?.mpesaReceiptNumber ? <Text>M-Pesa receipt: {receipt.mpesaReceiptNumber}</Text> : null}
        <Text>Reference: {receipt?.id}</Text>
        <Text>Wallet balance: KES {Number(receipt?.walletBalance || 0).toFixed(2)}</Text>
      </View>
      <Pressable style={styles.button} onPress={goHome}><Text style={styles.buttonText}>Back to home</Text></Pressable>
    </ScrollView>
  );

  if (phase === 'failed') return (
    <ScrollView contentContainerStyle={styles.success}>
      <Text style={styles.failureTitle}>Payment failed</Text>
      <Text style={styles.successText}>{receipt?.resultDesc || 'The M-Pesa request was not completed.'}</Text>
      <View style={styles.card}>
        <Text style={styles.amount}>KES {amount}</Text>
        <Text>Result code: {receipt?.resultCode ?? '—'}</Text>
        <Text>Reference: {receipt?.id}</Text>
      </View>
      <Pressable style={styles.button} onPress={() => { setPhase('form'); setReceipt(null); }}><Text style={styles.buttonText}>Try again</Text></Pressable>
      <Pressable style={styles.secondaryButton} onPress={goHome}><Text style={styles.secondaryButtonText}>Back to home</Text></Pressable>
    </ScrollView>
  );

  return <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled"><Pressable onPress={() => navigation.goBack()}><Text style={styles.back}>Back</Text></Pressable><Text style={styles.title}>Pay for your reservation</Text>{booking ? <View style={styles.card}><Text style={styles.station}>{booking.stationName}</Text><Text>{new Date(booking.slotTime).toLocaleString()}</Text></View> : null}<Text style={styles.label}>Payment method</Text><Pressable style={[styles.method, paymentMethod === 'M-Pesa' && styles.selected]} onPress={() => setPaymentMethod('M-Pesa')}><Text style={styles.methodTitle}>M-Pesa</Text><Text>Simulated mobile-money payment</Text></Pressable><Pressable style={[styles.method, paymentMethod === 'Wallet' && styles.selected]} onPress={() => setPaymentMethod('Wallet')}><Text style={styles.methodTitle}>EV Wallet</Text><Text>Available balance: KES {Number(wallet.balance || 0).toFixed(2)}</Text></Pressable><Text style={styles.label}>Amount (KES)</Text><TextInput style={styles.input} value={amount} onChangeText={setAmount} keyboardType="numeric" editable={!booking} />{paymentMethod === 'M-Pesa' ? <><Text style={styles.label}>M-Pesa phone number</Text><TextInput style={styles.input} value={phoneNumber} onChangeText={setPhoneNumber} keyboardType="phone-pad" /></> : <Text style={styles.hint}>Wallet funds are from refunded simulated payments. No real money is stored.</Text>}{error ? <Text style={styles.error}>{error}</Text> : null}<Pressable style={styles.button} onPress={pay} disabled={loading}><Text style={styles.buttonText}>{loading ? 'Sending request…' : `Pay KES ${amount || '0'}`}</Text></Pressable><Text style={styles.hint}>No money will be transferred.</Text></ScrollView>;
}

const styles = StyleSheet.create({ container:{flexGrow:1,backgroundColor:'#f5f7f4',padding:22},success:{flexGrow:1,justifyContent:'center',backgroundColor:'#f5f7f4',padding:28},back:{color:'#16814e',fontWeight:'800',marginBottom:22},title:{color:'#19362c',fontSize:28,fontWeight:'800',marginBottom:18},label:{color:'#395348',fontWeight:'700',marginBottom:7,marginTop:8},card:{backgroundColor:'#fff',borderWidth:1,borderColor:'#d8e2dc',borderRadius:12,padding:16,marginBottom:16},station:{fontSize:17,fontWeight:'800',color:'#19362c',marginBottom:5},method:{backgroundColor:'#fff',borderWidth:1,borderColor:'#d8e2dc',borderRadius:11,padding:13,marginBottom:10},selected:{borderColor:'#16814e',borderWidth:2},methodTitle:{fontWeight:'800',color:'#19362c',marginBottom:3},input:{backgroundColor:'#fff',borderWidth:1,borderColor:'#d8e2dc',padding:13,borderRadius:10,marginBottom:8,color:'#19362c'},button:{backgroundColor:'#16814e',borderRadius:11,padding:15,alignItems:'center',marginTop:12},buttonText:{color:'#fff',fontWeight:'800'},secondaryButton:{borderWidth:2,borderColor:'#16814e',borderRadius:11,padding:14,alignItems:'center',marginTop:10},secondaryButtonText:{color:'#16814e',fontWeight:'800'},hint:{color:'#607168',fontSize:12,lineHeight:18,marginTop:10},error:{color:'#b43830',marginTop:8},successTitle:{fontSize:27,fontWeight:'800',color:'#19362c',marginBottom:10,marginTop:14},failureTitle:{fontSize:27,fontWeight:'800',color:'#b43830',marginBottom:10},successText:{color:'#3c5248',marginBottom:16},amount:{fontSize:28,fontWeight:'800',color:'#19362c',marginBottom:8} });
