#!/usr/bin/env node
// Database backup and restore utility.
//
// SQLite is a single file, so "backup" could be a file copy — but copying a live
// database can capture a half-written WAL and produce a corrupt snapshot. This
// script uses SQLite's online backup API instead, which takes a consistent
// snapshot while the server keeps running.
//
//   node scripts/backup.js backup  [--out <file>]
//   node scripts/backup.js restore --from <file> [--force]
//   node scripts/backup.js list
//
// Exit codes: 0 success, 1 failure.

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) {
        args[key] = next;
        i += 1;
      } else {
        args[key] = true;
      }
    } else {
      args._.push(token);
    }
  }
  return args;
}

// Resolve the live database path the same way the server does.
function resolveDatabasePath() {
  if (process.env.DB_PATH) return process.env.DB_PATH;
  const dataDir = process.env.DB_DATA_DIR || path.join(__dirname, '..', 'data');
  return path.join(dataDir, 'ev-locator.db');
}

function timestamp() {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

function ensureNotInMemory(databasePath) {
  if (databasePath === ':memory:') {
    console.error('Refusing to operate on an in-memory database.');
    process.exit(1);
  }
}

// Copy the live database into a consistent snapshot file.
function backup({ out }) {
  const databasePath = resolveDatabasePath();
  ensureNotInMemory(databasePath);

  if (!fs.existsSync(databasePath)) {
    console.error(`Database not found at ${databasePath}`);
    process.exit(1);
  }

  const backupDir = path.join(path.dirname(databasePath), 'backups');
  fs.mkdirSync(backupDir, { recursive: true });
  const target = out
    ? path.resolve(out)
    : path.join(backupDir, `ev-locator-${timestamp()}.db`);

  const db = new Database(databasePath, { readonly: true });

  // The online backup API produces a transactionally consistent copy. The
  // connection must stay open until the promise settles, so close it in the
  // callbacks rather than in a `finally` (which would run too early).
  db.backup(target)
    .then(() => {
      const sizeKb = Math.round(fs.statSync(target).size / 1024);
      console.log(`Backup written: ${target} (${sizeKb} KB)`);
      db.close();
    })
    .catch((error) => {
      console.error(`Backup failed: ${error.message}`);
      try { db.close(); } catch { /* already closed */ }
      process.exit(1);
    });
}

// Replace the live database with a snapshot. Guarded by --force because it
// destroys current data.
function restore({ from, force }) {
  const databasePath = resolveDatabasePath();
  ensureNotInMemory(databasePath);

  if (!from) {
    console.error('restore requires --from <file>');
    process.exit(1);
  }
  const source = path.resolve(from);
  if (!fs.existsSync(source)) {
    console.error(`Backup file not found: ${source}`);
    process.exit(1);
  }
  if (!force) {
    console.error('restore overwrites the live database. Re-run with --force to confirm.');
    process.exit(1);
  }

  // Move the current database aside rather than deleting it, so a bad restore
  // can be undone.
  if (fs.existsSync(databasePath)) {
    const safety = `${databasePath}.pre-restore-${timestamp()}`;
    fs.copyFileSync(databasePath, safety);
    console.log(`Current database saved to ${safety}`);
  }

  // The WAL sidecars belong to the old database; remove them so the restored
  // file is read cleanly.
  [`${databasePath}-wal`, `${databasePath}-shm`].forEach((sidecar) => {
    if (fs.existsSync(sidecar)) fs.unlinkSync(sidecar);
  });

  fs.copyFileSync(source, databasePath);
  console.log(`Restored ${source} -> ${databasePath}`);

  // Verify the restored file actually opens and has the expected tables.
  const db = new Database(databasePath, { readonly: true });
  try {
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all();
    console.log(`Verified: ${tables.length} tables present (${tables.map((t) => t.name).join(', ')})`);
  } finally {
    db.close();
  }
}

function list() {
  const databasePath = resolveDatabasePath();
  ensureNotInMemory(databasePath);
  const backupDir = path.join(path.dirname(databasePath), 'backups');

  if (!fs.existsSync(backupDir)) {
    console.log('No backups directory yet.');
    return;
  }

  const files = fs.readdirSync(backupDir)
    .filter((name) => name.endsWith('.db'))
    .map((name) => {
      const full = path.join(backupDir, name);
      return { name, sizeKb: Math.round(fs.statSync(full).size / 1024), mtime: fs.statSync(full).mtime };
    })
    .sort((a, b) => b.mtime - a.mtime);

  if (files.length === 0) {
    console.log('No backups found.');
    return;
  }
  files.forEach((file) => {
    console.log(`${file.mtime.toISOString()}  ${String(file.sizeKb).padStart(8)} KB  ${file.name}`);
  });
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const command = args._[0];

  switch (command) {
    case 'backup':
      backup({ out: args.out });
      break;
    case 'restore':
      restore({ from: args.from, force: Boolean(args.force) });
      break;
    case 'list':
      list();
      break;
    default:
      console.log('Usage:');
      console.log('  node scripts/backup.js backup  [--out <file>]');
      console.log('  node scripts/backup.js restore --from <file> --force');
      console.log('  node scripts/backup.js list');
      process.exit(command ? 1 : 0);
  }
}

main();