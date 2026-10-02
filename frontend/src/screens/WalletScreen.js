import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, View, Text, TextInput, Pressable, StyleSheet, ActivityIndicator, Platform } from 'react-native';
import { fetchWallet, topUpWallet, withdrawWallet, fetchPaymentStatus } from '../api';

// Human-readable label and sign for each wallet transaction type.
const TRANSACTION_LABELS = {
  refund: 'Booking refund',
  wallet_payment: 'Booking payment',
  topup: 'M-Pesa top-up',
  withdrawal: 'M-Pesa withdrawal'
};

export default function WalletScreen({ navigation, token, route }) {
  const [wallet, setWallet] = useState({ balance: 0, transactions: [] });
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // Top-up form state.
  const [amount, setAmount] = useState('500');
  const [phoneNumber, setPhoneNumber] = useState('0712345678');
  const [phase, setPhase] = useState('idle'); // idle | waiting | done
  const [topUpReceipt, setTopUpReceipt] = useState(null);
  const pollTimer = useRef(null);

  // Withdrawal form state.
  const [withdrawAmount, setWithdrawAmount] = useState('500');
  const [withdrawPhone, setWithdrawPhone] = useState('0712345678');
  const [withdrawSending, setWithdrawSending] = useState(false);
  const [withdrawError, setWithdrawError] = useState('');
  const [withdrawReceipt, setWithdrawReceipt] = useState(null);

  const loadWallet = useCallback(async () => {
    try {
      const data = await fetchWallet(token);
      setWallet({ balance: data?.balance || 0, transactions: data?.transactions || [] });
    } catch {
      setError('Unable to load your wallet. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { loadWallet(); }, [loadWallet]);

  // Stop polling if the screen unmounts mid-confirmation.
  useEffect(() => () => { if (pollTimer.current) clearTimeout(pollTimer.current); }, []);

  // Poll the top-up status until the simulated M-Pesa callback settles it.
  const pollTopUp = (checkoutRequestId, attempts = 0) => {
    pollTimer.current = setTimeout(async () => {
      try {
        const status = await fetchPaymentStatus(token, checkoutRequestId);
        if (status.status === 'succeeded') {
          setTopUpReceipt(status);
          setPhase('done');
          await loadWallet();
          return;
        }
        if (status.status === 'failed') {
          setError(status.resultDesc || 'The M-Pesa top-up was not completed.');
          setPhase('idle');
          return;
        }
        if (attempts >= 30) {
          setError('The top-up request timed out. Please try again.');
          setPhase('idle');
          return;
        }
        pollTopUp(checkoutRequestId, attempts + 1);
      } catch {
        setError('Could not confirm the top-up. Please try again.');
        setPhase('idle');
      }
    }, 1500);
  };

  const handleTopUp = async () => {
    setError('');
    setMessage('');
    if (!Number.isFinite(Number(amount)) || Number(amount) <= 0) return setError('Enter a valid top-up amount in KES.');
    if (!/^\+?\d{9,15}$/.test(phoneNumber.replace(/[\s-]/g, ''))) return setError('Enter a valid M-Pesa phone number.');
    setPhase('waiting');
    try {
      const result = await topUpWallet(token, { amount: Number(amount), phoneNumber });
      if (!result.id) { setError(result.message || 'Top-up was rejected.'); setPhase('idle'); return; }
      if (result.status === 'succeeded') { setTopUpReceipt(result); setPhase('done'); await loadWallet(); return; }
      pollTopUp(result.checkoutRequestId);
    } catch {
      setError('The top-up could not be processed.');
      setPhase('idle');
    }
  };

  const handleWithdraw = async () => {
    setWithdrawError('');
    setWithdrawReceipt(null);
    if (!Number.isFinite(Number(withdrawAmount)) || Number(withdrawAmount) <= 0)
      return setWithdrawError('Enter a valid withdrawal amount in KES.');
    if (!/^\+?\d{9,15}$/.test(withdrawPhone.replace(/[\s-]/g, '')))
      return setWithdrawError('Enter a valid M-Pesa phone number.');
    if (Number(withdrawAmount) > Number(wallet.balance || 0))
      return setWithdrawError('Your wallet balance is not enough for this withdrawal.');
    setWithdrawSending(true);
    try {
      const result = await withdrawWallet(token, {
        amount: Number(withdrawAmount),
        phoneNumber: withdrawPhone
      });
      if (result.status !== 'succeeded') {
        setWithdrawError(result.message || 'The withdrawal was not completed.');
        return;
      }
      setWithdrawReceipt(result);
      await loadWallet();
    } catch {
      setWithdrawError('The withdrawal could not be processed.');
    } finally {
      setWithdrawSending(false);
    }
  };

  const formatDate = (value) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : date.toLocaleString();
  };

  return (
    <ScrollView style={[styles.screen, Platform.OS === 'web' && styles.webScroll]} contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={true} alwaysBounceVertical>
      <Pressable style={styles.backButton} onPress={() => navigation.goBack()}>
        <Text style={styles.backText}>Back to main menu</Text>
      </Pressable>
      <Text style={styles.title}>{route?.params?.section === 'refunds' ? 'Refunds & Wallet' : 'My Wallet'}</Text>
      <Text style={styles.subtitle}>View your funds, booking refunds, and M-Pesa activity.</Text>

      {loading ? <Text style={styles.mutedText}>Loading wallet...</Text> : null}

      {/* Balance card */}
      <View style={styles.balanceCard}>
        <Text style={styles.balanceLabel}>Available balance</Text>
        <Text style={styles.balanceAmount}>KES {Number(wallet.balance || 0).toFixed(2)}</Text>
        <Pressable style={styles.refreshButton} onPress={loadWallet}>
          <Text style={styles.refreshText}>Refresh</Text>
        </Pressable>
      </View>

      {route?.params?.section === 'refunds' ? (
        <View style={styles.refundInfo}>
          <Text style={styles.refundInfoTitle}>How booking refunds work</Text>
          <Text style={styles.refundInfoText}>Choose “Change booking and refund to wallet” on an upcoming paid reservation. Its payment is returned here as wallet credit, ready for another booking or withdrawal to M-Pesa.</Text>
        </View>
      ) : null}

      {/* Top-up section */}
      <Text style={styles.sectionTitle}>Top up with M-Pesa</Text>
      {phase === 'waiting' ? (
        <View style={styles.waitingCard}>
          <ActivityIndicator size="small" color="#16814e" />
          <Text style={styles.waitingText}>Check your phone and enter your M-Pesa PIN to confirm KES {amount}.</Text>
        </View>
      ) : (
        <>
          <Text style={styles.label}>Amount (KES)</Text>
          <TextInput style={styles.input} value={amount} onChangeText={setAmount} keyboardType="numeric" placeholder="e.g. 500" />
          <Text style={styles.label}>M-Pesa phone number</Text>
          <TextInput style={styles.input} value={phoneNumber} onChangeText={setPhoneNumber} keyboardType="phone-pad" placeholder="07XXXXXXXX" />
          {error ? <Text style={styles.errorText}>{error}</Text> : null}
          {message ? <Text style={styles.successText}>{message}</Text> : null}
          <Pressable style={styles.button} onPress={handleTopUp}>
            <Text style={styles.buttonText}>Top up KES {amount || '0'}</Text>
          </Pressable>
          {phase === 'done' && topUpReceipt ? (
            <Text style={styles.successText}>
              Top-up complete. M-Pesa receipt: {topUpReceipt.mpesaReceiptNumber || topUpReceipt.id}
            </Text>
          ) : null}
        </>
      )}

      {/* Withdrawal section */}
      <Text style={styles.sectionTitle}>Withdraw to M-Pesa</Text>
      <Text style={styles.label}>Amount (KES)</Text>
      <TextInput style={styles.input} value={withdrawAmount} onChangeText={setWithdrawAmount} keyboardType="numeric" placeholder="e.g. 500" />
      <Text style={styles.label}>M-Pesa phone number</Text>
      <TextInput style={styles.input} value={withdrawPhone} onChangeText={setWithdrawPhone} keyboardType="phone-pad" placeholder="07XXXXXXXX" />
      {withdrawError ? <Text style={styles.errorText}>{withdrawError}</Text> : null}
      {withdrawReceipt ? (
        <Text style={styles.successText}>
          Withdrawal sent. M-Pesa receipt: {withdrawReceipt.mpesaReceiptNumber || withdrawReceipt.id}
        </Text>
      ) : null}
      <Pressable style={styles.secondaryButton} onPress={handleWithdraw} disabled={withdrawSending}>
        <Text style={styles.secondaryButtonText}>
          {withdrawSending ? 'Sending…' : `Withdraw KES ${withdrawAmount || '0'}`}
        </Text>
      </Pressable>

      {/* Transaction history */}
      <Text style={styles.sectionTitle}>Transaction history</Text>
      <View style={styles.list}>
        {!loading && wallet.transactions.length === 0 ? <Text style={styles.mutedText}>No wallet activity yet.</Text> : null}
        {wallet.transactions.map((entry) => {
          const isCredit = Number(entry.amount) >= 0;
          return (
            <View key={entry.id} style={styles.transactionCard}>
              <View style={styles.transactionCopy}>
                <Text style={styles.transactionType}>{TRANSACTION_LABELS[entry.type] || entry.type}</Text>
                <Text style={styles.transactionDate}>{formatDate(entry.createdAt)}</Text>
              </View>
              <Text style={[styles.transactionAmount, isCredit ? styles.credit : styles.debit]}>
                {isCredit ? '+' : '-'}KES {Math.abs(Number(entry.amount) || 0).toFixed(2)}
              </Text>
            </View>
          );
        })}
      </View>

      <Text style={styles.hint}>No real money is held or transferred in this simulation.</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f5f7f4' },
  // On the web the ScrollView must own a fixed viewport height and scroll
  // itself, otherwise long content (wallet history) is clipped with no scrollbar.
  webScroll: { flex: 0, height: '100vh', maxHeight: '100vh', overflowY: 'scroll', scrollbarWidth: 'auto' },
  container: { padding: 24, paddingBottom: 48 },
  backButton: { alignSelf: 'flex-start', marginBottom: 18 },
  backText: { color: '#16814e', fontWeight: '700' },
  title: { color: '#19362c', fontSize: 28, fontWeight: '800', marginBottom: 6 },
  subtitle: { color: '#475569', marginBottom: 20 },
  mutedText: { color: '#64748b' },
  balanceCard: { backgroundColor: '#0e2a22', borderRadius: 14, padding: 20, marginBottom: 22 },
  balanceLabel: { color: '#8ee3b1', fontWeight: '800', fontSize: 12, letterSpacing: 1.2 },
  balanceAmount: { color: '#fff', fontSize: 34, fontWeight: '800', marginTop: 8 },
  refreshButton: { alignSelf: 'flex-start', marginTop: 12, borderWidth: 1, borderColor: '#35d235', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 7 },
  refreshText: { color: '#8ee3b1', fontWeight: '700', fontSize: 12 },
  refundInfo: { backgroundColor: '#eef8f1', borderWidth: 1, borderColor: '#c8e6d4', borderRadius: 12, padding: 14, marginBottom: 20 },
  refundInfoTitle: { color: '#19362c', fontWeight: '800', marginBottom: 5 },
  refundInfoText: { color: '#496157', fontSize: 12, lineHeight: 18 },
  sectionTitle: { color: '#19362c', fontSize: 18, fontWeight: '800', marginBottom: 12, marginTop: 6 },
  label: { color: '#395348', fontWeight: '700', marginBottom: 6, marginTop: 6 },
  input: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#d8e2dc', padding: 13, borderRadius: 10, marginBottom: 8, color: '#19362c' },
  button: { backgroundColor: '#16814e', borderRadius: 11, padding: 15, alignItems: 'center', marginTop: 12 },
  buttonText: { color: '#fff', fontWeight: '800' },
  secondaryButton: { borderWidth: 2, borderColor: '#16814e', borderRadius: 11, padding: 14, alignItems: 'center', marginTop: 12 },
  secondaryButtonText: { color: '#16814e', fontWeight: '800' },
  waitingCard: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#eef8f1', borderWidth: 1, borderColor: '#c8e6d4', borderRadius: 12, padding: 16, marginBottom: 12 },
  waitingText: { color: '#19362c', flex: 1 },
  errorText: { color: '#b43830', marginTop: 8 },
  successText: { color: '#166534', marginTop: 10 },
  list: { marginBottom: 20 },
  transactionCard: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#fff', borderWidth: 1, borderColor: '#e1e8e3', borderRadius: 10, padding: 14, marginBottom: 8 },
  transactionCopy: { flex: 1, marginRight: 12 },
  transactionType: { color: '#19362c', fontWeight: '700' },
  transactionDate: { color: '#697a72', fontSize: 12, marginTop: 4 },
  transactionAmount: { fontWeight: '800' },
  credit: { color: '#16814e' },
  debit: { color: '#b43830' },
  hint: { color: '#607168', fontSize: 12, lineHeight: 18, marginTop: 8 }
});
