const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { app, bookings } = require('../src/app');

test('creates a booking for an available station', async () => {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ email: 'demo@ev.app', password: 'password123' });

  const token = response.body.token;
  const bookingResponse = await request(app)
    .post('/api/bookings')
    .set('Authorization', `Bearer ${token}`)
    .send({ stationId: 'station-001', slotTime: '2026-07-25T08:00:00Z' });

  assert.equal(bookingResponse.status, 201);
  assert.equal(bookingResponse.body.stationId, 'station-001');
  assert.equal(bookings.length > 0, true);
});

test('rejects a duplicate booking for the same station and slot', async () => {
  const loginResponse = await request(app)
    .post('/api/auth/login')
    .send({ email: 'demo@ev.app', password: 'password123' });

  const firstBookingResponse = await request(app)
    .post('/api/bookings')
    .set('Authorization', `Bearer ${loginResponse.body.token}`)
    .send({ stationId: 'station-001', slotTime: '2026-07-25T10:00:00Z' });

  const duplicateBookingResponse = await request(app)
    .post('/api/bookings')
    .set('Authorization', `Bearer ${loginResponse.body.token}`)
    .send({ stationId: 'station-001', slotTime: '2026-07-25T10:00:00Z' });

  assert.equal(firstBookingResponse.status, 201);
  assert.equal(duplicateBookingResponse.status, 409);
  assert.match(duplicateBookingResponse.body.message, /unavailable/i);
});

test('accepts a mobile money payment and stores an encrypted payload', async () => {
  const loginResponse = await request(app)
    .post('/api/auth/login')
    .send({ email: 'demo@ev.app', password: 'password123' });

  const paymentResponse = await request(app)
    .post('/api/payments')
    .set('Authorization', `Bearer ${loginResponse.body.token}`)
    .send({ amount: 500, method: 'M-Pesa', phoneNumber: '0712345678' });

  assert.equal(paymentResponse.status, 201);
  assert.equal(paymentResponse.body.status, 'succeeded');
  assert.match(paymentResponse.body.encryptedPayload, /[A-Za-z0-9+/=]/);
});
