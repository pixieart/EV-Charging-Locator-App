// Curated review decisions for the imported OpenStreetMap stations.
//
// These were made by inspecting each record's full OSM tag set, including signals
// the importer does not store (operator:wikidata, website, brand). They are kept
// in version control rather than applied as a one-off database edit so that:
//
//   - the reasoning survives, and can be re-checked
//   - a later re-import does not silently lose the decisions
//   - a deferred station can be promoted by moving one line
//
// STATUS MEANINGS
//   approve  Real, identified charging station. Published to drivers.
//   defer    Plausible but not verifiable from the source data. KEPT in the
//            database but hidden from drivers. Promote to `approve` later once
//            confirmed, with no re-import needed.
//   reject   Evidence indicates this is not a usable public charging station.
//
// To promote a deferred station: move its entry to APPROVE and run
//   node scripts/apply-reviews.js

// --- APPROVE -----------------------------------------------------------------
// Confident: a named operator known to be a real Kenyan charging provider, or a
// named, specific site with supporting tags.
const APPROVE = [
  // BasiGo is a real Nairobi electric-bus company operating charging depots.
  { ref: 'way/1549318420', name: 'BasiGo', note: 'Named operator, CCS connector. BasiGo is a real Kenyan e-mobility operator.' },
  { ref: 'way/1549274245', name: 'BasiGo Depot-Embakasi', note: 'Named depot + operator + CCS connector.' },
  { ref: 'way/1549281118', name: 'BasiGo Buruburu charging station', note: 'Named site + operator + CCS connector.' },
  { ref: 'way/1549283745', name: 'BasiGo kangundo Rd charging station', note: 'Named site with road + operator + CCS connector.' },
  { ref: 'node/14091736483', name: 'BasiGo', note: 'Named operator, mapped as a charging station node.' },
  { ref: 'node/14091736484', name: 'BasiGo charging station kikuyu', note: 'Named site (Kikuyu) + operator.' },

  // Kenya Power is the national electricity utility; it operates public chargers.
  { ref: 'node/13077515772', name: 'Kenya Power', note: 'National utility operator, 50 kW tagged.' },
  { ref: 'node/13077515773', name: 'Kenya Power', note: 'National utility operator, 22 kW tagged.' },
  { ref: 'node/13077564301', name: 'Kenya Power', note: 'National utility operator, 22 kW tagged.' },

  // EvChaja and Ectorify are real Kenyan EV charging operators.
  { ref: 'node/14173009282', name: 'EvChaja', note: 'Named operator, 22 kW, 1 bay, CHAdeMO.' },
  { ref: 'node/14088432234', name: 'EvChaja', note: 'Named operator, 22 kW, CHAdeMO.' },
  { ref: 'node/14088432233', name: 'Ectorify', note: 'Named Kenyan charging operator.' },
  { ref: 'node/9890597635', name: 'EvChaja Charging Station', note: 'Named operator with explicit "Charging Station" in the name.' },

  // Promoted from DEFER after the evidence review. The OSM record carries a brand
  // tag (EVChaja), a live website, and was edited recently, and EVChaja is a real
  // Kenyan charging network operator (evchaja.com describes itself as Kenya's
  // first EV charging station network). This is one of the few records where the
  // source data itself is corroborated by an independent operator website.
  { ref: 'node/14061521210', name: 'Charging station (Kisumu, EVChaja)', note: 'Brand EVChaja with linked website https://www.evchaja.com/ and last edited 2026-07-30. Operator verified as a real Kenyan charging network. Promoted from deferred on evidence review.' },

  // NopeaRide was a real Kenyan electric-taxi operator, but the record was last
  // edited in June 2021 and NopeaRide ceased operating in Kenya in 2023. An
  // unedited 5-year-old record for a defunct operator is not a station a driver
  // should be sent to. Moved to DEFER pending confirmation.
  // { ref: 'node/8816120323', name: 'NopeaRide', note: '...' },

];

// --- DEFER -------------------------------------------------------------------
// Kept in the database, hidden from drivers. Each needs a human check before it
// can be published: either a map/street-view confirmation, or an operator
// confirmation. Promote to APPROVE when satisfied.
const DEFER = [
  // The venue is identifiable, but the OSM evidence does not independently
  // confirm that a charger exists there or that the public can use it.
  { ref: 'node/14081668711', name: 'Sarit Westlands', note: 'Named shopping mall and bay count, but the charger and public access are not independently confirmed. Confirm with the operator or onsite before publishing.' },
  { ref: 'node/14081618851', name: 'Mega City Mall', note: 'Named shopping mall and bay count, but the charger and public access are not independently confirmed. Confirm with the operator or onsite before publishing.' },
  { ref: 'node/14080077645', name: 'Delamere stop over', note: 'Named highway stopover and bay count, but the charger and public access are not independently confirmed. Confirm with the operator or onsite before publishing.' },
  { ref: 'node/14080077466', name: 'Safari Link', note: 'Named venue, but the charger and public access are not independently confirmed. Confirm with the operator or onsite before publishing.' },
  { ref: 'node/14080084351', name: 'Nakuwell', note: 'Named venue and bay count, but the charger and public access are not independently confirmed. Confirm with the operator or onsite before publishing.' },

  // Defunct operator. NopeaRide stopped operating in Kenya in 2023 and the OSM
  // record has not been touched since June 2021, so the charger may no longer
  // exist. Needs a fresh look before publication.
  { ref: 'node/8816120323', name: 'NopeaRide', note: 'Last edited June 2021; operator NopeaRide ceased Kenyan operations in 2023. Confirm the charger still exists before publishing.' },

  // Named but no operator, power, or capacity. Location may well be right; there
  // is simply nothing in the source data to confirm it against.
  { ref: 'node/14080084046', name: 'Charging station (node/14080084046)', note: 'Nakuru, 1 bay, no name or operator. Confirm onsite or via street view.' },
  { ref: 'node/9908889917', name: 'Charging station (node/9908889917)', note: 'Nyeri, name and operator absent. Confirm before publishing.' },

  // Unnamed records. Nothing identifies the site or the operator.
  // (node/14061521210 was promoted to APPROVE on evidence review — see above.)
  { ref: 'node/10012724217', name: 'Charging station (node/10012724217)', note: 'Outside major towns (Other). Confirm location.' },
  { ref: 'node/4432596191', name: 'Charging station (node/4432596191)', note: 'Mapper left a fixme: "What is it? Confirm the presence of this feature" — the contributor is unsure this is a charger. Confirm before publishing.' },
  { ref: 'node/5040607021', name: 'Charging station (node/5040607021)', note: 'Outside major towns (Other), no tags. Confirm location.' },
  { ref: 'node/8718811517', name: 'Charging station (node/8718811517)', note: 'Outside major towns (Other), no tags. Confirm location.' },
  { ref: 'way/740750567', name: 'Charging station (way/740750567)', note: 'Mapped as an area with no tags. Confirm extent and location.' }
];

// --- REJECT ------------------------------------------------------------------
const REJECT = [
  {
    ref: 'node/6695320685',
    name: 'duka la dawa',
    note: 'Name is Swahili for "pharmacy" and it is tagged as the operator. This is a mis-tagged non-charging business, not a public charging station.'
  }
];

// Apply the decisions above to the database.
function applyReviews(db, { logger } = {}) {
  const setStatus = db.prepare(`
    UPDATE stations
       SET verification_status = @status,
           verification_note = @note,
           verified_by = 'curated-review',
           verified_at = @now,
           last_verified_at = @now
     WHERE source_ref = @ref
  `);

  const now = new Date().toISOString();
  const applied = { approve: 0, defer: 0, reject: 0, missing: [] };

  const run = db.transaction(() => {
    // The counter key differs from the stored status ('approve' vs 'verified'),
    // so it is passed explicitly rather than derived from the status string.
    const apply = (group, status, counterKey) => {
      group.forEach((entry) => {
        const result = setStatus.run({ ref: entry.ref, status, note: entry.note, now });
        if (result.changes === 0) {
          applied.missing.push(`${entry.ref} (${entry.name})`);
        } else {
          applied[counterKey] += 1;
        }
      });
    };
    apply(APPROVE, 'verified', 'approve');
    apply(DEFER, 'deferred', 'defer');
    apply(REJECT, 'rejected', 'reject');
  });

  run();
  if (logger) logger.info('applied curated station reviews', applied);
  return applied;
}

module.exports = { APPROVE, DEFER, REJECT, applyReviews };