#!/usr/bin/env node
// Import real charging-station data from OpenStreetMap.
//
//   node scripts/import-stations.js --dry-run          # preview, writes nothing
//   node scripts/import-stations.js --bbox kenya       # import within Kenya
//   node scripts/import-stations.js --bbox "lat1,lon1,lat2,lon2"
//   node scripts/import-stations.js --file dump.json   # import from a saved Overpass response
//
// Why OpenStreetMap: charging stations are tagged `amenity=charging_station` and
// published under the ODbL, which permits commercial use provided the data is
// attributed and any derived database is shared alike. We therefore record the
// licence and an attribution string on every imported row.
//
// What this does NOT provide: live occupancy. OSM records `capacity` (how many
// bays exist), never how many are free. Imported rows are stored with
// available_slots mirroring capacity and data_class = 'real'; the app must
// present that as capacity, not as live availability.
//
// Imported rows are keyed on (source, source_ref) so re-running updates stations
// in place instead of duplicating them. Simulated demo stations are never touched.

const fs = require('fs');
const path = require('path');

const OVERPASS_URL = process.env.OVERPASS_URL || 'https://overpass-api.de/api/interpreter';

// Bounding boxes: south, west, north, east. Kenya's national extent, plus the
// main urban areas where chargers actually exist.
const BBOXES = {
  kenya: '-4.9,33.9,5.5,41.9',
  nairobi: '-1.45,36.6,-1.15,37.0',
  mombasa: '-4.15,39.55,-3.95,39.80',
  kisumu: '-0.20,34.65,0.05,34.90',
  nakuru: '-0.40,36.00,-0.20,36.20',
  eldoret: '0.40,35.15,0.62,35.40'
};

const LICENCE = 'ODbL-1.0';
const ATTRIBUTION = '© OpenStreetMap contributors, ODbL 1.0 (https://www.openstreetmap.org/copyright)';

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

function resolveBbox(value) {
  if (!value || value === true) return BBOXES.kenya;
  if (BBOXES[value]) return BBOXES[value];
  if (/^-?\d+(\.\d+)?(,-?\d+(\.\d+)?){3}$/.test(value)) return value;
  throw new Error(`Unknown bbox "${value}". Use one of ${Object.keys(BBOXES).join(', ')} or "s,w,n,e".`);
}

// Build the Overpass QL query. `out center tags meta` returns a representative
// point for ways and relations, plus the OSM metadata (timestamp, version, user)
// that tells a reviewer how current a record is.
//
// The order of the `out` modifiers matters: `meta` must come AFTER `tags`.
// Written as `out center meta tags` Overpass silently returns no metadata at all,
// which is why staleness data was missing from the first import.
function buildQuery(bbox) {
  return `[out:json][timeout:180];
(
  node["amenity"="charging_station"](${bbox});
  way["amenity"="charging_station"](${bbox});
  relation["amenity"="charging_station"](${bbox});
);
out center tags meta;`;
}

// Overpass mirrors, attempted in order. The public instances are shared,
// rate-limited, and occasionally serve stale data or return 429/504 under load,
// so a single endpoint is not reliable enough for an import that may be the only
// source of real station data.
const OVERPASS_MIRRORS = OVERPASS_URL
  ? [OVERPASS_URL]
  : [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
    'https://overpass.private.coffee/api/interpreter'
  ];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function queryOneMirror(url, query) {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      // Overpass asks clients to identify themselves.
      'User-Agent': 'ev-charging-locator-importer/1.0 (academic project)'
    },
    body: `data=${encodeURIComponent(query)}`
  });

  if (response.status === 429 || response.status === 504 || response.status >= 500) {
    const error = new Error(`${url} returned ${response.status}`);
    error.retryable = true;
    throw error;
  }
  if (!response.ok) {
    throw new Error(`${url} returned ${response.status}`);
  }
  return response.json();
}

// Try each mirror a few times before giving up, with a short backoff. A busy
// public instance usually recovers within seconds.
async function fetchFromOverpass(bbox) {
  const query = buildQuery(bbox);
  const attemptsPerMirror = 3;
  const failures = [];

  for (let attempt = 1; attempt <= attemptsPerMirror; attempt += 1) {
    for (const url of OVERPASS_MIRRORS) {
      try {
        const payload = await queryOneMirror(url, query);
        if (failures.length > 0) {
          console.log(`Succeeded after ${failures.length} failed attempt(s).`);
        }
        return payload;
      } catch (error) {
        failures.push(`${url} (attempt ${attempt}): ${error.message}`);
        console.log(`  ${error.message}${error.retryable ? ' — retrying' : ''}`);
      }
    }
    if (attempt < attemptsPerMirror) await sleep(attempt * 2000);
  }

  throw new Error(
    'All Overpass mirrors failed. The public instances are heavily rate limited.\n'
    + 'Try again later, or save a response and import it with --file.\n\n'
    + failures.map((line) => `  - ${line}`).join('\n')
  );
}

// Map OSM socket tags to the connector vocabulary used by the app.
const SOCKET_MAP = [
  ['socket:type2_combo', 'CCS'],
  ['socket:type2_cable', 'Type 2'],
  ['socket:type2', 'Type 2'],
  ['socket:type1_combo', 'CCS'],
  ['socket:type1', 'Type 1'],
  ['socket:chademo', 'CHAdeMO'],
  ['socket:tesla_supercharger', 'Tesla'],
  ['socket:tesla_destination', 'Tesla']
];

function pickConnector(tags) {
  // Socket tags may carry a suffix, e.g. `socket:type2_combo:output`, so a
  // prefix match is required rather than an exact key lookup.
  const keys = Object.keys(tags);
  for (const [socketKey, label] of SOCKET_MAP) {
    if (keys.some((key) => key === socketKey || key.startsWith(`${socketKey}:`))) {
      return label;
    }
  }
  return 'Unknown';
}

// Major Kenyan towns with coordinates, used to assign a city when OpenStreetMap
// has no addr:city tag (which is the case for most records). Assigning the
// nearest town is a heuristic, so the result is stored with its distance and is
// treated as approximate rather than authoritative.
const KENYAN_TOWNS = [
  { name: 'Nairobi', latitude: -1.2921, longitude: 36.8219 },
  { name: 'Mombasa', latitude: -4.0435, longitude: 39.6682 },
  { name: 'Kisumu', latitude: -0.0917, longitude: 34.7680 },
  { name: 'Nakuru', latitude: -0.3031, longitude: 36.0800 },
  { name: 'Eldoret', latitude: 0.5143, longitude: 35.2698 },
  { name: 'Thika', latitude: -1.0333, longitude: 37.0693 },
  { name: 'Naivasha', latitude: -0.7167, longitude: 36.4300 },
  { name: 'Machakos', latitude: -1.5177, longitude: 37.2634 },
  { name: 'Nyeri', latitude: -0.4201, longitude: 36.9476 },
  { name: 'Kericho', latitude: -0.3689, longitude: 35.2863 },
  { name: 'Malindi', latitude: -3.2192, longitude: 40.1169 },
  { name: 'Kitale', latitude: 1.0157, longitude: 35.0062 },
  { name: 'Garissa', latitude: -0.4536, longitude: 39.6461 },
  { name: 'Meru', latitude: 0.0463, longitude: 37.6559 },
  { name: 'Kakamega', latitude: 0.2827, longitude: 34.7519 }
];

function distanceKm(a, b) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

// Resolve the town nearest to a coordinate, ignoring anything implausibly far
// away so a rural station is not mislabelled as belonging to a distant city.
function nearestTown(latitude, longitude) {
  const MAX_KM = 60;
  let best = null;
  KENYAN_TOWNS.forEach((town) => {
    const km = distanceKm({ latitude, longitude }, town);
    if (km <= MAX_KM && (best === null || km < best.km)) {
      best = { name: town.name, km };
    }
  });
  return best ? best.name : 'Other';
}

// Highest available output in kW. OSM expresses this either as
// `charging_station:output` (a number, in kW) or per-socket values like
// `socket:type2_combo:output=150 kW`. Strings such as "22 kW" must be parsed.
function pickPowerKw(tags) {
  const candidates = [];

  const consider = (raw) => {
    if (raw === undefined || raw === null) return;
    const match = String(raw).match(/(\d+(?:\.\d+)?)/);
    if (match) candidates.push(Number(match[1]));
  };

  consider(tags['charging_station:output']);
  consider(tags['maxpower']);
  SOCKET_MAP.forEach(([key]) => consider(tags[`${key}:output`]));

  if (candidates.length === 0) return null;
  return Math.max(...candidates);
}

// Total number of charging bays.
function pickCapacity(tags) {
  const raw = tags.capacity ?? tags['charging_station:capacity'];
  if (raw === undefined) return null;
  const n = Number(String(raw).match(/\d+/)?.[0]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

// Prefer an explicit address tag; fall back to the nearest major town so the
// city filter in the app can actually be used. Most OSM records carry no city.
function pickCity(tags, latitude, longitude) {
  const tagged = tags['addr:city'] || tags['addr:suburb'] || tags['addr:town'];
  if (tagged) return tagged;
  return nearestTown(latitude, longitude);
}

function buildAddress(tags) {
  const parts = [
    tags['addr:housenumber'],
    tags['addr:street'],
    tags['addr:suburb'],
    tags['addr:city']
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : 'OpenStreetMap record (no street address tagged)';
}

// Convert one Overpass element into a station row. Returns null when the element
// has no usable coordinates, which `out center` can produce for malformed areas.
function mapElement(element) {
  const tags = element.tags || {};
  const latitude = element.lat ?? element.center?.lat;
  const longitude = element.lon ?? element.center?.lon;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;

  const sourceRef = `${element.type}/${element.id}`;
  const capacity = pickCapacity(tags);

  return {
    // Deterministic id so re-imports upsert the same row.
    id: `osm-${element.type}-${element.id}`,
    name: tags.name || tags.operator || `Charging station (${sourceRef})`,
    address: buildAddress(tags),
    city: pickCity(tags, latitude, longitude),
    latitude,
    longitude,
    // No live occupancy exists, so capacity stands in. The app labels it as such;
    // see `availabilityKind` in the API response.
    availableSlots: capacity ?? 0,
    connectorType: pickConnector(tags),
    // OSM almost never carries pricing, so the price is left as 0 with the
    // network_status text explaining it is unknown. The app must not present an
    // imported price as a real tariff.
    pricePerKwh: 0,
    dataSource: 'OpenStreetMap',
    networkStatus: tags.operator ? `Operated by ${tags.operator}` : 'Operator not tagged',
    powerKw: pickPowerKw(tags),
    operator: normalizeOperator(tags.operator),
    capacity,
    license: LICENCE,
    attribution: ATTRIBUTION,
    source: 'osm',
    sourceRef,
    dataClass: 'real',
    // Crowd-sourced data must be reviewed before it is trusted. Nothing imported
    // from OpenStreetMap is presented to drivers until a human verifies it.
    verificationStatus: 'unverified',

    // Evidence a reviewer needs. These tags were originally discarded, which
    // meant reviewing a record with no way to tell a real charger from a mis-tag.
    operatorWikidata: tags['operator:wikidata'] || null,
    brand: normalizeOperator(tags.brand),
    website: tags.website || tags['contact:website'] || tags['operator:website'] || null,
    phone: tags.phone || tags['contact:phone'] || null,
    openingHours: tags.opening_hours || null,
    // OSM metadata: how recently and how often this record has been edited. A
    // record untouched for years may describe a charger that has since closed,
    // so this is a staleness signal for the reviewer.
    osmTimestamp: element.timestamp || null,
    osmVersion: Number.isFinite(element.version) ? element.version : null,
    osmUser: element.user || null,
    // The mapper's own warning that something needs checking, and the date they
    // last confirmed the site on the ground.
    fixme: tags.fixme || null,
    checkDate: tags.check_date || tags['survey:date'] || null,
    // Automatic mis-tag detection, so an obviously wrong record is flagged before
    // a reviewer even opens it.
    suspiciousReason: detectSuspiciousName(tags)
  };
}

// A comparable key for an operator or brand, so records that differ only in
// capitalisation are recognised as the same organisation.
function operatorKey(raw) {
  if (!raw) return null;
  return String(raw).toLowerCase().replace(/[^a-z0-9]/g, '');
}

// Canonical spellings for operators seen in the Kenyan data, keyed by
// operatorKey. Contributors write these inconsistently (EvChaja, EVChaja,
// Evchaja), and without this the app would list one company under three names.
// Add an entry whenever the review process spots a new variant.
const OPERATOR_CANONICAL = {
  evchaja: 'EvChaja',
  basigo: 'BasiGo',
  kenyapower: 'Kenya Power',
  ectorify: 'Ectorify',
  nopearide: 'NopeaRide'
};

// Normalise an operator or brand name so the same company is not presented as
// several. OpenStreetMap contributors capitalise inconsistently, and an app that
// lists them separately looks careless and breaks any grouping by operator.
function normalizeOperator(raw) {
  if (!raw) return null;
  const trimmed = String(raw).trim().replace(/\s+/g, ' ');
  if (!trimmed) return null;

  // A known operator wins over whatever spelling this record happens to use.
  const canonical = OPERATOR_CANONICAL[operatorKey(trimmed)];
  if (canonical) return canonical;

  // Title-case each word, which collapses "EVChaja" and "Evchaja" to one form.
  // A name that deliberately uses an internal capital (such as "BasiGo") is kept
  // as written, because title-casing would otherwise damage it.
  const titleCased = trimmed
    .toLowerCase()
    .split(' ')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');

  const hasInternalCapital = /[a-z][A-Z]/.test(trimmed);
  return hasInternalCapital ? trimmed : titleCased;
}

// Flag records whose name or operator suggests they are not a charging station.
// This is not a decision — it is a prompt to look more carefully. It exists
// because a real record was found in the Kenya data named "duka la dawa"
// (Swahili for pharmacy) tagged as a charging station, and nothing in the import
// pipeline noticed.
const SUSPICIOUS_PATTERNS = [
  // Swahili business types that are definitively not chargers.
  { pattern: /duka la dawa/i, reason: 'name is Swahili for "pharmacy"' },
  { pattern: /duka\b/i, reason: 'name contains "duka" (shop)' },
  { pattern: /hoteli\b/i, reason: 'name contains "hoteli" (hotel)' },
  { pattern: /chakula\b/i, reason: 'name contains "chakula" (food)' },
  { pattern: /kliniki\b/i, reason: 'name contains "kliniki" (clinic)' },
  { pattern: /shule\b/i, reason: 'name contains "shule" (school)' },
  // English business types that are not chargers.
  { pattern: /\bpharmacy\b|\bchemist\b/i, reason: 'name suggests a pharmacy' },
  { pattern: /\brestaurant\b|\bcafe\b|\bcafé\b|\bhotel\b|\bbar\b|\bpub\b/i, reason: 'name suggests a food or lodging business' },
  { pattern: /\bsalon\b|\bbarber\b|\bspa\b/i, reason: 'name suggests a personal-care business' },
  { pattern: /\bhardware\b|\bsupermarket\b|\bdepartment store\b/i, reason: 'name suggests a retail shop' },
  { pattern: /\bpetrol\b|\bfuel\b|\bgas station\b|\bpump\b/i, reason: 'name suggests a fuel station (chargers may exist, but confirm)' },
  { pattern: /\bclinic\b|\bhospital\b|\bdispensary\b/i, reason: 'name suggests a medical facility' },
  { pattern: /\bschool\b|\bacademy\b|\buniversity\b/i, reason: 'name suggests an educational institution' }
];

function detectSuspiciousName(tags) {
  const haystacks = [tags.name, tags.operator, tags.brand].filter(Boolean);
  for (const text of haystacks) {
    for (const { pattern, reason } of SUSPICIOUS_PATTERNS) {
      if (pattern.test(text)) return `${reason} (matched "${text}")`;
    }
  }
  return null;
}

// Insert or update imported stations. Existing rows for the same (source,
// source_ref) are refreshed; simulated rows are untouched because their ids
// differ and they carry source = 'simulated'.
function upsertStations(db, stations, { logger } = {}) {
  const statement = db.prepare(`
    INSERT INTO stations
      (id, name, address, city, latitude, longitude, available_slots, connector_type,
       price_per_kwh, data_source, network_status, power_kw, operator, capacity,
       license, attribution, source, source_ref, last_verified_at, data_class,
       verification_status, operator_wikidata, brand, website, phone, opening_hours,
       osm_timestamp, osm_version, osm_user, fixme, check_date, suspicious_reason)
    VALUES
      (@id, @name, @address, @city, @latitude, @longitude, @availableSlots, @connectorType,
       @pricePerKwh, @dataSource, @networkStatus, @powerKw, @operator, @capacity,
       @license, @attribution, @source, @sourceRef, NULL, @dataClass,
       'unverified', @operatorWikidata, @brand, @website, @phone, @openingHours,
       @osmTimestamp, @osmVersion, @osmUser, @fixme, @checkDate, @suspiciousReason)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      address = excluded.address,
      city = excluded.city,
      latitude = excluded.latitude,
      longitude = excluded.longitude,
      available_slots = excluded.available_slots,
      connector_type = excluded.connector_type,
      data_source = excluded.data_source,
      network_status = excluded.network_status,
      power_kw = excluded.power_kw,
      operator = excluded.operator,
      capacity = excluded.capacity,
      license = excluded.license,
      attribution = excluded.attribution,
      source = excluded.source,
      source_ref = excluded.source_ref,
      data_class = excluded.data_class,
      -- Evidence is refreshed on every import: it describes the upstream record,
      -- not a human decision, so re-importing should update it.
      operator_wikidata = excluded.operator_wikidata,
      brand = excluded.brand,
      website = excluded.website,
      phone = excluded.phone,
      opening_hours = excluded.opening_hours,
      osm_timestamp = excluded.osm_timestamp,
      osm_version = excluded.osm_version,
      osm_user = excluded.osm_user,
      fixme = excluded.fixme,
      check_date = excluded.check_date,
      suspicious_reason = excluded.suspicious_reason
      -- verification_status is deliberately NOT updated: a re-import refreshes
      -- the upstream fields but must not discard a human's review decision.
      -- A rejected row stays rejected; a verified row stays verified.
  `);

  const run = db.transaction((rows) => {
    rows.forEach((row) => statement.run(row));
    return rows.length;
  });

  const count = run(stations);
  if (logger) logger.info('imported stations', { count });
  return count;
}

// Summarise an import so a human can sanity-check it before trusting the data.
function summarise(stations) {
  const byCity = {};
  stations.forEach((station) => {
    byCity[station.city] = (byCity[station.city] || 0) + 1;
  });

  const withPower = stations.filter((s) => s.powerKw !== null).length;
  const withCapacity = stations.filter((s) => s.capacity !== null).length;
  const withOperator = stations.filter((s) => s.operator).length;
  const withAddress = stations.filter((s) => !s.address.startsWith('OpenStreetMap record')).length;
  // Evidence counts: these decide how confident a review can be.
  const withWikidata = stations.filter((s) => s.operatorWikidata).length;
  const withWebsite = stations.filter((s) => s.website).length;
  const withFixme = stations.filter((s) => s.fixme).length;
  const flagged = stations.filter((s) => s.suspiciousReason).length;

  return {
    total: stations.length,
    withPower,
    withCapacity,
    withOperator,
    withRealAddress: withAddress,
    withWikidata,
    withWebsite,
    withFixme,
    flagged,
    byCity
  };
}

function printSummary(summary) {
  console.log('\nImported station summary');
  console.log('------------------------');
  console.log(`Total stations          : ${summary.total}`);
  console.log(`With power rating (kW)  : ${summary.withPower}`);
  console.log(`With bay capacity       : ${summary.withCapacity}`);
  console.log(`With named operator     : ${summary.withOperator}`);
  console.log(`With a street address   : ${summary.withRealAddress}`);
  console.log('');
  console.log('Review evidence:');
  console.log(`  Operator Wikidata link : ${summary.withWikidata}  (strong: confirms a real operator)`);
  console.log(`  Website                : ${summary.withWebsite}`);
  console.log(`  Mapper 'fixme' warning : ${summary.withFixme}  (the mapper says it needs checking)`);
  console.log(`  Auto-flagged           : ${summary.flagged}  (name suggests it may not be a charger)`);

  console.log('\nBy city:');
  Object.entries(summary.byCity)
    .sort((a, b) => b[1] - a[1])
    .forEach(([city, count]) => console.log(`  ${city.padEnd(24)} ${count}`));

  if (summary.withPower < summary.total) {
    console.log(`\nNote: ${summary.total - summary.withPower} station(s) have no power rating tagged,`);
    console.log('so charging-time estimates are impossible for them.');
  }
  if (summary.withCapacity < summary.total) {
    console.log(`Note: ${summary.total - summary.withCapacity} station(s) have no capacity tagged.`);
  }
  if (summary.flagged > 0) {
    console.log(`\nWARNING: ${summary.flagged} station(s) were auto-flagged as possible mis-tags.`);
    console.log('Review these first in the admin queue; do not approve without checking.');
  }
  if (summary.withFixme > 0) {
    console.log(`\nNote: ${summary.withFixme} record(s) carry a mapper 'fixme' note. Read it before approving.`);
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  let payload;
  if (args.file) {
    const filePath = path.resolve(args.file);
    payload = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    console.log(`Loaded ${payload.elements?.length ?? 0} elements from ${filePath}`);
  } else {
    const bbox = resolveBbox(args.bbox);
    console.log(`Querying Overpass for amenity=charging_station within ${bbox} ...`);
    payload = await fetchFromOverpass(bbox);
  }

  const elements = Array.isArray(payload.elements) ? payload.elements : [];
  const stations = elements.map(mapElement).filter(Boolean);
  console.log(`Mapped ${stations.length} usable station(s) from ${elements.length} element(s).`);

  if (stations.length === 0) {
    console.log('Nothing to import. OpenStreetMap may simply have no charging stations tagged here yet.');
    return;
  }

  printSummary(summarise(stations));

  if (args['dry-run']) {
    console.log('\nDry run: no changes written. First three mapped records:');
    stations.slice(0, 3).forEach((station) => {
      console.log(`\n  ${station.name}`);
      console.log(`    id       : ${station.id}`);
      console.log(`    city     : ${station.city}`);
      console.log(`    location : ${station.latitude}, ${station.longitude}`);
      console.log(`    connector: ${station.connectorType}`);
      console.log(`    power    : ${station.powerKw ?? 'unknown'} kW`);
      console.log(`    capacity : ${station.capacity ?? 'unknown'} bays`);
      console.log(`    licence  : ${station.license}`);
    });
    return;
  }

  // Importing requires the app's database layer, which applies migrations.
  const config = require('../src/config');
  const { db } = require('../src/db');

  const count = upsertStations(db, stations);
  console.log(`\nWrote ${count} station(s) to ${config.dataDir}/ev-locator.db`);

  const realCount = db.prepare("SELECT COUNT(*) AS c FROM stations WHERE data_class = 'real'").get().c;
  const simCount = db.prepare("SELECT COUNT(*) AS c FROM stations WHERE data_class = 'simulated'").get().c;
  console.log(`Database now holds ${realCount} real and ${simCount} simulated station(s).`);

  db.close();
}

main().catch((error) => {
  console.error(`\nImport failed: ${error.message}`);
  process.exit(1);
});