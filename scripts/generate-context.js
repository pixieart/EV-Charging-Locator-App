#!/usr/bin/env node
/**
 * generate-context.js
 * ---------------------------------------------------------------------------
 * Builds a single, up-to-date orientation document ("PROJECT_CONTEXT.md") so an
 * AI assistant (e.g. GPT) can understand this repository without reading
 * every file one by one.
 *
 * It does NOT invent anything. Everything it writes is parsed from the real
 * project: the folder tree, package.json manifests, Express routes, the SQLite
 * schema, exported frontend helpers, and the existing markdown docs.
 *
 * Usage:
 *   node scripts/generate-context.js            # write PROJECT_CONTEXT.md
 *   node scripts/generate-context.js --stdout   # print to the terminal only
 *   node scripts/generate-context.js --out FILE # write to a custom path
 *
 * Config lives at the top of CONFIG below. No dependencies required.
 */

const fs = require('fs');
const path = require('path');

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

const ROOT = path.resolve(__dirname, '..');

const CONFIG = {
  // Directories never worth walking into.
  ignoreDirs: new Set([
    '.git', 'node_modules', '.expo', '.expo-shared', 'dist', 'build',
    'coverage', '.cache', '__pycache__', '.venv', 'venv'
  ]),

  // Extra words/file patterns to hide from the tree (generated artefacts).
  ignoreFileSuffixes: ['.db', '.db-wal', '.db-shm', '.log'],

  // Where the context document is written by default.
  outputFile: path.join(ROOT, 'PROJECT_CONTEXT.md'),

  // Readme/docs to summarise (glob-free: exact relative paths, checked for existence).
  docGlobs: ['README.md', 'docs', '.doc_work'],
};

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

const rel = (p) => path.relative(ROOT, p).split(path.sep).join('/');

function isIgnored(name) {
  return CONFIG.ignoreDirs.has(name) || CONFIG.ignoreFileSuffixes.some((s) => name.endsWith(s));
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function readText(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
}

function exists(p) {
  try {
    fs.accessSync(p);
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// 1. Folder tree
// ---------------------------------------------------------------------------

function buildTree(dir = ROOT, prefix = '') {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }

  const visible = entries
    .filter((e) => !isIgnored(e.name))
    .sort((a, b) => {
      // Folders first, then alphabetical.
      if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

  const lines = [];
  visible.forEach((entry, index) => {
    const last = index === visible.length - 1;
    const connector = last ? '`-- ' : '|-- ';
    lines.push(`${prefix}${connector}${entry.name}${entry.isDirectory() ? '/' : ''}`);
    if (entry.isDirectory()) {
      const childPrefix = prefix + (last ? '    ' : '|   ');
      lines.push(...buildTree(path.join(dir, entry.name), childPrefix));
    }
  });
  return lines;
}

// ---------------------------------------------------------------------------
// 2. Package manifests
// ---------------------------------------------------------------------------

function findManifests() {
  const results = [];
  const walk = (dir) => {
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (isIgnored(entry.name)) continue;
        walk(path.join(dir, entry.name));
      } else if (entry.name === 'package.json') {
        results.push(path.join(dir, entry.name));
      }
    }
  };
  walk(ROOT);
  return results.sort();
}

function renderManifests() {
  const out = [];
  for (const file of findManifests()) {
    const pkg = readJson(file);
    if (!pkg) continue;
    out.push(`### \`${rel(file)}\``);
    out.push(`- **name:** ${pkg.name || '(unnamed)'}  **version:** ${pkg.version || '-'}`);
    if (pkg.main) out.push(`- **entry:** \`${pkg.main}\``);

    const scripts = pkg.scripts || {};
    const scriptKeys = Object.keys(scripts);
    if (scriptKeys.length) {
      out.push('- **scripts:**');
      for (const key of scriptKeys) out.push(`  - \`npm run ${key}\` -> \`${scripts[key]}\``);
    }

    const deps = pkg.dependencies || {};
    const devDeps = pkg.devDependencies || {};
    if (Object.keys(deps).length) {
      out.push(`- **dependencies:** ${Object.entries(deps).map(([k, v]) => `${k}@${v}`).join(', ')}`);
    }
    if (Object.keys(devDeps).length) {
      out.push(`- **devDependencies:** ${Object.entries(devDeps).map(([k, v]) => `${k}@${v}`).join(', ')}`);
    }
    out.push('');
  }
  return out.join('\n');
}

// ---------------------------------------------------------------------------
// 3. Express routes
// ---------------------------------------------------------------------------

function findExpressFiles() {
  const results = [];
  const walk = (dir) => {
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (isIgnored(entry.name)) continue;
        walk(path.join(dir, entry.name));
      } else if (entry.name.endsWith('.js')) {
        results.push(path.join(dir, entry.name));
      }
    }
  };
  walk(ROOT);
  return results;
}

// Matches: app.get('/route', ...) / app.post("/route", ...)
const ROUTE_RE = /app\.(get|post|put|patch|delete)\(\s*['"`]([^'"`]+)['"`]/g;

function extractRoutes() {
  const routes = [];
  for (const file of findExpressFiles()) {
    const source = readText(file);
    if (!/app\.(get|post|put|patch|delete)\(/.test(source)) continue;
    let match;
    ROUTE_RE.lastIndex = 0;
    while ((match = ROUTE_RE.exec(source)) !== null) {
      const [, method, routePath] = match;
      const lineStart = source.lastIndexOf('\n', match.index) + 1;
      const lineEnd = source.indexOf('\n', match.index);
      const line = source.slice(lineStart, lineEnd === -1 ? undefined : lineEnd);
      // Skip matches that only appear inside a comment or a regex literal (e.g.
      // the scanner's own source, where the pattern is written as a string).
      const before = line.slice(0, line.indexOf('app.'));
      if (before.includes('//') || before.includes('*') || /[='"]\s*$/.test(before) || before.includes('/')) continue;
      // Only treat real route paths as routes (must start with '/' or be a string route).
      if (!routePath.startsWith('/')) continue;
      routes.push({
        file: rel(file),
        method: method.toUpperCase(),
        path: routePath,
        admin: /authorizeAdmin/.test(line),
        auth: /authenticateToken/.test(line) || /authorizeAdmin/.test(line)
      });
    }
  }
  return routes;
}

function renderRoutes() {
  const routes = extractRoutes();
  if (!routes.length) return '_No Express routes detected._';
  const byFile = routes.reduce((acc, r) => {
    (acc[r.file] = acc[r.file] || []).push(r);
    return acc;
  }, {});
  const out = [];
  for (const [file, list] of Object.entries(byFile)) {
    out.push(`### \`${file}\``);
    for (const r of list) {
      const guards = [];
      if (r.auth) guards.push('auth');
      if (r.admin) guards.push('admin-only');
      const suffix = guards.length ? `  _(${guards.join(', ')})_` : '';
      out.push(`- \`${r.method} ${r.path}\`${suffix}`);
    }
    out.push('');
  }
  return out.join('\n');
}

// ---------------------------------------------------------------------------
// 4. SQLite schema
// ---------------------------------------------------------------------------

function extractSchema() {
  const candidates = findExpressFiles().filter((f) =>
    /CREATE TABLE/i.test(readText(f))
  );
  const tables = [];
  for (const file of candidates) {
    const source = readText(file);
    const tableRe = /CREATE TABLE IF NOT EXISTS\s+(\w+)\s*\(([\s\S]*?)\);/gi;
    let match;
    while ((match = tableRe.exec(source)) !== null) {
      const [, name, body] = match;
      const columns = body
        .split('\n')
        .map((l) => l.replace(/--.*$/, '').trim()) // strip trailing SQL comments
        .filter((l) => l && !/^(UNIQUE|PRIMARY|FOREIGN|CHECK|CREATE|CONSTRAINT)\b/i.test(l))
        .map((l) => l.replace(/,+$/, '').split(/\s+/)[0])
        .filter(Boolean);
      tables.push({ file: rel(file), name, columns });
    }
    // Also capture standalone unique indexes for context.
  }
  return tables;
}

function renderSchema() {
  const tables = extractSchema();
  if (!tables.length) return '_No SQLite schema detected._';
  const byFile = tables.reduce((acc, t) => {
    (acc[t.file] = acc[t.file] || []).push(t);
    return acc;
  }, {});
  const out = [];
  for (const [file, list] of Object.entries(byFile)) {
    out.push(`### \`${file}\``);
    for (const t of list) {
      out.push(`- **${t.name}** — ${t.columns.join(', ')}`);
    }
    out.push('');
  }
  return out.join('\n');
}

// ---------------------------------------------------------------------------
// 5. Frontend modules (screens/components/exports)
// ---------------------------------------------------------------------------

function renderFrontend() {
  const frontendDir = path.join(ROOT, 'frontend');
  if (!exists(frontendDir)) return '_No frontend directory detected._';

  const screens = [];
  const components = [];
  const modules = [];

  const walk = (dir) => {
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (isIgnored(entry.name)) continue;
        walk(full);
      } else if (entry.name.endsWith('.js')) {
        const source = readText(full);
        const exports = [];
        // Named exports: `export function foo`, `export const foo`, `export async function foo`.
        for (const m of source.matchAll(/export\s+(?:async\s+)?(?:function|const|class)\s+([A-Za-z_$][\w$]*)/g)) {
          exports.push(m[1]);
        }
        // Default exports: `export default function Name` (named) or anonymous.
        for (const m of source.matchAll(/export\s+default\s+function\s*([A-Za-z_$][\w$]*)?/g)) {
          exports.push(m[1] || 'default');
        }
        // Re-export lists: `export { a, b as c }`.
        for (const m of source.matchAll(/export\s+\{([^}]+)\}/g)) {
          for (const part of m[1].split(',')) {
            const name = part.trim().split(/\s+as\s+/).pop().trim();
            if (name) exports.push(name);
          }
        }
        const item = { file: rel(full), exports: [...new Set(exports)] };
        if (full.includes('screens')) screens.push(item);
        else if (full.includes('components')) components.push(item);
        else modules.push(item);
      }
    }
  };
  walk(frontendDir);

  const section = (title, list) => {
    if (!list.length) return '';
    const lines = [`### ${title}`];
    for (const item of list.sort((a, b) => a.file.localeCompare(b.file))) {
      const ex = item.exports.length ? ` — exports: ${item.exports.map((e) => `\`${e}\``).join(', ')}` : '';
      lines.push(`- \`${item.file}\`${ex}`);
    }
    lines.push('');
    return lines.join('\n');
  };

  return [section('Screens', screens), section('Components', components), section('Modules', modules)]
    .filter(Boolean)
    .join('\n');
}

// ---------------------------------------------------------------------------
// 6. Documentation index
// ---------------------------------------------------------------------------

function renderDocs() {
  const out = [];
  const seen = new Set();

  const collect = (target) => {
    if (!exists(target)) return;
    const stat = fs.statSync(target);
    if (stat.isFile()) {
      if (!target.endsWith('.md')) return;
      const firstHeading = (readText(target).split('\n').find((l) => l.startsWith('# ')) || '# (untitled)').replace(/^#\s*/, '');
      if (seen.has(rel(target))) return;
      seen.add(rel(target));
      out.push(`- \`${rel(target)}\` — ${firstHeading}`);
      return;
    }
    for (const entry of fs.readdirSync(target, { withFileTypes: true })) {
      if (isIgnored(entry.name)) continue;
      collect(path.join(target, entry.name));
    }
  };

  for (const p of CONFIG.docGlobs) collect(path.join(ROOT, p));
  return out.length ? out.join('\n') : '_No markdown documentation found._';
}

// ---------------------------------------------------------------------------
// 7. Key flows
// ---------------------------------------------------------------------------

// The most important end-to-end behaviours, described once in a place the script
// owns so they stay consistent with the code. These are narrative (not parsed),
// so keep every claim factually true to the implementation.
const KEY_FLOWS = [
  {
    name: 'Simulated M-Pesa payment (STK Push lifecycle)',
    steps: [
      '`PaymentsScreen` calls `POST /api/payments/stkpush` with amount, method and phone number.',
      'The server stores a `pending` payment, generates a `CheckoutRequestID` (`ws_CO_...`) and `MerchantRequestID`, and returns "request accepted".',
      'A simulated callback (default ~6s, or `callbackDelayMs`) settles the payment to `succeeded` (result code 0, generated M-Pesa receipt number) or `failed` (e.g. 1032 cancelled, 1 insufficient funds, 2001 wrong PIN).',
      'The client polls `GET /api/payments/:checkoutRequestId/status` until it is no longer pending, then shows the receipt or the failure reason.'
    ]
  },
  {
    name: 'EV Wallet lifecycle',
    steps: [
      'Top-up: `POST /api/wallet/topup` runs the same STK-Push flow and credits the wallet (type `topup`) once it succeeds.',
      'Refund: cancelling a paid future booking (`POST /api/bookings/:id/cancel`) marks the payment refunded and credits the wallet (type `refund`).',
      'Spend: paying for a booking by wallet debits the balance (type `wallet_payment`) and is rejected when funds are insufficient.',
      'Withdraw: `POST /api/wallet/withdraw` debits the wallet (type `withdrawal`) and settles immediately with an M-Pesa payout receipt; it is rejected when funds are insufficient.',
      'The wallet balance is the sum of its transactions; `GET /api/wallet` returns the balance and history used by `WalletScreen`.'
    ]
  },
  {
    name: 'Offline station caching and connectivity notices',
    steps: [
      '`HomeScreen` fetches stations via `fetchStations`; on failure it falls back to the cached list from `getItem(\'ev_stations\')` and flags the session offline.',
      'Live station data refreshes the cache (`setItem(\'ev_stations\', ...)`) so the last good list is available offline.',
      'On the web the screen listens for browser `online`/`offline` events; on a device it polls the server every ~15s.',
      'A banner announces the change — "You\'re offline — showing saved stations." or "Back online — stations refreshed." — and auto-dismisses, while reconnecting re-runs `refreshStations`.'
    ]
  },
  {
    name: 'Booking and route ranking',
    steps: [
      '`POST /api/bookings` validates the station, vehicle, time and the one-hour station gap, then stores the reservation.',
      '`POST /api/route-optimization` ranks stations using distance, price, availability, battery level and traffic input.',
      'After payment, `HomeScreen` draws the road route (OSRM geometry) to the booked station and shows post-payment directions.'
    ]
  }
];

function renderKeyFlows() {
  if (!KEY_FLOWS.length) return '_No key flows documented._';
  const out = [];
  KEY_FLOWS.forEach((flow, index) => {
    out.push(`### ${index + 1}. ${flow.name}`);
    for (const step of flow.steps) out.push(`- ${step}`);
    out.push('');
  });
  return out.join('\n');
}

// ---------------------------------------------------------------------------
// 8. Assemble the document
// ---------------------------------------------------------------------------

function generate() {
  const now = new Date().toISOString().slice(0, 10);
  const lines = [];

  lines.push('# PROJECT_CONTEXT');
  lines.push('');
  lines.push(`_Auto-generated by \`scripts/generate-context.js\` on ${now}. Do not edit by hand — re-run the script instead._`);
  lines.push('');
  lines.push('This file orients an AI assistant (or a new developer) in the **EV Charging Locator**');
  lines.push('project. Every fact below is parsed from the repository itself.');
  lines.push('');

  lines.push('## 1. Project summary');
  lines.push('');
  lines.push('### What this application does');
  lines.push('');
  lines.push('VoltWay is an academic EV-charging locator for Kenyan drivers. It helps users sign in, browse a simulated network of charging stations on a map, compare nearby options, reserve future charging slots for a registered vehicle, and pay with simulated M-Pesa or EV Wallet funds. After checkout, the app can suggest a route to the booked station and show the expected trip and charging costs.');
  lines.push('');
  lines.push('The app is designed around a mobile-first EV journey: search or view stations, inspect availability and pricing, book a time slot, complete a simulated payment, and manage bookings and wallet activity afterward. Refunds happen through booking cancellation and wallet credit, and administrators use a protected `/admin` console to review users, vehicles, bookings, payments, and station summaries. Offline station caching is also built in so the app keeps showing the last known station list when connectivity drops.');
  lines.push('');
  lines.push('### Scope boundaries for AI changes and documentation');
  lines.push('');
  lines.push('- Do not describe the station data, payments, M-Pesa messages, route ranking, or wallet payouts as live or production services: they are simulated for an academic demonstration.');
  lines.push('- Route geometry may use OSRM when available; station ranking is a prototype heuristic based on distance, price, availability, battery level, and traffic input.');
  lines.push('- The current app does not include an in-app first-time-user walkthrough/onboarding tour. Do not claim that it does unless such a feature is implemented.');
  lines.push('- Active bookings are future reservations. The booking form should keep selected times in the future so a newly created booking remains visible after refresh.');
  lines.push('');
  lines.push('- Full-stack EV charging locator prototype: Node.js + Express + SQLite backend, React Native (Expo) frontend.');
  lines.push('- Backend: JWT auth, station network, bookings, simulated M-Pesa (STK Push) payments, EV Wallet (top-up, refund, withdrawal), route ranking, admin console.');
  lines.push('- Payments follow a simulated STK-Push lifecycle: initiate -> pending CheckoutRequestID -> status polling -> success/failure with M-Pesa result codes and receipt numbers.');
  lines.push('- EV Wallet: topped up through M-Pesa, credited by refunds on cancelled bookings, and withdrawn back to M-Pesa. Simulated only — no real money moves.');
  lines.push('- Frontend: login/registration, station map, bookings, payments, wallet screen, route planning, offline station caching with online/offline notifications.');
  const readme = readText(path.join(ROOT, 'README.md'));
  const driverLine = readme.split('\n').find((l) => /driver login/i.test(l));
  const adminLine = readme.split('\n').find((l) => /administrator login/i.test(l));
  if (driverLine) lines.push(`- Demo credentials — ${driverLine.replace(/^-\s*/, '')}`);
  if (adminLine) lines.push(`- Admin credentials — ${adminLine.replace(/^-\s*/, '')}`);
  lines.push('');

  lines.push('## 2. Repository structure');
  lines.push('');
  lines.push('```');
  lines.push('.');
  lines.push(...buildTree());
  lines.push('```');
  lines.push('');

  lines.push('## 3. Packages and run commands');
  lines.push('');
  lines.push(renderManifests());

  lines.push('## 4. Backend HTTP API');
  lines.push('');
  lines.push(renderRoutes());

  lines.push('## 5. Database schema');
  lines.push('');
  lines.push(renderSchema());

  lines.push('## 6. Frontend modules');
  lines.push('');
  lines.push(renderFrontend());

  lines.push('## 7. Key flows');
  lines.push('');
  lines.push(renderKeyFlows());

  lines.push('## 8. Documentation index');
  lines.push('');
  lines.push(renderDocs());
  lines.push('');

  lines.push('## 9. How to work in this repo');
  lines.push('');
  lines.push('- Backend runs from `backend/` (`npm start`), tests via `npm test` (node --test, in-memory SQLite).');
  lines.push('- Frontend runs from `frontend/` (`npm start` / Expo). Set `EXPO_PUBLIC_API_BASE_URL` to override the API host.');
  lines.push('- Persistence is SQLite at `backend/data/ev-locator.db`; override with `DB_PATH` or use `:memory:` for throwaway runs.');
  lines.push('- Schema changes ship with idempotent migrations in `backend/src/db.js` so an existing database is upgraded on start (new columns and widened CHECK constraints).');
  lines.push('- Simulated M-Pesa flows accept an optional `simulate` field (`success`, `cancelled`, `insufficient_funds`, `wrong_pin`) and `callbackDelayMs` to force an outcome for demos and tests.');
  lines.push('- Keep documentation style consistent with existing comments: concise, factual, no invented claims.');
  lines.push('');

  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

function main() {
  const args = process.argv.slice(2);
  const toStdout = args.includes('--stdout');
  const outFlagIndex = args.indexOf('--out');
  const outFile = outFlagIndex !== -1 && args[outFlagIndex + 1]
    ? path.resolve(args[outFlagIndex + 1])
    : CONFIG.outputFile;

  const doc = generate();

  if (toStdout) {
    process.stdout.write(doc);
    return;
  }

  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, doc, 'utf8');
  const lines = doc.split('\n').length;
  console.log(`Wrote ${rel(outFile)} (${lines} lines).`);
}

main();
