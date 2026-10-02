import React, { useMemo } from 'react';
import MapView, { Marker, Polyline } from 'react-native-maps';

function getRegion(from, to, zoomLevel = 11) {
  const minLatitude = Math.min(from.latitude, to.latitude);
  const maxLatitude = Math.max(from.latitude, to.latitude);
  const minLongitude = Math.min(from.longitude, to.longitude);
  const maxLongitude = Math.max(from.longitude, to.longitude);
  const routeLatitudeDelta = Math.max(0.02, (maxLatitude - minLatitude) * 1.8);
  const routeLongitudeDelta = Math.max(0.02, (maxLongitude - minLongitude) * 1.8);
  const zoomScale = Math.pow(2, 11 - zoomLevel);

  return {
    latitude: (minLatitude + maxLatitude) / 2,
    longitude: (minLongitude + maxLongitude) / 2,
    latitudeDelta: routeLatitudeDelta * zoomScale,
    longitudeDelta: routeLongitudeDelta * zoomScale
  };
}

export default function RouteMap({ from, to, style, zoomLevel = 11 }) {
  const region = useMemo(() => getRegion(from, to, zoomLevel), [from, to, zoomLevel]);

  return (
    <MapView style={style} region={region}>
      <Marker coordinate={from} title="Your location" />
      <Marker coordinate={to} title="Booked station" />
      <Polyline coordinates={[from, to]} strokeWidth={4} strokeColor="#2563eb" />
    </MapView>
  );
}
