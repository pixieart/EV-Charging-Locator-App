const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { stations } = require('./seedStations');

const app = express();
app.use(helmet());
app.use(cors());
app.use(express.json());

const tokenSecret = process.env.JWT_SECRET || 'ev-locator-secret';
const encryptionKey = process.env.ENCRYPTION_KEY || 'ev-locator-encryption';
const bookings = [];
const payments = [];

function createToken(user) {
  return jwt.sign({ email: user.email, role: 'driver' }, tokenSecret, { expiresIn: '8h' });
}

function authenticateToken(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;

  if (!token) {
    return res.status(401).json({ message: 'Authentication required.' });
  }

  jwt.verify(token, tokenSecret, (error, user) => {
    if (error) {
      return res.status(403).json({ message: 'Invalid or expired token.' });
    }
    req.user = user;
    next();
  });
}

function encryptPayload(payload) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', Buffer.from(encryptionKey.padEnd(32, '0')), iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString('base64');
}

function decryptPayload(payload) {
  const buffer = Buffer.from(payload, 'base64');
  const iv = buffer.subarray(0, 12);
  const tag = buffer.subarray(12, 28);
  const encrypted = buffer.subarray(28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', Buffer.from(encryptionKey.padEnd(32, '0')), iv);
  decipher.setAuthTag(tag);
  return JSON.parse(Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8'));
}

app.get('/health', (_req, res) => res.json({ status: 'ok' }));

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body;

  if (email === 'demo@ev.app' && password === 'password123') {
    return res.json({ token: createToken({ email }), user: { email, name: 'Demo Driver' } });
  }

  return res.status(401).json({ message: 'Invalid credentials.' });
});

app.get('/api/stations', authenticateToken, (_req, res) => {
  res.json(stations);
});

app.get('/api/stations/:id', authenticateToken, (req, res) => {
  const station = stations.find((item) => item.id === req.params.id);
  if (!station) {
    return res.status(404).json({ message: 'Station not found.' });
  }
  res.json(station);
});

app.get('/api/bookings', authenticateToken, (req, res) => {
  const userBookings = bookings.filter((booking) => booking.userEmail === req.user.email);
  res.json(userBookings);
});

app.post('/api/bookings', authenticateToken, (req, res) => {
  const { stationId, slotTime } = req.body;
  const station = stations.find((item) => item.id === stationId);

  if (!station) {
    return res.status(404).json({ message: 'Station not found.' });
  }

  const hasExistingBooking = bookings.some((booking) => booking.stationId === stationId && booking.slotTime === slotTime);
  if (hasExistingBooking) {
    return res.status(409).json({ message: 'Station or slot unavailable at this time.' });
  }

  if (station.availableSlots <= 0) {
    return res.status(409).json({ message: 'Station or slot unavailable at this time.' });
  }

  station.availableSlots -= 1;
  const booking = {
    id: `booking-${Date.now()}`,
    stationId,
    stationName: station.name,
    slotTime,
    userEmail: req.user.email,
    createdAt: new Date().toISOString()
  };
  bookings.push(booking);

  res.status(201).json(booking);
});

app.post('/api/payments', authenticateToken, (req, res) => {
  const { amount, method, phoneNumber } = req.body;

  if (!amount || !method || !phoneNumber) {
    return res.status(400).json({ message: 'Amount, method, and phone number are required.' });
  }

  const payment = {
    id: `payment-${Date.now()}`,
    amount,
    method,
    phoneNumber,
    status: 'succeeded',
    encryptedPayload: encryptPayload({ amount, method, phoneNumber }),
    createdAt: new Date().toISOString()
  };
  payments.push(payment);

  res.status(201).json(payment);
});

app.post('/api/route-optimization', authenticateToken, (req, res) => {
  const { batteryLevel, currentLocation, destination } = req.body;

  const scoredStations = stations
    .filter((station) => station.availableSlots > 0)
    .map((station) => {
      const distancePenalty = Math.abs(station.latitude - currentLocation.latitude) + Math.abs(station.longitude - currentLocation.longitude);
      const batteryPenalty = Math.max(0, batteryLevel - 70) / 10;
      const score = station.pricePerKwh + distancePenalty * 10 + batteryPenalty * 5;
      return { ...station, score };
    })
    .sort((a, b) => a.score - b.score);

  res.json({
    destination,
    batteryLevel,
    suggestions: scoredStations.slice(0, 3).map((station) => ({
      stationId: station.id,
      stationName: station.name,
      etaMinutes: 25 + Math.round(station.pricePerKwh / 20),
      estimatedCost: Math.round((station.pricePerKwh * 0.3) / 10) * 10
    }))
  });
});

module.exports = { app, bookings, payments, decryptPayload };
