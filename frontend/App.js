import React, { useEffect, useMemo, useState } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createStackNavigator } from '@react-navigation/stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ActivityIndicator, View, Text } from 'react-native';
import { getItem } from './src/storage';
import LoginScreen from './src/screens/LoginScreen';
import HomeScreen from './src/screens/HomeScreen';
import BookingScreen from './src/screens/BookingScreen';
import PaymentsScreen from './src/screens/PaymentsScreen';
import RoutesScreen from './src/screens/RoutesScreen';

const Stack = createStackNavigator();

export default function App() {
  const [token, setToken] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadToken = async () => {
      const storedToken = await getItem('ev_token');
      setToken(storedToken);
      setLoading(false);
    };

    loadToken();
  }, []);

  const screenOptions = useMemo(() => ({ headerShown: false }), []);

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
      <NavigationContainer>
        <Stack.Navigator initialRouteName={token ? 'Home' : 'Login'} screenOptions={screenOptions}>
          <Stack.Screen name="Login" component={LoginScreen} initialParams={{ onLogin: setToken }} />
          <Stack.Screen name="Home">
            {(props) => <HomeScreen {...props} token={token} onLogout={() => setToken(null)} />}
          </Stack.Screen>
          <Stack.Screen name="Booking">
            {(props) => <BookingScreen {...props} token={token} />}
          </Stack.Screen>
          <Stack.Screen name="Payments">
            {(props) => <PaymentsScreen {...props} token={token} />}
          </Stack.Screen>
          <Stack.Screen name="Routes">
            {(props) => <RoutesScreen {...props} token={token} />}
          </Stack.Screen>
        </Stack.Navigator>
      </NavigationContainer>
    </SafeAreaProvider>
  );
}
