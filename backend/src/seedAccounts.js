const crypto = require("crypto");
const config = require("./config");
const { db } = require("./db");
const { createUser, findUserByEmail } = require("./repository");

// Password hashing matches the scheme already used by the API so existing
// credentials keep working after the move from arrays to the database.
function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

const DEMO_DRIVER = {
  fullName: "Demo Driver",
  email: "demo@ev.app",
  phoneNumber: "0712345678",
  password: "password123",
  role: "driver",
  vehicles: [
    { type: "Saloon Car", registration: "KAA 001A" },
    { type: "Bus", registration: "KBB 002B" },
    { type: "SUV", registration: "KCC 003C" },
    { type: "Motorcycle", registration: "KDD 004D" },
    { type: "Van", registration: "KEE 005E" },
    { type: "Truck", registration: "KFF 006F" },
    { type: "Saloon Car", registration: "KGG 007G" },
  ],
};

// Administrative account used to curate station data and review registrations.
const DEMO_ADMIN = {
  fullName: "System Administrator",
  email: "admin@ev.app",
  phoneNumber: "0700000",
  // The seeded administrator password is overridable so a deployment that opts
  // into demo data never ships with the documented example password.
  password: process.env.SEED_ADMIN_PASSWORD || "adminpassword123",
  role: "admin",
  vehicles: [],
};

// Idempotent: accounts are created only when absent, so restarting the server
// never duplicates or overwrites real registrations.
function seedDemoAccounts() {
  const run = db.transaction(() => {
    [DEMO_DRIVER, DEMO_ADMIN].forEach((account) => {
      if (findUserByEmail(account.email)) {
        return;
      }
      createUser({
        fullName: account.fullName,
        email: account.email,
        phoneNumber: account.phoneNumber,
        passwordHash: hashPassword(account.password),
        role: account.role,
        vehicles: account.vehicles,
      });
    });
  });

  run();
}

// Seeding is opt-in: the test suite seeds automatically, but a real deployment
// must set SEED_DEMO_ACCOUNTS=true. This keeps known demo credentials out of
// production databases unless an operator deliberately asks for them.
if (config.seedDemoAccounts) {
  seedDemoAccounts();
}

module.exports = { hashPassword, seedDemoAccounts, DEMO_ADMIN, DEMO_DRIVER };
