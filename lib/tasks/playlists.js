// Post Playlists + Tag Presets (round 62) — DB side. Server only. Rules:
// lib/tasks/postWording.js.

import "server-only";
import mongoose from "mongoose";
import { cleanPlaylistName, playlistKey, rankPlaylists } from "@/lib/tasks/postWording";
import PostPlaylist from "@/models/PostPlaylist";
import PostTagPreset from "@/models/PostTagPreset";
import Task from "@/models/Task";

const idOf = (v) => (v ? String(v) : "");

/** playlist id → how many Post tasks use it. */
export async function playlistUsage() {
  const rows = await Task.aggregate([
    { $match: { type: "post", "details.playlists.0": { $exists: true } } },
    { $unwind: "$details.playlists" },
    { $group: { _id: "$details.playlists", tasks: { $addToSet: "$_id" } } },
    { $project: { n: { $size: "$tasks" } } },
  ]);
  return new Map(rows.map((r) => [idOf(r._id), r.n]));
}

/** Picker list: active playlists (+ the ones this task keeps), most-used first. */
export async function playlistsForPicker(keepIds = []) {
  const keep = keepIds.map(idOf).filter((id) => mongoose.isValidObjectId(id));
  const [docs, usage] = await Promise.all([
    PostPlaylist.find({ $or: [{ active: true }, { _id: { $in: keep } }] }).select("name active order").lean(),
    playlistUsage(),
  ]);
  return rankPlaylists(docs.map((p) => ({ id: idOf(p._id), name: p.name, active: !!p.active, order: p.order ?? 0, usedBy: usage.get(idOf(p._id)) ?? 0 }))).map(
    ({ id, name, active, usedBy }) => ({ id, name, active, usedBy })
  );
}

/** Playlist id → name (any state), for Task Detail chips. */
export async function playlistNames(ids) {
  const list = [...new Set((ids ?? []).map(idOf))].filter((id) => mongoose.isValidObjectId(id));
  if (!list.length) return new Map();
  const docs = await PostPlaylist.find({ _id: { $in: list } }).select("name").lean();
  return new Map(docs.map((p) => [idOf(p._id), p.name]));
}

/** Active Tag Presets for the Post form's "เลือก Preset". */
export async function presetsForPicker() {
  const docs = await PostTagPreset.find({ active: true }).sort({ order: 1, name: 1 }).lean();
  return docs.map((p) => ({
    id: idOf(p._id),
    name: p.name,
    tags: p.tags ?? [],
    related: (p.related ?? []).map((r) => ({ kind: r.kind, refId: r.refId, ...r.snapshot })),
  }));
}

/**
 * Parsed playlist entries ([{ id } | { name }], ids already checked) → ObjectIds.
 * A new name reuses a playlist with the same nameKey (any state) or creates it.
 */
export async function resolvePlaylists(entries, createdBy) {
  const out = [];
  for (const e of entries ?? []) {
    // A stored id kept from a hidden template (an ObjectId, not a picker entry).
    if (e instanceof mongoose.Types.ObjectId) {
      out.push(e);
      continue;
    }
    if (e?.id) {
      out.push(new mongoose.Types.ObjectId(String(e.id)));
      continue;
    }
    const name = cleanPlaylistName(e?.name);
    if (!name) continue;
    const nameKey = playlistKey(name);
    let doc = await PostPlaylist.findOne({ nameKey }).select("_id").lean();
    if (!doc) {
      const last = await PostPlaylist.findOne().sort({ order: -1 }).select("order").lean();
      try {
        doc = await PostPlaylist.create({ name, nameKey, active: true, order: (last?.order ?? 0) + 1, createdBy });
      } catch (err) {
        if (err?.code !== 11000) throw err;
        doc = await PostPlaylist.findOne({ nameKey }).select("_id").lean(); // created meanwhile
      }
    }
    if (doc && !out.some((x) => idOf(x) === idOf(doc._id))) out.push(doc._id);
  }
  return out;
}
