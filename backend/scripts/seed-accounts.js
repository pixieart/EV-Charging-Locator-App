#!/usr/bin/env node
// Creates the demo accounts in the current database, if they are missing.
//
//   npm run db:seed
//
// Use this when the server is already running with SEED_DEMO_ACCOUNTS unset, or
// when a database predates the opt-in seeding change and has no admin account.
// Seeding is idempotent: existing accounts are left untouched, so this never
// resets a password or overwrites real registrations.

process.env.NODE_ENV = process.env.NODE_ENV || 'development';

if (process.env.NODE_ENV === 'production') {
  console.error('\n  Refusing to run: NODE_ENV is "production".');
  console.error('  This seeds known demo credentials and is for local development only.\n');
  process.exit(1);
}

const config = require('../src/config');
const { db } = require('../src/db');
const repository = require('../src/repository');
const { seedDemoAccounts } = require('../src/seedAccounts');

const ADMIN_EMAIL = 'admin@ev.app';
const DRIVER_EMAIL = 'demo@ev.app';

// Report what exists before seeding, so the effect is visible.
const before = {
  admin: Boolean(repository.findUserByEmail(ADMIN_EMAIL)),
  driver: Boolean(repository.findUserByEmail(DRIVER_EMAIL))
};

seedDemoAccounts();

const after = {
  admin: Boolean(repository.findUserByEmail(ADMIN_EMAIL)),
  driver: Boolean(repository.findUserByEmail(DRIVER_EMAIL))
};

console.log('\nDemo accounts');
console.log('  ' + '-'.repeat(50));
[['administrator', ADMIN_EMAIL, 'admin'], ['driver', DRIVER_EMAIL, 'driver']].forEach(([label, email, key]) => {
  const existed = before[key];
  const exists = after[key];
  const action = existed ? 'already present' : exists ? 'created' : 'FAILED';
  console.log(`  ${label.padEnd(15)} ${email.padEnd(18)} ${action}`);
});

console.log('');
if (!before.admin && after.admin) {
  console.log('  The administrator account was created just now.');
  console.log(`  Password: ${process.env.SEED_ADMIN_PASSWORD || 'adminpassword123'}`);
} else if (before.admin) {
  console.log('  The administrator account already existed. Its password was NOT changed.');
  console.log('  To reset it, delete the account and re-run this script.');
}

const admin = repository.findUserByEmail(ADMIN_EMAIL);
if (admin && admin.role !== 'admin') {
  console.log('');
  console.log(`  WARNING: ${ADMIN_EMAIL} exists but its role is "${admin.role}".`);
  console.log('  Administrator access requires role = "admin".');
}

console.log('');
console.log(`  Database: ${config.dataDir}${require('path').sep}ev-locator.db`);
console.log(`  Admin console: http://localhost:${config.port}/admin`);
console.log('');

db.close();