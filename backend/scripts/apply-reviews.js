#!/usr/bin/env node
// Applies the curated review decisions from scripts/station-reviews.js to the
// database.
//
//   node scripts/apply-reviews.js --dry-run   preview what would change
//   node scripts/apply-reviews.js             apply the decisions
//
// Decisions live in version control (station-reviews.js) rather than being
// applied once by hand, so the reasoning is preserved and a re-import cannot
// silently undo them.

const { APPROVE, DEFER, REJECT, applyReviews } = require("./station-reviews");

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");

const config = require("../src/config");
const { db } = require("../src/db");

// Report what is currently in the database for each curated entry, so a
// mismatch (for example a station that no longer exists upstream) is visible.
function preview() {
  const find = db.prepare(
    "SELECT id, name, city, verification_status FROM stations WHERE source_ref = ?",
  );

  const groups = [
    ["APPROVE", APPROVE, "verified"],
    ["DEFER", DEFER, "deferred"],
    ["REJECT", REJECT, "rejected"],
  ];

  let missing = 0;
  groups.forEach(([label, entries, target]) => {
    console.log(`\n=== ${label} (${entries.length}) -> status '${target}' ===`);
    entries.forEach((entry) => {
      const row = find.get(entry.ref);
      if (!row) {
        console.log(`  MISSING  ${entry.ref}  ${entry.name}`);
        missing += 1;
        return;
      }
      const change =
        row.verification_status === target
          ? "unchanged"
          : `${row.verification_status} -> ${target}`;
      console.log(`  ${change.padEnd(28)} ${row.name}  [${entry.ref}]`);
    });
  });

  if (missing > 0) {
    console.log(
      `\nWarning: ${missing} curated entr(y/ies) not found in this database.`,
    );
    console.log(
      "This is normal if the station was not imported on this machine.",
    );
  }

  const counts = db
    .prepare(
      `
    SELECT verification_status AS status, COUNT(*) AS count
      FROM stations WHERE data_class = 'real'
     GROUP BY verification_status ORDER BY verification_status
  `,
    )
    .all();

  console.log("\n=== Real stations by current status ===");
  counts.forEach((row) =>
    console.log(`  ${String(row.status).padEnd(16)} ${row.count}`),
  );
}

if (dryRun) {
  console.log("DRY RUN — no changes will be written.\n");
  preview();
  console.log("\nRun without --dry-run to apply.");
  db.close();
} else {
  const applied = applyReviews(db);
  console.log("Applied curated review decisions:");
  console.log(`  approved : ${applied.approve}`);
  console.log(`  deferred : ${applied.defer}`);
  console.log(`  rejected : ${applied.reject}`);
  if (applied.missing.length > 0) {
    console.log(`  not found: ${applied.missing.length}`);
    applied.missing.forEach((entry) => console.log(`    - ${entry}`));
  }

  const served = db
    .prepare(
      `
    SELECT COUNT(*) AS c FROM stations
     WHERE data_class = 'simulated'
        OR (data_class = 'real' AND verification_status = 'verified')
  `,
    )
    .get().c;

  console.log(`\nStations now published to drivers: ${served}`);
  console.log(
    `Deferred (kept, hidden, promotable): ${db.prepare("SELECT COUNT(*) AS c FROM stations WHERE verification_status = 'deferred'").get().c}`,
  );
  console.log(`\nDatabase: ${config.dataDir}/ev-locator.db`);
  db.close();
}
