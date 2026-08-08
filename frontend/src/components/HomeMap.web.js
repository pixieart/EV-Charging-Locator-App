import React from 'react';
import { View, Text, StyleSheet } from 'react-native';

export default function HomeMap({ style }) {
  return (
    <View style={[styles.placeholder, style]}>
      <Text style={styles.text}>Map rendering is not supported on web in this demo.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  placeholder: {
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#e2e8f0',
    borderRadius: 12,
    margin: 12
  },
  text: {
    color: '#334155',
    fontSize: 16,
    textAlign: 'center',
    paddingHorizontal: 12
  }
});
