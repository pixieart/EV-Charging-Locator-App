#!/usr/bin/env node
// Development server launcher.
//
//   npm run dev
//
// Why this exists: demo accounts are opt-in (SEED_DEMO_ACCOUNTS), so that a
// production database never ships with a known administrator password. The
// consequence is that a plain `npm start` locally creates no admin account, and
// the admin console at /admin then refuses every sign-in with a bare 401 that
// gives no hint as to why.
//
// This script runs the same server with demo data enabled and reports the
// credentials, so local development is one command with no guessing.
//
// It is NOT for production. It sets NODE_ENV=development and refuses to run when
// NODE_ENV=production, so it cannot be used to seed a live database by accident.

const path = require('path');

// --- Guard -------------------------------------------------------------------
// Refuse to run against a production configuration. Someone reaching for `dev`
// on a production box is almost certainly making a mistake, and the cost of that
// mistake is a known admin password on a live system.
if (process.env.NODE_ENV === 'production') {
  console.error('\n  Refusing to run: NODE_ENV is "production".');
  console.error('  This script seeds known demo credentials and is for local development only.');
  console.error('  Use `npm start` for a production run.\n');
  process.exit(1);
}

// --- Development defaults ----------------------------------------------------
// Set before anything requires config.js, which reads the environment once at
// load time. Anything already set in the shell or in backend/.env wins, so a
// developer can still override these.
process.env.NODE_ENV = process.env.NODE_ENV || 'development';
process.env.SEED_DEMO_ACCOUNTS = process.env.SEED_DEMO_ACCOUNTS || 'true';
process.env.LOG_LEVEL = process.env.LOG_LEVEL || 'info';

// Local development should not require the operator to invent secrets. config.js
// already falls back to clearly-labelled development values and prints a warning
// when they are in use, so nothing is set here.

// Paths are relative to this file, which lives in backend/scripts, so every
// application module is reached through '../src/...'.
const config = require('../src/config');

// --- Report ------------------------------------------------------------------
// Print what this instance will do before it starts, so the behaviour is visible
// rather than implied.
const ADMIN_EMAIL = 'admin@ev.app';
const DRIVER_EMAIL = 'demo@ev.app';
const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD || 'adminpassword123';
const DRIVER_PASSWORD = 'password123';

console.log('');
console.log('  EV Charging Locator — development server');
console.log('  ' + '-'.repeat(52));
console.log(`  environment      : ${config.NODE_ENV}`);
console.log(`  port             : ${config.port}`);
console.log(`  database         : ${config.dataDir}${path.sep}ev-locator.db`);
console.log(`  demo accounts    : ${config.seedDemoAccounts ? 'seeded' : 'NOT seeded'}`);
console.log(`  rate limiting    : ${config.rateLimit.enabled ? 'enabled' : 'disabled'}`);
console.log('');
console.log('  Sign-in credentials');
console.log(`    driver         : ${DRIVER_EMAIL} / ${DRIVER_PASSWORD}`);
console.log(`    administrator  : ${ADMIN_EMAIL} / ${ADMIN_PASSWORD}`);
console.log('');
console.log(`  Admin console    : http://localhost:${config.port}/admin`);
console.log('');

if (process.env.SEED_ADMIN_PASSWORD) {
  console.log('  Note: the administrator password above comes from SEED_ADMIN_PASSWORD.');
  console.log('');
}

// --- Verify the seed actually happened ---------------------------------------
// Seeding is idempotent and skips accounts that already exist, so the only way to
// know the console will work is to look. Reporting this up front turns a
// confusing 401 into an obvious message.
function verifyAccounts() {
  const repository = require('../src/repository');
  const admin = repository.findUserByEmail(ADMIN_EMAIL);
  const driver = repository.findUserByEmail(DRIVER_EMAIL);

  const problems = [];
  if (!admin) problems.push(`the administrator account ${ADMIN_EMAIL} was not created`);
  if (admin && admin.role !== 'admin') problems.push(`${ADMIN_EMAIL} exists but its role is "${admin.role}", not "admin"`);
  if (!driver) problems.push(`the demo driver account ${DRIVER_EMAIL} was not created`);

  if (problems.length > 0) {
    console.error('  WARNING: demo accounts are incomplete:');
    problems.forEach((problem) => console.error(`    - ${problem}`));
    console.error('');
    console.error('  The server will still start, but /admin sign-in will fail.');
    console.error('  Check SEED_DEMO_ACCOUNTS and the database path above.');
    console.error('');
  } else {
    console.log(`  Verified: both demo accounts exist (admin role: ${admin.role}).`);
    console.log('');
  }
}

// db.js runs the seeding at require time, so requiring it here is what performs
// the seed. The check then reads back what was written.
try {
  require('../src/db');
  verifyAccounts();
} catch (error) {
  console.error(`  Could not prepare the database: ${error.message}`);
  process.exit(1);
}

// --- Start -------------------------------------------------------------------
// Hand off to the normal server entry point, so development and production share
// one code path for startup, the sweeper, and graceful shutdown.
require('../server');