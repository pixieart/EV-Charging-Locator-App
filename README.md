# EV Charging Locator App

## Overview
This workspace contains a full-stack EV charging locator prototype with:
- A Node.js + Express backend with JWT authentication, booking, payments, and route suggestions
- A React Native frontend with login, station map, bookings, payments, and route planning screens
- Offline-first station caching for mobile use

## Backend
- Install dependencies: `cd backend && npm install`
- Run API: `cd backend && node server.js`
- Run tests: `cd backend && npm test`

## Frontend
- Install dependencies: `cd frontend && npm install`
- Start Expo: `cd frontend && npx expo start`

## Notes
- The demo uses a simulated station dataset and a demo login account.
- Login credentials: `demo@ev.app` / `password123`
- The mobile app targets the backend at `http://10.0.2.2:3000` for Android emulator access.
