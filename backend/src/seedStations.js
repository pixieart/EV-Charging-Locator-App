const stations = [
  // Nairobi
  { id: 'station-001', name: 'Green Charge Nairobi', address: 'Mombasa Road, Nairobi', latitude: -1.3048, longitude: 36.8219, availableSlots: 3, connectorType: 'CCS', pricePerKwh: 180 },
  { id: 'station-002', name: 'Westlands EV Hub', address: 'Westlands, Nairobi', latitude: -1.2676, longitude: 36.8108, availableSlots: 5, connectorType: 'Type 2', pricePerKwh: 170 },
  { id: 'station-003', name: 'Kilimani Solar Station', address: 'Kilimani, Nairobi', latitude: -1.2872, longitude: 36.7947, availableSlots: 4, connectorType: 'CCS', pricePerKwh: 175 },
  { id: 'station-004', name: 'Karen Charge Point', address: 'Karen, Nairobi', latitude: -1.3362, longitude: 36.6994, availableSlots: 2, connectorType: 'CHAdeMO', pricePerKwh: 185 },
  { id: 'station-005', name: 'CBD FastCharge', address: 'CBD, Nairobi', latitude: -1.2864, longitude: 36.8172, availableSlots: 6, connectorType: 'Type 2', pricePerKwh: 165 },

  // Mombasa
  { id: 'station-006', name: 'Nyali Charge Port', address: 'Nyali, Mombasa', latitude: -4.0334, longitude: 39.7042, availableSlots: 3, connectorType: 'CCS', pricePerKwh: 175 },
  { id: 'station-007', name: 'Mombasa Central Plug', address: 'Mombasa Central, Mombasa', latitude: -4.0435, longitude: 39.6682, availableSlots: 4, connectorType: 'CHAdeMO', pricePerKwh: 170 },
  { id: 'station-008', name: 'Diani EV Oasis', address: 'Diani, Mombasa', latitude: -4.3235, longitude: 39.5732, availableSlots: 2, connectorType: 'Type 2', pricePerKwh: 180 },
  { id: 'station-009', name: 'Likoni GridStop', address: 'Likoni, Mombasa', latitude: -4.0898, longitude: 39.6646, availableSlots: 3, connectorType: 'CCS', pricePerKwh: 172 },

  // Kisumu
  { id: 'station-010', name: 'Solar Plug Kisumu', address: 'Oginga Odinga Road, Kisumu', latitude: -0.0917, longitude: 34.7680, availableSlots: 2, connectorType: 'Type 2', pricePerKwh: 160 },
  { id: 'station-011', name: 'Kisumu Riverside Hub', address: 'Riverside, Kisumu', latitude: -0.0967, longitude: 34.7536, availableSlots: 5, connectorType: 'CCS', pricePerKwh: 168 },
  { id: 'station-012', name: 'Manyatta Charge', address: 'Manyatta, Kisumu', latitude: -0.1179, longitude: 34.7769, availableSlots: 3, connectorType: 'CHAdeMO', pricePerKwh: 165 },
  { id: 'station-013', name: 'Kisumu Airport EV', address: 'Airport, Kisumu', latitude: -0.0890, longitude: 34.7340, availableSlots: 4, connectorType: 'Type 2', pricePerKwh: 170 },

  // Nakuru
  { id: 'station-014', name: 'Nakuru Energy Loop', address: 'Nakuru Town, Nakuru', latitude: -0.3031, longitude: 36.0800, availableSlots: 4, connectorType: 'CCS', pricePerKwh: 175 },
  { id: 'station-015', name: 'Lakeview Charge', address: 'Lakeview, Nakuru', latitude: -0.2974, longitude: 36.0600, availableSlots: 2, connectorType: 'Type 2', pricePerKwh: 168 },
  { id: 'station-016', name: 'Mwariki FastCharge', address: 'Mwariki, Nakuru', latitude: -0.2801, longitude: 36.0678, availableSlots: 3, connectorType: 'CHAdeMO', pricePerKwh: 172 },

  // Eldoret
  { id: 'station-017', name: 'Eldoret Green Grid', address: 'Eldoret Town, Eldoret', latitude: 0.5143, longitude: 35.2698, availableSlots: 3, connectorType: 'CCS', pricePerKwh: 165 },
  { id: 'station-018', name: 'Kapsabet EV Point', address: 'Kapsabet Road, Eldoret', latitude: 0.5182, longitude: 35.2740, availableSlots: 2, connectorType: 'Type 2', pricePerKwh: 160 },
  { id: 'station-019', name: 'Mois Bridge Charge', address: 'Mois Bridge, Eldoret', latitude: 0.5041, longitude: 35.2767, availableSlots: 4, connectorType: 'CHAdeMO', pricePerKwh: 169 },

  // Thika
  { id: 'station-020', name: 'Thika Power Plug', address: 'Township, Thika', latitude: -1.0333, longitude: 37.0693, availableSlots: 3, connectorType: 'Type 2', pricePerKwh: 162 },
  { id: 'station-021', name: 'Kamiti EV Stop', address: 'Kamiti, Thika', latitude: -1.0285, longitude: 37.0816, availableSlots: 4, connectorType: 'CCS', pricePerKwh: 170 },

  // Naivasha
  { id: 'station-022', name: 'Naivasha Solar Hub', address: 'Naivasha Town, Naivasha', latitude: -0.7167, longitude: 36.4300, availableSlots: 2, connectorType: 'Type 2', pricePerKwh: 166 },
  { id: 'station-023', name: 'Hellsgate Charge', address: 'Hellsgate, Naivasha', latitude: -0.7009, longitude: 36.4229, availableSlots: 5, connectorType: 'CCS', pricePerKwh: 173 },

  // Nairobi outskirts / commuter routes
  { id: 'station-024', name: 'Rongai ChargeLink', address: 'Rongai, Nairobi', latitude: -1.2863, longitude: 36.8810, availableSlots: 3, connectorType: 'Type 2', pricePerKwh: 168 },
  { id: 'station-025', name: 'Embakasi QuickCharge', address: 'Embakasi, Nairobi', latitude: -1.3212, longitude: 36.8937, availableSlots: 4, connectorType: 'CCS', pricePerKwh: 174 }
].map((station) => ({
  ...station,
  city: station.address.split(',').pop().trim(),
  dataSource: 'Simulated academic dataset',
  networkStatus: 'Demo operational'
}));

module.exports = { stations };
