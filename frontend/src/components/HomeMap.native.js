import React, { useEffect, useRef } from 'react';
import MapView, { Marker, Polyline } from 'react-native-maps';

export default function HomeMap({ stations = [], selectedStationId, focusStationId, driverRoute, style }) {
  const mapRef = useRef(null);

  // Fly to the selected station when focusStationId changes (Uber-style zoom).
  useEffect(() => {
    if (!mapRef.current || !focusStationId) return;
    const station = stations.find((item) => item.id === focusStationId);
    if (!station) return;
    mapRef.current.animateToRegion({
      latitude: station.latitude,
      longitude: station.longitude,
      latitudeDelta: 0.12,
      longitudeDelta: 0.12
    }, 1200);
  }, [focusStationId, stations]);

  useEffect(() => {
    if (!mapRef.current || !driverRoute) return;
    const coordinates = driverRoute.coordinates || [driverRoute.from, driverRoute.to];
    mapRef.current.fitToCoordinates(coordinates, {
      edgePadding: { top: 70, right: 50, bottom: 70, left: 50 },
      animated: true
    });
  }, [driverRoute]);

  return (
    <MapView
      ref={mapRef}
      style={style}
      initialRegion={{ latitude: -1.2921, longitude: 36.8219, latitudeDelta: 5, longitudeDelta: 5 }}
    >
      {stations.map((station) => {
        const selected = station.id === selectedStationId;
        return (
          <Marker
            key={station.id}
            coordinate={{ latitude: station.latitude, longitude: station.longitude }}
            title={station.name}
            description={station.dataClass === 'real'
              ? `${station.capacity ?? station.availableSlots} bays (capacity)`
              : `${station.availableSlots} demo slots`}
            pinColor={selected ? '#16814e' : '#0e2a22'}
          />
        );
      })}
      {driverRoute ? <Marker coordinate={driverRoute.from} title="Your location" pinColor="#1242d6" /> : null}
      {driverRoute ? <Polyline coordinates={driverRoute.coordinates || [driverRoute.from, driverRoute.to]} strokeWidth={4} strokeColor="#1242d6" /> : null}
    </MapView>
  );
}
