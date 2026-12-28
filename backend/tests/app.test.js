const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { app, bookings } = require('../src/app');
const { resetDatabase } = require('../src/db');

// Each test starts from the seeded baseline so results never leak between tests.
test.beforeEach(() => {
  resetDatabase();
});

test('registers an account with multiple vehicles and rejects duplicate identifiers', async () => {
  const account = {
    fullName: 'Jane Wanjiku',
    email: 'jane@example.com',
    phoneNumber: '0700000001',
    password: 'securepass123',
    vehicles: [
      { type: 'Saloon Car', registration: 'KJJ 008J' },
      { type: 'Motorcycle', registration: 'KKK 009K' }
    ]
  };

  const registrationResponse = await request(app)
    .post('/api/auth/register')
    .send(account);
  const loginResponse = await request(app)
    .post('/api/auth/login')
    .send({ email: account.email, password: account.password });
  const duplicateResponse = await request(app)
    .post('/api/auth/register')
    .send({ ...account, phoneNumber: '0700000002' });

  assert.equal(registrationResponse.status, 201);
  assert.equal(registrationResponse.body.user.vehicles.length, 2);
  assert.equal(loginResponse.status, 200);
  assert.ok(loginResponse.body.token);
  assert.equal(duplicateResponse.status, 409);
});

test('rejects registering a duplicate username', async () => {
  const firstResponse = await request(app)
    .post('/api/auth/register')
    .send({
      fullName: 'Alex Maina',
      email: 'alex.maina1@example.com',
      phoneNumber: '0700000101',
      password: 'securepass123',
      vehicles: [{ type: 'SUV', registration: 'KMM 011M' }]
    });

  const duplicateNameResponse = await request(app)
    .post('/api/auth/register')
    .send({
      fullName: '  alex   maina ',
      email: 'alex.maina2@example.com',
      phoneNumber: '0700000102',
      password: 'securepass123',
      vehicles: [{ type: 'Bus', registration: 'KNN 012N' }]
    });

  assert.equal(firstResponse.status, 201);
  assert.equal(duplicateNameResponse.status, 409);
  assert.match(duplicateNameResponse.body.message, /username already exists/i);
});

test('lets a signed-in user add a new vehicle but rejects duplicate registrations', async () => {
  const loginResponse = await request(app)
    .post('/api/auth/login')
    .send({ email: 'demo@ev.app', password: 'password123' });

  const addVehicleResponse = await request(app)
    .post('/api/auth/vehicles')
    .set('Authorization', `Bearer ${loginResponse.body.token}`)
    .send({ type: 'SUV', registration: 'KLL 010L' });
  const duplicateVehicleResponse = await request(app)
    .post('/api/auth/vehicles')
    .set('Authorization', `Bearer ${loginResponse.body.token}`)
    .send({ type: 'SUV', registration: 'KLL 010L' });

  assert.equal(addVehicleResponse.status, 201);
  assert.equal(addVehicleResponse.body.vehicle.registration, 'KLL 010L');
  assert.equal(duplicateVehicleResponse.status, 409);
});

test('serves a demo station dataset large enough for AI route optimization testing', async () => {
  const loginResponse = await request(app)
    .post('/api/auth/login')
    .send({ email: 'demo@ev.app', password: 'password123' });

  const stationsResponse = await request(app)
    .get('/api/stations')
    .set('Authorization', `Bearer ${loginResponse.body.token}`);

  assert.equal(stationsResponse.status, 200);
  assert.equal(stationsResponse.body.length >= 25, true);
  assert.equal(stationsResponse.body.every((station) => station.dataSource === 'Simulated academic dataset'), true);
  assert.equal(stationsResponse.body.every((station) => typeof station.city === 'string' && station.city.length > 0), true);
});

test('rejects prediction when AI route model has not been trained yet', async () => {
  const loginResponse = await request(app)
    .post('/api/auth/login')
    .send({ email: 'demo@ev.app', password: 'password123' });

  const predictionResponse = await request(app)
    .post('/api/ai-route/predict')
    .set('Authorization', `Bearer ${loginResponse.body.token}`)
    .send({ distanceKm: 10, batteryLevel: 70, trafficLevel: 5 });

  assert.equal(predictionResponse.status, 409);
  assert.match(predictionResponse.body.message, /not trained/i);
});

test('rejects AI route model training with too few samples', async () => {
  const loginResponse = await request(app)
    .post('/api/auth/login')
    .send({ email: 'demo@ev.app', password: 'password123' });

  const trainingResponse = await request(app)
    .post('/api/ai-route/train')
    .set('Authorization', `Bearer ${loginResponse.body.token}`)
    .send({
      samples: [
        { distanceKm: 8, batteryLevel: 80, trafficLevel: 3, etaMinutes: 14, estimatedCost: 500 },
        { distanceKm: 15, batteryLevel: 60, trafficLevel: 6, etaMinutes: 30, estimatedCost: 700 }
      ]
    });

  assert.equal(trainingResponse.status, 400);
  assert.match(trainingResponse.body.message, /at least 3 training samples/i);
});

test('rejects AI route model training with invalid sample values', async () => {
  const loginResponse = await request(app)
    .post('/api/auth/login')
    .send({ email: 'demo@ev.app', password: 'password123' });

  const trainingResponse = await request(app)
    .post('/api/ai-route/train')
    .set('Authorization', `Bearer ${loginResponse.body.token}`)
    .send({
      samples: [
        { distanceKm: 8, batteryLevel: 80, trafficLevel: 3, etaMinutes: 14, estimatedCost: 500 },
        { distanceKm: 15, batteryLevel: 60, trafficLevel: 'heavy', etaMinutes: 30, estimatedCost: 700 },
        { distanceKm: 25, batteryLevel: 40, trafficLevel: 8, etaMinutes: 52, estimatedCost: 980 }
      ]
    });

  assert.equal(trainingResponse.status, 400);
  assert.match(trainingResponse.body.message, /must include distanceKm, batteryLevel, trafficLevel, and etaMinutes/i);
});

test('trains route model with user samples and predicts route outputs', async () => {
  const loginResponse = await request(app)
    .post('/api/auth/login')
    .send({ email: 'demo@ev.app', password: 'password123' });

  const trainingResponse = await request(app)
    .post('/api/ai-route/train')
    .set('Authorization', `Bearer ${loginResponse.body.token}`)
    .send({
      samples: [
        { distanceKm: 8, batteryLevel: 80, trafficLevel: 3, etaMinutes: 14, estimatedCost: 500 },
        { distanceKm: 15, batteryLevel: 60, trafficLevel: 6, etaMinutes: 30, estimatedCost: 700 },
        { distanceKm: 25, batteryLevel: 40, trafficLevel: 8, etaMinutes: 52, estimatedCost: 980 }
      ]
    });

  const predictionResponse = await request(app)
    .post('/api/ai-route/predict')
    .set('Authorization', `Bearer ${loginResponse.body.token}`)
    .send({ distanceKm: 10, batteryLevel: 70, trafficLevel: 5 });

  assert.equal(trainingResponse.status, 200);
  assert.match(trainingResponse.body.message, /trained successfully/i);
  assert.equal(predictionResponse.status, 200);
  assert.equal(Number.isFinite(Number(predictionResponse.body.predictedEtaMinutes)), true);
});

test('returns available route recommendations that consider a selected destination', async () => {
  const loginResponse = await request(app)
    .post('/api/auth/login')
    .send({ email: 'demo@ev.app', password: 'password123' });

  const routeResponse = await request(app)
    .post('/api/route-optimization')
    .set('Authorization', `Bearer ${loginResponse.body.token}`)
    .send({
      batteryLevel: 55,
      trafficLevel: 4,
      currentLocation: { latitude: -1.286389, longitude: 36.817223 },
      destination: { label: 'Westlands', latitude: -1.2676, longitude: 36.8108 }
    });

  assert.equal(routeResponse.status, 200);
  assert.equal(routeResponse.body.destination, 'Westlands');
  assert.equal(routeResponse.body.suggestions.length > 0, true);
  assert.equal(routeResponse.body.suggestions.every((station) => station.availableSlots > 0), true);
});

// Booking path: verify the backend accepts a valid reservation.
test('creates a booking for an available station', async () => {
  const response = await request(app)
    .post('/api/auth/login')
    .send({ email: 'demo@ev.app', password: 'password123' });

  const token = response.body.token;
  const bookingResponse = await request(app)
    .post('/api/bookings')
    .set('Authorization', `Bearer ${token}`)
    .send({ stationId: 'station-001', slotTime: '2026-07-25T08:00:00Z', vehicleType: 'Saloon Car', vehicleRegistration: 'KAA 001A' });

  assert.equal(bookingResponse.status, 201);
  assert.equal(bookingResponse.body.stationId, 'station-001');
  assert.equal(bookings.length > 0, true);
});

test('lists only active future bookings', async () => {
  const loginResponse = await request(app)
    .post('/api/auth/login')
    .send({ email: 'demo@ev.app', password: 'password123' });

  const expiredBooking = {
    id: 'booking-expired-test',
    stationId: 'station-001',
    stationName: 'Green Charge Nairobi',
    slotTime: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
    userEmail: 'demo@ev.app'
  };
  const futureBooking = {
    id: 'booking-future-test',
    stationId: 'station-002',
    stationName: 'Westlands EV Hub',
    slotTime: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    userEmail: 'demo@ev.app'
  };
  bookings.push(expiredBooking, futureBooking);

  const bookingsResponse = await request(app)
    .get('/api/bookings')
    .set('Authorization', `Bearer ${loginResponse.body.token}`);

  const returnedIds = bookingsResponse.body.map((booking) => booking.id);
  assert.equal(returnedIds.includes(expiredBooking.id), false);
  assert.equal(returnedIds.includes(futureBooking.id), true);
  bookings.splice(bookings.indexOf(expiredBooking), 1, ...[]);
  bookings.splice(bookings.indexOf(futureBooking), 1, ...[]);
});

// Conflict path: ensure reservations within one hour at the same station are blocked.
test('enforces a one-hour gap between reservations at the same station', async () => {
  const loginResponse = await request(app)
    .post('/api/auth/login')
    .send({ email: 'demo@ev.app', password: 'password123' });

  const firstBookingResponse = await request(app)
    .post('/api/bookings')
    .set('Authorization', `Bearer ${loginResponse.body.token}`)
    .send({ stationId: 'station-001', slotTime: '2026-07-25T10:00:00Z', vehicleType: 'Bus', vehicleRegistration: 'KBB 002B' });

  const overlappingBookingResponse = await request(app)
    .post('/api/bookings')
    .set('Authorization', `Bearer ${loginResponse.body.token}`)
    .send({ stationId: 'station-001', slotTime: '2026-07-25T10:30:00Z', vehicleType: 'SUV', vehicleRegistration: 'KCC 003C' });

  const nextAvailableBookingResponse = await request(app)
    .post('/api/bookings')
    .set('Authorization', `Bearer ${loginResponse.body.token}`)
    .send({ stationId: 'station-001', slotTime: '2026-07-25T11:00:00Z', vehicleType: 'Motorcycle', vehicleRegistration: 'KDD 004D' });

  const nextDayBookingResponse = await request(app)
    .post('/api/bookings')
    .set('Authorization', `Bearer ${loginResponse.body.token}`)
    .send({ stationId: 'station-001', slotTime: '2026-07-26T10:15:00Z', vehicleType: 'Van', vehicleRegistration: 'KEE 005E' });

  assert.equal(firstBookingResponse.status, 201);
  assert.equal(overlappingBookingResponse.status, 409);
  assert.match(overlappingBookingResponse.body.message, /already reserved/i);
  assert.equal(overlappingBookingResponse.body.suggestedSlotTime, '2026-07-25T11:00:00.000Z');
  assert.equal(nextAvailableBookingResponse.status, 201);
  assert.equal(nextDayBookingResponse.status, 201);
});

// Daily reset path: a new day's slots stay available after a late reservation.
test('allows the first slot of a new day after a late reservation', async () => {
  const loginResponse = await request(app)
    .post('/api/auth/login')
    .send({ email: 'demo@ev.app', password: 'password123' });

  const lateBookingResponse = await request(app)
    .post('/api/bookings')
    .set('Authorization', `Bearer ${loginResponse.body.token}`)
    .send({ stationId: 'station-002', slotTime: '2026-07-25T23:30:00Z', vehicleType: 'Truck', vehicleRegistration: 'KFF 006F' });

  const nextDayOpeningResponse = await request(app)
    .post('/api/bookings')
    .set('Authorization', `Bearer ${loginResponse.body.token}`)
    .send({ stationId: 'station-002', slotTime: '2026-07-26T00:00:00Z', vehicleType: 'Truck', vehicleRegistration: 'KFF 006F' });

  assert.equal(lateBookingResponse.status, 201);
  assert.equal(nextDayOpeningResponse.status, 201);
});

// Vehicle limit path: a vehicle may only reserve one slot on the same day.
test('allows only one reservation per vehicle each day', async () => {
  const loginResponse = await request(app)
    .post('/api/auth/login')
    .send({ email: 'demo@ev.app', password: 'password123' });
  const vehicle = { vehicleType: 'Saloon Car', vehicleRegistration: 'KGG 007G' };

  const firstBookingResponse = await request(app)
    .post('/api/bookings')
    .set('Authorization', `Bearer ${loginResponse.body.token}`)
    .send({ stationId: 'station-003', slotTime: '2026-07-27T09:00:00Z', ...vehicle });

  const secondBookingResponse = await request(app)
    .post('/api/bookings')
    .set('Authorization', `Bearer ${loginResponse.body.token}`)
    .send({ stationId: 'station-002', slotTime: '2026-07-27T13:00:00Z', ...vehicle });

  assert.equal(firstBookingResponse.status, 201);
  assert.equal(secondBookingResponse.status, 409);
  assert.match(secondBookingResponse.body.message, /vehicle already has/i);
});

test('rejects reservations for vehicles not registered to the user', async () => {
  const loginResponse = await request(app)
    .post('/api/auth/login')
    .send({ email: 'demo@ev.app', password: 'password123' });

  const bookingResponse = await request(app)
    .post('/api/bookings')
    .set('Authorization', `Bearer ${loginResponse.body.token}`)
    .send({
      stationId: 'station-003',
      slotTime: '2026-07-28T10:00:00Z',
      vehicleType: 'SUV',
      vehicleRegistration: 'KZZ 999Z'
    });

  assert.equal(bookingResponse.status, 403);
  assert.match(bookingResponse.body.message, /registered to your account/i);
});

// Payments path: confirm the simulated M-Pesa flow returns an encrypted payload.
test('accepts a mobile money payment and stores an encrypted payload', async () => {
  const loginResponse = await request(app)
    .post('/api/auth/login')
    .send({ email: 'demo@ev.app', password: 'password123' });

  const paymentResponse = await request(app)
    .post('/api/payments')
    .set('Authorization', `Bearer ${loginResponse.body.token}`)
    .send({ amount: 500, method: 'M-Pesa', phoneNumber: '0712345678', simulate: 'success' });

  assert.equal(paymentResponse.status, 201);
  assert.equal(paymentResponse.body.status, 'succeeded');
  assert.match(paymentResponse.body.encryptedPayload, /[A-Za-z0-9+/=]/);
});

// STK push: initiation returns a pending request with a CheckoutRequestID, and
// the status endpoint settles it once the simulated callback runs.
test('initiates an STK push and settles it via the status endpoint', async () => {
  const loginResponse = await request(app).post('/api/auth/login').send({ email: 'demo@ev.app', password: 'password123' });
  const token = loginResponse.body.token;

  const pushResponse = await request(app).post('/api/payments/stkpush').set('Authorization', `Bearer ${token}`).send({
    amount: 750, method: 'M-Pesa', phoneNumber: '0712345678', simulate: 'success', callbackDelayMs: 30
  });

  assert.equal(pushResponse.status, 201);
  assert.equal(pushResponse.body.status, 'pending');
  assert.match(pushResponse.body.message, /accepted for processing/i);
  assert.match(pushResponse.body.checkoutRequestId, /^ws_CO_/);
  assert.ok(pushResponse.body.merchantRequestId);

  await new Promise((resolve) => setTimeout(resolve, 120));

  const statusResponse = await request(app)
    .get(`/api/payments/${pushResponse.body.checkoutRequestId}/status`)
    .set('Authorization', `Bearer ${token}`);

  assert.equal(statusResponse.status, 200);
  assert.equal(statusResponse.body.status, 'succeeded');
  assert.equal(statusResponse.body.resultCode, 0);
  assert.match(statusResponse.body.mpesaReceiptNumber, /^Q[A-Z0-9]{9}$/);
});

// STK push: a cancelled prompt settles as failed with the matching result code.
test('marks an STK push as failed when the customer cancels', async () => {
  const loginResponse = await request(app).post('/api/auth/login').send({ email: 'demo@ev.app', password: 'password123' });
  const token = loginResponse.body.token;

  const pushResponse = await request(app).post('/api/payments/stkpush').set('Authorization', `Bearer ${token}`).send({
    amount: 300, method: 'M-Pesa', phoneNumber: '0712345678', simulate: 'cancelled', callbackDelayMs: 30
  });

  await new Promise((resolve) => setTimeout(resolve, 120));

  const statusResponse = await request(app)
    .get(`/api/payments/${pushResponse.body.checkoutRequestId}/status`)
    .set('Authorization', `Bearer ${token}`);

  assert.equal(statusResponse.body.status, 'failed');
  assert.equal(statusResponse.body.resultCode, 1032);
  assert.match(statusResponse.body.resultDesc, /cancelled/i);
});

test('refunds a paid future booking to the wallet and allows wallet payment for a replacement booking', async () => {
  const loginResponse = await request(app).post('/api/auth/login').send({ email: 'demo@ev.app', password: 'password123' });
  const token = loginResponse.body.token;
  const firstSlot = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const replacementSlot = new Date(Date.now() + 8 * 24 * 60 * 60 * 1000).toISOString();
  const bookingResponse = await request(app).post('/api/bookings').set('Authorization', `Bearer ${token}`).send({
    stationId: 'station-001', slotTime: firstSlot, vehicleType: 'Saloon Car', vehicleRegistration: 'KAA 001A'
  });
  const paymentResponse = await request(app).post('/api/payments').set('Authorization', `Bearer ${token}`).send({
    bookingId: bookingResponse.body.id, amount: 500, method: 'M-Pesa', phoneNumber: '0712345678', simulate: 'success'
  });
  const cancelResponse = await request(app).post(`/api/bookings/${bookingResponse.body.id}/cancel`).set('Authorization', `Bearer ${token}`);
  const replacementResponse = await request(app).post('/api/bookings').set('Authorization', `Bearer ${token}`).send({
    stationId: 'station-002', slotTime: replacementSlot, vehicleType: 'Saloon Car', vehicleRegistration: 'KAA 001A'
  });
  const walletPayment = await request(app).post('/api/payments').set('Authorization', `Bearer ${token}`).send({
    bookingId: replacementResponse.body.id, amount: 500, method: 'Wallet'
  });
  const walletResponse = await request(app).get('/api/wallet').set('Authorization', `Bearer ${token}`);

  assert.equal(paymentResponse.status, 201);
  assert.equal(cancelResponse.status, 200);
  assert.equal(cancelResponse.body.refundedAmount, 500);
  assert.equal(replacementResponse.status, 201);
  assert.equal(walletPayment.status, 201);
  assert.equal(walletResponse.body.balance, 0);
});

// Wallet top-up: an M-Pesa STK push credits the wallet once it settles, and the
// credit appears in the transaction history as a 'topup'.
test('tops up the wallet through the simulated M-Pesa flow', async () => {
  const loginResponse = await request(app).post('/api/auth/login').send({ email: 'demo@ev.app', password: 'password123' });
  const token = loginResponse.body.token;

  const beforeResponse = await request(app).get('/api/wallet').set('Authorization', `Bearer ${token}`);
  const startingBalance = beforeResponse.body.balance;

  const topUpResponse = await request(app).post('/api/wallet/topup').set('Authorization', `Bearer ${token}`).send({
    amount: 1000, phoneNumber: '0712345678', simulate: 'success', callbackDelayMs: 30
  });

  assert.equal(topUpResponse.status, 201);
  assert.match(topUpResponse.body.checkoutRequestId, /^ws_CO_/);

  await new Promise((resolve) => setTimeout(resolve, 120));

  const statusResponse = await request(app)
    .get(`/api/payments/${topUpResponse.body.checkoutRequestId}/status`)
    .set('Authorization', `Bearer ${token}`);
  const afterResponse = await request(app).get('/api/wallet').set('Authorization', `Bearer ${token}`);

  assert.equal(statusResponse.body.status, 'succeeded');
  assert.equal(afterResponse.body.balance, startingBalance + 1000);
  assert.ok(afterResponse.body.transactions.some((entry) => entry.type === 'topup' && entry.amount === 1000));
});

// Wallet top-up: a cancelled M-Pesa prompt leaves the balance unchanged.
test('does not credit the wallet when the top-up is cancelled', async () => {
  const loginResponse = await request(app).post('/api/auth/login').send({ email: 'demo@ev.app', password: 'password123' });
  const token = loginResponse.body.token;

  const beforeResponse = await request(app).get('/api/wallet').set('Authorization', `Bearer ${token}`);
  const startingBalance = beforeResponse.body.balance;

  await request(app).post('/api/wallet/topup').set('Authorization', `Bearer ${token}`).send({
    amount: 1000, phoneNumber: '0712345678', simulate: 'cancelled', callbackDelayMs: 30
  });

  await new Promise((resolve) => setTimeout(resolve, 120));

  const afterResponse = await request(app).get('/api/wallet').set('Authorization', `Bearer ${token}`);
  assert.equal(afterResponse.body.balance, startingBalance);
  assert.ok(!afterResponse.body.transactions.some((entry) => entry.type === 'topup'));
});

// Wallet withdrawal: topping up then withdrawing debits the balance and records
// an M-Pesa withdrawal transaction.
test('withdraws wallet funds to M-Pesa', async () => {
  const loginResponse = await request(app).post('/api/auth/login').send({ email: 'demo@ev.app', password: 'password123' });
  const token = loginResponse.body.token;

  const beforeResponse = await request(app).get('/api/wallet').set('Authorization', `Bearer ${token}`);
  const startingBalance = beforeResponse.body.balance;

  await request(app).post('/api/wallet/topup').set('Authorization', `Bearer ${token}`).send({
    amount: 2000, phoneNumber: '0712345678', simulate: 'success', callbackDelayMs: 20
  });
  await new Promise((resolve) => setTimeout(resolve, 100));

  const withdrawResponse = await request(app).post('/api/wallet/withdraw').set('Authorization', `Bearer ${token}`).send({
    amount: 800, phoneNumber: '0712345678'
  });
  const afterResponse = await request(app).get('/api/wallet').set('Authorization', `Bearer ${token}`);

  assert.equal(withdrawResponse.status, 201);
  assert.equal(withdrawResponse.body.status, 'succeeded');
  assert.match(withdrawResponse.body.mpesaReceiptNumber, /^Q[A-Z0-9]{9}$/);
  assert.equal(afterResponse.body.balance, startingBalance + 2000 - 800);
  assert.ok(afterResponse.body.transactions.some((entry) => entry.type === 'withdrawal' && entry.amount === -800));
});

// Wallet withdrawal: cannot withdraw more than the available balance.
test('rejects a withdrawal that exceeds the wallet balance', async () => {
  const loginResponse = await request(app).post('/api/auth/login').send({ email: 'demo@ev.app', password: 'password123' });
  const token = loginResponse.body.token;

  const walletResponse = await request(app).get('/api/wallet').set('Authorization', `Bearer ${token}`);
  const excessive = walletResponse.body.balance + 100000;

  const withdrawResponse = await request(app).post('/api/wallet/withdraw').set('Authorization', `Bearer ${token}`).send({
    amount: excessive, phoneNumber: '0712345678'
  });

  assert.equal(withdrawResponse.status, 409);
  assert.match(withdrawResponse.body.message, /not enough/i);
});
