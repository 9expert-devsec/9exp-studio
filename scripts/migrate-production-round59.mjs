// Production round-59 migration. IDEMPOTENT.
//
// Usage (dry run — reads only, prints what it WOULD do):
//   node --env-file=.env.local scripts/migrate-production-round59.mjs
// Apply:
//   node --env-file=.env.local scripts/migrate-production-round59.mjs --apply
//
// What it does (Production tasks only):
//   1. Note: NOTHING to migrate — "File Record" was renamed to "Note" in the UI
//      only; the stored key stays details.recordUrl (counted for the report).
//   2. Shoot-session locations → task-level สถานที่ถ่ายทำ: every
//      details.shootSessions[].location is added to details.locations
//      (case-insensitive de-dup, existing first), then `location` is dropped
//      from the sessions (lib/tasks/production.js moveSessionLocations).
//   3. Presenters → ผู้ดำเนินรายการหลัก: the existing details.presenters list IS
//      หลัก (key kept); details.presentersSecondary (รอง) is set to [] where missing.
// Conditional writes: re-running changes nothing. Raw collections only.

import mongoose from "mongoose";
import { moveSessionLocations } from "../lib/tasks/production.js";

const APPLY = process.argv.includes("--apply");

async function main() {
  const uri = process.env.MONGODB_URI;
  const dbName = process.env.MONGODB_DB_NAME;
  if (!uri || !dbName) {
    console.error("Error: MONGODB_URI and MONGODB_DB_NAME must be set (run with --env-file=.env.local).");
    process.exit(1);
  }
  await mongoose.connect(uri, { dbName });
  const tasks = mongoose.connection.db.collection("tasks");
  console.log(APPLY ? "Mode: APPLY (writes)" : "Mode: DRY RUN (no writes; add --apply to write)");

  try {
    const all = await tasks.find({ type: "production" }, { projection: { details: 1 } }).toArray();
    console.log(`\nProduction tasks: ${all.length}`);

    // 1. Note
    const withNote = all.filter((t) => t.details?.recordUrl).length;
    console.log(`\n1. Note (details.recordUrl, key kept): ${withNote} task(s) have a Note link — nothing to migrate.`);

    // 2. Session locations
    let plan2 = 0;
    let added = 0;
    let written2 = 0;
    for (const t of all) {
      const m = moveSessionLocations(t.details ?? {});
      if (!m.changed) continue;
      plan2 += 1;
      added += m.added;
      console.log(`   ${t._id}: +${m.added} location(s) → [${m.locations.join(", ")}]`);
      if (APPLY) {
        const res = await tasks.updateOne(
          { _id: t._id, "details.shootSessions": t.details.shootSessions },
          { $set: { "details.locations": m.locations, "details.shootSessions": m.sessions } }
        );
        written2 += res.modifiedCount;
      }
    }
    console.log(`\n2. Session locations: ${APPLY ? "updated" : "would update"} ${APPLY ? written2 : plan2} task(s), ${added} location(s) added to task-level lists.`);

    // 3. Presenters
    const withPresenters = all.filter((t) => (t.details?.presenters ?? []).length).length;
    const missing = all.filter((t) => !Array.isArray(t.details?.presentersSecondary));
    let written3 = 0;
    if (APPLY && missing.length) {
      const res = await tasks.updateMany(
        { _id: { $in: missing.map((t) => t._id) }, "details.presentersSecondary": { $exists: false } },
        { $set: { "details.presentersSecondary": [] } }
      );
      written3 = res.modifiedCount;
    }
    console.log(
      `\n3. Presenters: ${withPresenters} task(s) have presenters (all stay in หลัก = details.presenters); ` +
        `${APPLY ? `set` : `would set`} รอง = [] on ${APPLY ? written3 : missing.length} task(s).`
    );
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
