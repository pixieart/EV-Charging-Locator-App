import React from 'react';
import { View, Text, Pressable, StyleSheet, Platform, Linking, Alert } from 'react-native';

// Hands navigation off to an app that actually does navigation.
//
// VoltWay's job is to say *which* charger to go to. It does not compute routes,
// does not have turn-by-turn, and has no live traffic — so the previous
// "Start navigation / Stop navigation" wording promised something the app never
// did. This component replaces that with an explicit hand-off.
//
// Waze Deep Links need no approval or API key: https://developers.google.com/waze
// Google Maps is offered as a fallback for drivers who do not have Waze installed.

const BRAND_DARK = '#0e2a22';

function buildWazeUrl({ latitude, longitude }) {
  const ll = `${latitude},${longitude}`;
  return `https://waze.com/ul?ll=${ll}&navigate=yes&zoom=17`;
}

function buildGoogleMapsUrl({ latitude, longitude }) {
  // The platform-specific scheme opens the installed app rather than the browser.
  if (Platform.OS === 'ios') return `comgooglemaps://?daddr=${latitude},${longitude}&directionsmode=driving`;
  return `google.navigation:q=${latitude},${longitude}`;
}

function buildGoogleMapsWebUrl({ latitude, longitude, name }) {
  const query = encodeURIComponent(name ? `${name} ${latitude},${longitude}` : `${latitude},${longitude}`);
  return `https://www.google.com/maps/dir/?api=1&destination=${query}&travelmode=driving`;
}

// Open a URL, falling back when the target app is not installed.
async function openWithFallback(primaryUrl, fallbackUrl, failureMessage) {
  try {
    const supported = await Linking.canOpenURL(primaryUrl);
    if (supported) {
      await Linking.openURL(primaryUrl);
      return;
    }
    if (fallbackUrl) {
      await Linking.openURL(fallbackUrl);
      return;
    }
    Alert.alert('No navigation app found', failureMessage);
  } catch {
    Alert.alert('Could not open navigation', failureMessage);
  }
}

export default function NavigationHandoff({ station, style }) {
  if (!station || !Number.isFinite(Number(station.latitude)) || !Number.isFinite(Number(station.longitude))) {
    return null;
  }

  const target = {
    latitude: station.latitude,
    longitude: station.longitude,
    name: station.name
  };

  const navigateWithWaze = () => openWithFallback(
    buildWazeUrl(target),
    // If Waze is absent, send the driver to Google Maps rather than doing nothing.
    buildGoogleMapsWebUrl(target),
    'Install Waze or Google Maps to get directions.'
  );

  const navigateWithGoogleMaps = () => openWithFallback(
    buildGoogleMapsUrl(target),
    buildGoogleMapsWebUrl(target),
    'Install Google Maps to get directions.'
  );

  return (
    <View style={[styles.card, style]}>
      <Text style={styles.title}>Get directions</Text>
      <Text style={styles.body}>
        {station.name} · {station.city || 'location'}
      </Text>
      <Text style={styles.note}>
        Opens your navigation app for turn-by-turn directions. VoltWay shows where chargers are; it does
        not provide routing.
      </Text>

      <View style={styles.actions}>
        <Pressable
          style={({ hovered, pressed }) => [styles.primary, hovered && styles.primaryHover, pressed && styles.pressed]}
          onPress={navigateWithWaze}
          accessibilityRole="button"
          accessibilityLabel={`Open Waze for directions to ${station.name}`}
        >
          <Text style={styles.primaryText}>Open in Waze</Text>
        </Pressable>

        <Pressable
          style={({ hovered, pressed }) => [styles.secondary, hovered && styles.secondaryHover, pressed && styles.pressed]}
          onPress={navigateWithGoogleMaps}
          accessibilityRole="button"
          accessibilityLabel={`Open Google Maps for directions to ${station.name}`}
        >
          <Text style={styles.secondaryText}>Google Maps</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: '#fff', borderRadius: 14, padding: 16, borderWidth: 1, borderColor: '#dfe6e1' },
  title: { color: BRAND_DARK, fontSize: 15, fontWeight: '800', marginBottom: 5 },
  body: { color: '#365248', fontSize: 13, fontWeight: '600', marginBottom: 6 },
  note: { color: '#7b8b83', fontSize: 12, lineHeight: 17, marginBottom: 13 },
  actions: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  primary: { backgroundColor: '#16814e', paddingVertical: 12, paddingHorizontal: 18, borderRadius: 10 },
  primaryHover: { backgroundColor: '#1ca85e' },
  primaryText: { color: '#fff', fontWeight: '800', fontSize: 14 },
  secondary: { backgroundColor: '#eef4f0', paddingVertical: 12, paddingHorizontal: 18, borderRadius: 10 },
  secondaryHover: { backgroundColor: '#e0ece5' },
  secondaryText: { color: '#19362c', fontWeight: '800', fontSize: 14 },
  pressed: { opacity: 0.75 }
});