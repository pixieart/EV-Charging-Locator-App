import React from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';

// Disclosure banner for the station dataset.
//
// The app can serve two kinds of station record:
//   • simulated — invented test data from the seed file
//   • real      — imported from OpenStreetMap under the ODbL
//
// This banner exists so a user is never misled about which they are looking at.
// It also states that the availability figure is bay capacity, not live
// occupancy, because no source used here publishes real-time availability.
//
// Rendered from the /api/stations/meta summary. When the summary is unavailable
// it renders nothing rather than guessing.

export default function DataProvenanceBanner({ meta, onPressAttribution, style }) {
  if (!meta || typeof meta !== 'object') return null;

  const { total = 0, real = 0, simulated = 0, containsSimulatedData, attributions = [], pendingVerification = 0 } = meta;
  if (total === 0) return null;

  // A note explaining why the real network may look sparse. Imported stations are
  // hidden until a human checks them, so the count is honest rather than padded.
  const pendingNote = pendingVerification > 0
    ? ` ${pendingVerification} more imported station${pendingVerification === 1 ? '' : 's'} awaiting verification.`
    : '';

  // Fully real dataset: show the licence attribution, which ODbL requires.
  if (!containsSimulatedData && real > 0) {
    return (
      <View style={[styles.banner, styles.bannerReal, style]}>
        <Text style={styles.titleReal}>Real charging station data</Text>
        <Text style={styles.bodyReal}>
          {real} verified station{real === 1 ? '' : 's'} sourced from OpenStreetMap.{pendingNote}
          {' '}Listings show bay capacity only; live availability and pricing are not provided, so reservations are unavailable.
          {attributions.length > 0 ? ' See attribution for licence details.' : ''}
        </Text>
        {attributions.length > 0 ? (
          <Pressable onPress={onPressAttribution} style={styles.linkButton} accessibilityRole="button">
            <Text style={styles.linkReal}>Show attribution</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  // Mixed dataset: be explicit that some records are invented.
  if (containsSimulatedData && real > 0) {
    return (
      <View style={[styles.banner, styles.bannerMixed, style]}>
        <Text style={styles.titleMixed}>Mixed data — partly simulated</Text>
        <Text style={styles.bodyMixed}>
          {real} verified station{real === 1 ? '' : 's'} from OpenStreetMap and {simulated} simulated
          demonstration station{simulated === 1 ? '' : 's'}.{pendingNote} Simulated entries are not real
          charging infrastructure. Verified listings show bay capacity only and cannot be reserved without live availability.
        </Text>
        {attributions.length > 0 ? (
          <Pressable onPress={onPressAttribution} style={styles.linkButton} accessibilityRole="button">
            <Text style={styles.linkMixed}>Show attribution</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  // Simulated only: the original academic dataset.
  return (
    <View style={[styles.banner, styles.bannerSimulated, style]}>
      <Text style={styles.titleSimulated}>Simulated demonstration data</Text>
      <Text style={styles.bodySimulated}>
        All {total} stations on this map are fictional test data, not real Kenyan charging
        infrastructure. Do not drive to these locations. Availability figures show bay capacity,
        not live occupancy, and payments are simulated.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { borderRadius: 12, padding: 13, borderWidth: 1, marginTop: 12 },
  bannerSimulated: { backgroundColor: '#fff6e5', borderColor: '#e8c07d' },
  bannerMixed: { backgroundColor: '#eef4ff', borderColor: '#a9c2e8' },
  bannerReal: { backgroundColor: '#eef8f1', borderColor: '#a8d8bd' },

  titleSimulated: { color: '#8a5a12', fontSize: 13, fontWeight: '800', marginBottom: 4 },
  bodySimulated: { color: '#8a5a12', fontSize: 12, lineHeight: 18 },

  titleMixed: { color: '#2f4d80', fontSize: 13, fontWeight: '800', marginBottom: 4 },
  bodyMixed: { color: '#2f4d80', fontSize: 12, lineHeight: 18 },

  titleReal: { color: '#0f5c37', fontSize: 13, fontWeight: '800', marginBottom: 4 },
  bodyReal: { color: '#0f5c37', fontSize: 12, lineHeight: 18 },

  linkButton: { marginTop: 7 },
  linkMixed: { color: '#2f4d80', fontSize: 12, fontWeight: '800', textDecorationLine: 'underline' },
  linkReal: { color: '#0f5c37', fontSize: 12, fontWeight: '800', textDecorationLine: 'underline' }
});