const stations = [
  {
    id: 'station-001',
    name: 'Green Charge Nairobi',
    address: 'Mombasa Road, Nairobi',
    latitude: -1.3048,
    longitude: 36.8219,
    availableSlots: 3,
    connectorType: 'CCS',
    pricePerKwh: 180
  },
  {
    id: 'station-002',
    name: 'Solar Plug Kisumu',
    address: 'Oginga Odinga Road, Kisumu',
    latitude: -0.0917,
    longitude: 34.7680,
    availableSlots: 2,
    connectorType: 'Type 2',
    pricePerKwh: 160
  },
  {
    id: 'station-003',
    name: 'ChargePoint Mombasa',
    address: 'Nyerere Avenue, Mombasa',
    latitude: -4.0435,
    longitude: 39.6682,
    availableSlots: 4,
    connectorType: 'CHAdeMO',
    pricePerKwh: 170
  }
];

module.exports = { stations };
