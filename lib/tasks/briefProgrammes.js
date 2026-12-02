// Saved "รายการ" names (round 62.2) — DB side. Server only. The same pattern as
// the saved external presenters (lib/tasks/externalPeople.js resolvePresenters).
// Pure rules: lib/tasks/briefRef.js (readBriefInput, programmeEntries).

import "server-only";
import mongoose from "mongoose";
import { cleanExternalName, externalNameKey } from "@/lib/tasks/production";
import BriefProgramme from "@/models/BriefProgramme";

const idOf = (v) => (v ? String(v) : "");

/**
 * Picker entries ([{ id } | { name }], ids already checked) → BriefProgramme ids.
 * A new name reuses the entry with the same nameKey (atomic upsert: never a
 * duplicate, also under concurrent saves). Duplicates are merged, order kept.
 */
export async function resolveProgrammes(entries, createdBy) {
  const out = [];
  const seen = new Set();
  for (const e of entries ?? []) {
    let id = e?.id ? idOf(e.id) : "";
    if (!id) {
      const name = cleanExternalName(e?.name);
      if (!name) continue;
      const nameKey = externalNameKey(name);
      let doc;
      try {
        doc = await BriefProgramme.findOneAndUpdate(
          { nameKey },
          { $setOnInsert: { name, nameKey, active: true, createdBy } },
          { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
        ).lean();
      } catch (err) {
        if (err?.code !== 11000) throw err; // two saves inserting the same name: read the winner
        doc = await BriefProgramme.findOne({ nameKey }).lean();
      }
      id = idOf(doc._id);
    }
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(new mongoose.Types.ObjectId(id));
  }
  return out;
}

/** id → { id, name, active } for these ids (any state). */
export async function programmesById(ids) {
  const list = [...new Set((ids ?? []).map(idOf))].filter((id) => mongoose.isValidObjectId(id));
  if (!list.length) return new Map();
  const docs = await BriefProgramme.find({ _id: { $in: list } }).select("name active").lean();
  return new Map(docs.map((d) => [idOf(d._id), { id: idOf(d._id), name: d.name, active: !!d.active }]));
}

/** The picker's saved names: active ones + the ones this task keeps, by name. */
export async function programmeOptions(keepIds = []) {
  const keep = keepIds.map(idOf).filter((id) => mongoose.isValidObjectId(id));
  const docs = await BriefProgramme.find({ $or: [{ active: true }, { _id: { $in: keep } }] })
    .select("name active")
    .sort({ name: 1 })
    .limit(1000)
    .lean();
  return docs.map((d) => ({ id: idOf(d._id), name: d.name, active: !!d.active }));
}
