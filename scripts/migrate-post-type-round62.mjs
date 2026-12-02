// Post Type round-62 migration. IDEMPOTENT.
//
// Usage (dry run — reads only, prints what it WOULD do):
//   node --env-file=.env.local scripts/migrate-post-type-round62.mjs
// Apply:
//   node --env-file=.env.local scripts/migrate-post-type-round62.mjs --apply
//
// Post tasks now use their own Post Type list (task_options list "post_type",
// with a wording template); details.workType stays the stored key. For every
// Work Type still referenced by a Post task:
//   1. a matching Post Type: same label, platforms, active, order, template
//      "general" — reused when a Post Type with that label already exists
//      (case-insensitive), so a re-run creates nothing;
//   2. those Post tasks' details.workType is re-pointed to it.
// Graphic tasks (and Work Type options) are never touched. Raw collections only.

import mongoose from "mongoose";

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
  const options = db.collection("task_options");
  console.log(APPLY ? "Mode: APPLY (writes)" : "Mode: DRY RUN (no writes; add --apply to write)");

  try {
    const posts = await tasks.find({ type: "post", "details.workType": { $ne: null } }, { projection: { "details.workType": 1 } }).toArray();
    const typeIds = [...new Set(posts.map((t) => String(t.details.workType)))].map((id) => new mongoose.Types.ObjectId(id));
    const refs = await options.find({ _id: { $in: typeIds } }).toArray();
    const workTypes = refs.filter((o) => o.list === "work_type");
    const already = refs.filter((o) => o.list === "post_type").length;
    const missing = typeIds.length - refs.length;
    console.log(`\nPost tasks with a type: ${posts.length}`);
    console.log(`Types they reference: ${typeIds.length} (Work Type: ${workTypes.length} · Post Type already: ${already} · missing option: ${missing})`);

    const postTypes = await options.find({ list: "post_type" }).toArray();
    const byLabel = new Map(postTypes.map((o) => [o.label.toLowerCase(), o]));

    let created = 0;
    let reused = 0;
    let repointed = 0;
    let wouldRepoint = 0;
    for (const w of workTypes) {
      const count = posts.filter((t) => String(t.details.workType) === String(w._id)).length;
      let target = byLabel.get(w.label.toLowerCase());
      const isNew = !target;
      if (target) reused += 1;
      else {
        created += 1;
        target = {
          _id: new mongoose.Types.ObjectId(),
          list: "post_type",
          label: w.label,
          icon: null,
          platforms: w.platforms ?? [],
          template: "general",
          order: w.order ?? 0,
          active: w.active !== false,
          createdBy: w.createdBy,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        if (APPLY) await options.insertOne(target);
        byLabel.set(w.label.toLowerCase(), target);
      }
      console.log(`   “${w.label}” (${(w.platforms ?? []).length} platform) → ${isNew ? "new" : "existing"} Post Type ${target._id}: ${count} post(s)`);
      wouldRepoint += count;
      if (APPLY) {
        const res = await tasks.updateMany({ type: "post", "details.workType": w._id }, { $set: { "details.workType": target._id } });
        repointed += res.modifiedCount;
      }
    }

    console.log(
      `\nPost Types: ${APPLY ? "created" : "would create"} ${created}, ${APPLY ? "reused" : "would reuse"} ${reused} (same label).` +
        `\nPost tasks: ${APPLY ? `re-pointed ${repointed}` : `would re-point ${wouldRepoint}`}.`
    );
    const graphics = await tasks.countDocuments({ type: "graphic", "details.workType": { $ne: null } });
    console.log(`Graphic tasks with a Work Type (untouched): ${graphics}.`);
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
