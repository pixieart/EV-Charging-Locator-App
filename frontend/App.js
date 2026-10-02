import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createStackNavigator } from '@react-navigation/stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ActivityIndicator, View, Text } from 'react-native';
import { getSessionToken, getRefreshToken, saveSession, clearSession } from './src/session';
import { setUnauthorizedHandler, setRefreshTokenProvider, setSessionRefreshedHandler, logout } from './src/api';
import LoginScreen from './src/screens/LoginScreen';
import RegisterScreen from './src/screens/RegisterScreen';
import VehiclesScreen from './src/screens/VehiclesScreen';
import WalletScreen from './src/screens/WalletScreen';
import HomeScreen from './src/screens/HomeScreen';
import BookingScreen from './src/screens/BookingScreen';
import PaymentsScreen from './src/screens/PaymentsScreen';

const Stack = createStackNavigator();

export default function App() {
  // Root navigation state: token decides whether the user starts at login or home.
  const [token, setToken] = useState(null);
  const [loading, setLoading] = useState(true);

  // Restore the saved session token so the app can resume a previous login.
  useEffect(() => {
    const loadToken = async () => {
      const storedToken = await getSessionToken();
      setToken(storedToken);
      setLoading(false);
    };

    loadToken();
  }, []);

  // Teach the API layer how to renew a session, so a 401 becomes an invisible
  // retry instead of an ejection.
  //
  // The refresh token is rotated server-side on every exchange, so the newly
  // issued pair must be written back; reusing the old refresh token would be read
  // as a replay and would revoke the entire session family.
  useEffect(() => {
    setRefreshTokenProvider(getRefreshToken);
    setSessionRefreshedHandler(async (session) => {
      await saveSession({ accessToken: session.accessToken, refreshToken: session.refreshToken });
      setToken(session.accessToken);
    });
  }, []);

  // A rejected token (401) that could not be renewed signs the user out once,
  // here, rather than each screen handling an expired session on its own.
  useEffect(() => {
    setUnauthorizedHandler(async () => {
      await clearSession();
      setToken(null);
    });
  }, []);

  const screenOptions = useMemo(() => ({ headerShown: false }), []);

  // Signing out must revoke the session on the server and clear both stored
  // tokens. Clearing state alone left the tokens on disk, so the next launch read
  // them back and signed the user straight in again.
  const handleLogout = useCallback(async () => {
    try {
      const refreshToken = await getRefreshToken();
      if (refreshToken) await logout(refreshToken);
    } catch {
      // If the server cannot be reached, still sign out locally: refusing to log
      // the user out because the network is down would be worse.
    }
    await clearSession();
    setToken(null);
  }, []);

  // Show a simple boot screen while the token is being loaded from storage.
  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator size="large" />
        <Text style={{ marginTop: 12 }}>Preparing EV charging experience</Text>
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      {/* Main navigation stack for login, station browsing, booking, payments, and post-payment directions. */}
      <NavigationContainer>
        <Stack.Navigator initialRouteName={token ? 'Home' : 'Login'} screenOptions={screenOptions}>
          {/* Login screen writes the token into storage and updates the root session state. */}
          <Stack.Screen name="Login">
            {(props) => <LoginScreen {...props} onLogin={setToken} />}
          </Stack.Screen>
          {/* Registration creates an account, saves the returned token, and opens the app. */}
          <Stack.Screen name="Register">
            {(props) => <RegisterScreen {...props} onRegister={setToken} />}
          </Stack.Screen>
          <Stack.Screen name="Vehicles">
            {(props) => <VehiclesScreen {...props} token={token} />}
          </Stack.Screen>
          {/* Wallet screen shows funds, transaction history, and M-Pesa top-up. */}
          <Stack.Screen name="Wallet">
            {(props) => <WalletScreen {...props} token={token} />}
          </Stack.Screen>
          {/* Home screen is the central hub for map, offline cache, and quick actions. */}
          <Stack.Screen name="Home">
            {(props) => <HomeScreen {...props} token={token} onLogout={handleLogout} />}
          </Stack.Screen>
          {/* Booking screen handles reservation flow for a selected charging station. */}
          <Stack.Screen name="Booking">
            {(props) => <BookingScreen {...props} token={token} />}
          </Stack.Screen>
          {/* Payments screen simulates mobile-money payment capture. */}
          <Stack.Screen name="Payments">
            {(props) => <PaymentsScreen {...props} token={token} />}
          </Stack.Screen>
        </Stack.Navigator>
      </NavigationContainer>
    </SafeAreaProvider>
  );
}
