import React, { useEffect, useRef } from 'react';
import { View, StyleSheet } from 'react-native';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const DEFAULT_CENTER = [-1.2921, 36.8219];

// A highlighted pin for the selected station and a smaller, darker pin for the rest.
function pinIcon(selected) {
  const color = selected ? '#16814e' : '#0e2a22';
  const size = selected ? 18 : 13;
  return {
    radius: 8,
    html: `<div style="width:${size}px;height:${size}px;border-radius:50%;background:${color};border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,0.4)"></div>`,
    className: '',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2]
  };
}

// Replace every marker on the map and fit the view to all of them.
function drawMarkers(map, markers, stations, selectedStationId) {
  markers.forEach((marker) => marker.remove());
  markers.length = 0;
  const bounds = [];
  stations.forEach((station) => {
    const latitude = Number(station.latitude);
    const longitude = Number(station.longitude);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
    const selected = station.id === selectedStationId;
    const detail = station.dataClass === 'real'
      ? `${station.capacity ?? station.availableSlots} bays (capacity)`
      : `${station.availableSlots} demo slots`;
    const marker = L.marker([latitude, longitude], { icon: L.divIcon(pinIcon(selected)) })
      .addTo(map)
      .bindPopup(`<strong>${station.name}</strong><br/>${detail}`);
    if (selected) marker.openPopup();
    markers.push(marker);
    bounds.push([latitude, longitude]);
  });
  if (bounds.length) map.fitBounds(bounds, { padding: [40, 40], maxZoom: 13 });
}

// Smoothly fly the map to the selected station, Uber-style.
export function focusStation(map, station) {
  if (!map || !station) return;
  const latitude = Number(station.latitude);
  const longitude = Number(station.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
  map.flyTo([latitude, longitude], 13, { animate: true, duration: 1.4 });
}

// Draw the driver's current position and the suggested route to the station.
export function showDriverRoute(map, from, to, coordinates) {
  if (!map || !from || !to) return;
  clearDriverRoute(map);
  const driverIcon = L.divIcon({
    className: '',
    html: '<div style="width:16px;height:16px;border-radius:50%;background:#1242d6;border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,0.45)"></div>',
    iconSize: [16, 16],
    iconAnchor: [8, 8]
  });
  map.driverMarker = L.marker([from.latitude, from.longitude], { icon: driverIcon }).addTo(map);
  const routeCoordinates = coordinates?.length > 1 ? coordinates : [from, to];
  map.driverLine = L.polyline(routeCoordinates.map((point) => [point.latitude, point.longitude]), {
    color: '#1242d6',
    weight: 4,
    opacity: 0.85,
    dashArray: '1 8',
    lineCap: 'round'
  }).addTo(map);
  map.fitBounds(routeCoordinates.map((point) => [point.latitude, point.longitude]), { padding: [70, 70], maxZoom: 16 });
}

function clearDriverRoute(map) {
  if (map.driverMarker) { map.driverMarker.remove(); map.driverMarker = null; }
  if (map.driverLine) { map.driverLine.remove(); map.driverLine = null; }
}

export default function HomeMap({ stations = [], selectedStationId, focusStationId, driverRoute, style, mapRef: externalMapRef }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef([]);
  // Keep the latest props in a ref so the mount effect can draw them without
  // re-running (which would recreate the map).
  const latestRef = useRef({ stations, selectedStationId });
  latestRef.current = { stations, selectedStationId };

  // Create the map once, then draw whatever stations are currently loaded.
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return undefined;
    const map = L.map(containerRef.current, { zoomControl: true, attributionControl: true });
    map.setView(DEFAULT_CENTER, 7);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors'
    }).addTo(map);
    mapRef.current = map;
    drawMarkers(map, markersRef.current, latestRef.current.stations, latestRef.current.selectedStationId);
    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []);

  // Redraw all markers whenever the station list or the selected station changes.
  useEffect(() => {
    if (!mapRef.current) return;
    drawMarkers(mapRef.current, markersRef.current, stations, selectedStationId);
  }, [stations, selectedStationId]);

  // Fly to the station whose id changed in focusStationId (Uber-style zoom).
  useEffect(() => {
    if (!mapRef.current || !focusStationId) return;
    const station = stations.find((item) => item.id === focusStationId);
    focusStation(mapRef.current, station);
  }, [focusStationId, stations]);

  // Draw or clear the driver's route to the station.
  useEffect(() => {
    if (!mapRef.current || !driverRoute) return;
    showDriverRoute(mapRef.current, driverRoute.from, driverRoute.to, driverRoute.coordinates);
  }, [driverRoute]);

  // Expose the internal map instance so the parent can pan/zoom imperatively.
  useEffect(() => {
    if (typeof externalMapRef === 'function') externalMapRef(mapRef.current);
  }, [externalMapRef]);

  return <View ref={containerRef} style={[styles.map, style]} />;
}

const styles = StyleSheet.create({
  map: {
    width: '100%',
    height: '100%',
    overflow: 'hidden'
  }
});
