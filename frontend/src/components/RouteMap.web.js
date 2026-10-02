import React from 'react';
import { View, StyleSheet } from 'react-native';

function getDirectionsUrl(from, to) {
  // OpenStreetMap's /directions page blocks iframe embedding via CSP, so use Google's key-free embed format.
  return `https://www.google.com/maps?saddr=${from.latitude},${from.longitude}&daddr=${to.latitude},${to.longitude}&output=embed`;
}

export default function RouteMap({ from, to, style, zoomLevel = 11 }) {
  return (
    <View style={[styles.container, style]}>
      {React.createElement('iframe', {
        title: 'Route to booked station',
        src: getDirectionsUrl(from, to, zoomLevel),
        style: styles.map,
        loading: 'lazy'
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#cbd5e1'
  },
  map: {
    width: '100%',
    height: '100%',
    border: 0
  }
});
