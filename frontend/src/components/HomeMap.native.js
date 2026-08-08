import React from 'react';
import MapView, { Marker } from 'react-native-maps';

export default function HomeMap({ stations, style }) {
  return (
    <MapView
      style={style}
      initialRegion={{ latitude: -1.2921, longitude: 36.8219, latitudeDelta: 5, longitudeDelta: 5 }}
    >
      {stations.map((station) => (
        <Marker
          key={station.id}
          coordinate={{ latitude: station.latitude, longitude: station.longitude }}
          title={station.name}
          description={`${station.availableSlots} slots`}
        />
      ))}
    </MapView>
  );
}
