// Round 78 migration: ผู้ดำเนินรายการหลัก holds ONE person. IDEMPOTENT.
//
// Usage (dry run — reads only, prints what it WOULD do):
//   node --env-file=.env.local scripts/migrate-presenters-round78.mjs
// Apply:
//   node --env-file=.env.local scripts/migrate-presenters-round78.mjs --apply
//
// Production tasks with more than one details.presenters entry: the FIRST stays
// ผู้ดำเนินรายการหลัก, the others move to the end of details.presentersSecondary
// (ผู้ร่วมดำเนินรายการ) — nobody already there is added twice
// (lib/tasks/production.js splitMainPresenters). Each migrated task gets one
// System Activity line (people_changed { system: "presenters_split" }, actor null).
// The write is conditional on the stored lists being unchanged since the read, so a
// re-run (or a task edited meanwhile) changes nothing. Raw collections only.

import mongoose from "mongoose";
import { personKey, splitMainPresenters } from "../lib/tasks/production.js";

const APPLY = process.argv.includes("--apply");

async function main() {
  const uri = process.env.MONGODB_URI;
  const dbName = process.env.MONGODB_DB_NAME;
  if (!uri || !dbName) {
    console.error("Error: MONGODB_URI and MONGODB_DB_NAME must be set (run with --env-file=.env.local).");
    process.exit(1);
  }
  await mongoose.connect(uri, { dbName });
  const db = mongoose.connection.db;
  const tasks = db.collection("tasks");
  const activities = db.collection("task_activities");
  console.log(APPLY ? "Mode: APPLY (writes)" : "Mode: DRY RUN (no writes; add --apply to write)");

  try {
    const all = await tasks
      .find({ type: "production", "details.presenters.1": { $exists: true } }, { projection: { title: 1, project: 1, details: 1 } })
      .toArray();
    const productions = await tasks.countDocuments({ type: "production" });
    console.log(`\nProduction tasks: ${productions} · with more than one ผู้ดำเนินรายการหลัก: ${all.length}`);

    // Names for the Activity line (stored, like every people_changed entry).
    const ids = (kind) => [...new Set(all.flatMap((t) => (t.details.presenters ?? []).filter((p) => p?.kind === kind && p.id).map((p) => String(p.id))))];
    const oids = (list) => list.map((id) => new mongoose.Types.ObjectId(id));
    const [users, externals] = await Promise.all([
      db.collection("users").find({ _id: { $in: oids(ids("user")) } }, { projection: { name: 1 } }).toArray(),
      db.collection("external_people").find({ _id: { $in: oids(ids("external")) } }, { projection: { name: 1 } }).toArray(),
    ]);
    const names = new Map([...users.map((u) => [`user:${u._id}`, u.name]), ...externals.map((x) => [`external:${x._id}`, x.name])]);
    const nameOf = (p) => names.get(personKey(p)) ?? "Unknown";

    let plan = 0;
    let movedTotal = 0;
    let alreadyThere = 0;
    let written = 0;
    let logged = 0;
    for (const t of all) {
      const split = splitMainPresenters(t.details);
      if (!split.changed) continue;
      plan += 1;
      movedTotal += split.moved.length;
      const extra = (t.details.presenters ?? []).length - 1;
      alreadyThere += extra - split.moved.length;
      console.log(
        `   ${t._id} “${t.title}”: หลัก ${(t.details.presenters ?? []).length} → 1 (${nameOf(split.presenters[0])}); ` +
          `ผู้ร่วม ${(t.details.presentersSecondary ?? []).length} → ${split.presentersSecondary.length}` +
          (split.moved.length ? ` (+ ${split.moved.map(nameOf).join(", ")})` : "")
      );
      if (!APPLY) continue;
      const filter = { _id: t._id, "details.presenters": t.details.presenters };
      if (Array.isArray(t.details.presentersSecondary)) filter["details.presentersSecondary"] = t.details.presentersSecondary;
      else filter["details.presentersSecondary"] = { $exists: false };
      const res = await tasks.updateOne(filter, {
        $set: { "details.presenters": split.presenters, "details.presentersSecondary": split.presentersSecondary },
      });
      if (res.modifiedCount !== 1) {
        console.log(`      skipped: changed since the read`);
        continue;
      }
      written += 1;
      await activities.insertOne({
        task: t._id,
        project: t.project ?? null,
        actor: null,
        type: "people_changed",
        data: { system: "presenters_split", kept: nameOf(split.presenters[0]), moved: split.moved.map(nameOf) },
        createdAt: new Date(),
      });
      logged += 1;
    }

    console.log(
      `\n${APPLY ? "Updated" : "Would update"} ${APPLY ? written : plan} task(s): ` +
        `${movedTotal} extra main presenter(s) moved to ผู้ร่วมดำเนินรายการ, ` +
        `${alreadyThere} already in ผู้ร่วม or listed twice (not duplicated)` +
        (APPLY ? `; ${logged} Activity line(s) logged.` : ".")
    );
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
