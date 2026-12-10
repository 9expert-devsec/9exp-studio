// Round 96 — READ-ONLY snapshot of the Studio data the AppSheet import maps onto.
// Only find() / countDocuments() through the raw driver; autoIndex / autoCreate
// are off so connecting can never create an index or a collection. Nothing here
// writes. (The later --apply round adds its own writer; this module stays read-only.)

import mongoose from "mongoose";

const READ_ONLY = { autoIndex: false, autoCreate: false, bufferCommands: false };

/** Host + database name of a Mongo URI (never the credentials). */
export function describeUri(uri, dbName) {
  const u = new URL(String(uri).replace(/^mongodb(\+srv)?:/, "http:"));
  return { host: u.hostname, db: dbName || u.pathname.slice(1) || "(none)" };
}

export async function loadStudioSnapshot({ uri, dbName }) {
  const conn = await mongoose.createConnection(uri, { dbName, ...READ_ONLY }).asPromise();
  try {
    const db = conn.db;
    const all = (name, filter, projection) => db.collection(name).find(filter, { projection }).toArray();
    // Round 98A: the snapshot is "Studio as it was" — anything a previous --apply
    // wrote (legacy.source "appsheet") is left out, so a re-run plans exactly the
    // same records (idempotency) instead of seeing its own output as collisions.
    const notImported = { "legacy.source": { $ne: "appsheet" } };
    const [users, options, refs, tasks, folders, counters, projects, titled, counts] = await Promise.all([
      all("users", notImported, { email: 1, name: 1, isActive: 1, role: 1 }),
      all("task_options", {}, { list: 1, label: 1, active: 1, icon: 1, platforms: 1, template: 1 }),
      all("msdb_refs", { kind: { $in: ["program", "skill"] } }, { kind: 1, msdbId: 1, code: 1, name: 1, iconUrl: 1, active: 1 }),
      all("tasks", { folderId: { $type: "string" }, ...notImported }, { folderId: 1, type: 1, title: 1, project: 1, status: 1 }),
      all("task_folders", notImported, { folderId: 1, suffix: 1, project: 1 }),
      all("folder_counters", {}, { key: 1, seq: 1 }),
      all("projects", notImported, { name: 1, status: 1 }),
      // Round 98A: Studio clips carry no Folder ID — the team writes the AppSheet ID
      // at the start of the TITLE ("2611-007Y Claude Code …"). Those count as
      // "already in Studio" too (D2, same type only — see plan.mjs).
      all("tasks", { title: /^\s*\d{4}-?\d{3,}[A-Za-z]{1,2}\b/, ...notImported }, { title: 1, type: 1, folderId: 1, project: 1 }),
      Promise.all(["tasks", "projects", "contents", "users"].map(async (c) => [c, await db.collection(c).countDocuments()])),
    ]);
    return { users, options, refs, tasks, folders, counters, projects, titled, counts: Object.fromEntries(counts) };
  } finally {
    await conn.close();
  }
}
