"use server";

// Every export of a "use server" module is a public POST endpoint.
// Export ONLY the task-option actions; helpers stay module-private.
//
// Full access only (superadmin or manager): each action re-reads the caller from the DB
// (authorizeFullAccess) and validates every field itself.

import mongoose from "mongoose";
import { refresh } from "next/cache";
import { syncMsdbRefs } from "@/lib/msdbSync";
import { setNextFolderNumber } from "@/lib/tasks/folderCounter";
import { escapeRegex } from "@/lib/projects/rules";
import { authorizeFullAccess } from "@/lib/team";
import { PLATFORM_MARK_KEYS, TASK_OPTION_LABEL_MAX, WORK_TYPE_PLATFORMS_MAX, getOptionList } from "@/lib/tasks/options";
import { EXTERNAL_NAME_MAX, EXTERNAL_NOTE_MAX, cleanExternalName, externalNameKey } from "@/lib/tasks/production";
import ExternalPerson from "@/models/ExternalPerson";
import Task from "@/models/Task";
import TaskOption from "@/models/TaskOption";
import PostPlaylist from "@/models/PostPlaylist";
import PostTagPreset from "@/models/PostTagPreset";
import { getRelatedRef, searchRelated } from "@/lib/msdb";
import { RELATED_KINDS } from "@/lib/tasks/related";
import {
  POST_TEMPLATE_KEYS,
  PRESET_NAME_MAX,
  PRESET_RELATED_MAX,
  TAGS_MAX,
  cleanPlaylistName,
  normalizeTags,
  playlistKey,
} from "@/lib/tasks/postWording";

const fail = (error) => ({ ok: false, error });
const linkedMessage = (n) =>
  `Linked to ${n} work / post type${n === 1 ? "" : "s"} — unlink ${n === 1 ? "it" : "them"} or deactivate the platform instead.`;
// Lists whose options link to platforms (round 62: + Post Type).
const PLATFORM_LINKED_LISTS = ["work_type", "post_type"];
const str = (v) => (typeof v === "string" ? v : "");

async function findOption(formData) {
  const id = str(formData.get("id"));
  if (!mongoose.isValidObjectId(id)) return null;
  return TaskOption.findById(id).lean();
}

/**
 * Work Type → linked platforms: ≥ 1, each an existing option of the `platform`
 * list (active or inactive). Returns { platforms: ObjectId[] } or { error }.
 */
async function readPlatforms(formData) {
  const ids = [...new Set(formData.getAll("platforms").map(str).filter(Boolean))];
  if (ids.length === 0) return { error: "Choose at least one platform." };
  if (ids.length > WORK_TYPE_PLATFORMS_MAX) return { error: `Choose at most ${WORK_TYPE_PLATFORMS_MAX} platforms.` };
  if (!ids.every((id) => mongoose.isValidObjectId(id))) return { error: "Choose platforms from the list." };
  const found = await TaskOption.countDocuments({ _id: { $in: ids }, list: "platform" });
  if (found !== ids.length) return { error: "One of those platforms no longer exists. Reload and try again." };
  return { platforms: ids.map((id) => new mongoose.Types.ObjectId(id)) };
}

/** Label (+ icon / platforms for lists that have them); duplicate labels in a list (any case) are rejected. */
async function readFields(formData, list, selfId = null) {
  const label = str(formData.get("label")).trim();
  if (!label) return { error: "Label is required." };
  if (label.length > TASK_OPTION_LABEL_MAX) return { error: `Use at most ${TASK_OPTION_LABEL_MAX} characters.` };
  const dup = await TaskOption.exists({
    list: list.key,
    label: new RegExp(`^${escapeRegex(label)}$`, "i"),
    ...(selfId ? { _id: { $ne: selfId } } : {}),
  });
  if (dup) return { error: `“${label}” already exists in ${list.label}.` };
  let icon = null;
  if (list.hasIcon) {
    icon = str(formData.get("icon"));
    if (!PLATFORM_MARK_KEYS.includes(icon)) return { error: "Choose an icon." };
  }
  let platforms;
  if (list.hasPlatforms) {
    const read = await readPlatforms(formData);
    if (read.error) return { error: read.error };
    platforms = read.platforms;
  }
  // Post Type (round 62): the wording template is required.
  let template;
  if (list.hasTemplate) {
    template = str(formData.get("template"));
    if (!POST_TEMPLATE_KEYS.includes(template)) return { error: "Choose a wording template (รูปแบบช่องกรอก)." };
  }
  return { label, icon, platforms, template };
}

export async function createTaskOptionAction(formData) {
  const caller = await authorizeFullAccess();
  if (caller.error) return fail(caller.error);

  const list = getOptionList(str(formData.get("list")));
  if (!list) return fail("Unknown list.");
  const fields = await readFields(formData, list);
  if (fields.error) return fail(fields.error);

  const last = await TaskOption.findOne({ list: list.key }).sort({ order: -1 }).select("order").lean();
  try {
    await TaskOption.create({
      list: list.key,
      label: fields.label,
      icon: fields.icon,
      ...(list.hasPlatforms ? { platforms: fields.platforms } : {}),
      ...(list.hasTemplate ? { template: fields.template } : {}),
      order: (last?.order ?? 0) + 1,
      active: true,
      createdBy: caller.me._id,
    });
  } catch (err) {
    if (err?.code === 11000) return fail(`“${fields.label}” already exists in ${list.label}.`);
    throw err;
  }
  refresh();
  return { ok: true };
}

export async function updateTaskOptionAction(formData) {
  const caller = await authorizeFullAccess();
  if (caller.error) return fail(caller.error);

  const option = await findOption(formData);
  if (!option) return fail("That option no longer exists.");
  const list = getOptionList(option.list);
  const fields = await readFields(formData, list, option._id);
  if (fields.error) return fail(fields.error);

  try {
    // platforms only exists on lists with hasPlatforms; strip it everywhere else.
    const set = {
      label: fields.label,
      icon: fields.icon,
      ...(list.hasPlatforms ? { platforms: fields.platforms } : {}),
      ...(list.hasTemplate ? { template: fields.template } : {}),
    };
    const unset = { ...(list.hasPlatforms ? {} : { platforms: 1 }), ...(list.hasTemplate ? {} : { template: 1 }) };
    const update = Object.keys(unset).length ? { $set: set, $unset: unset } : { $set: set };
    await TaskOption.updateOne({ _id: option._id }, update, { runValidators: true });
  } catch (err) {
    if (err?.code === 11000) return fail(`“${fields.label}” already exists in ${list.label}.`);
    throw err;
  }
  refresh();
  return { ok: true };
}

/** Active ⇄ inactive. Inactive options leave pickers but still show on tasks using them. */
export async function toggleTaskOptionAction(formData) {
  const caller = await authorizeFullAccess();
  if (caller.error) return fail(caller.error);

  const option = await findOption(formData);
  if (!option) return fail("That option no longer exists.");
  await TaskOption.updateOne({ _id: option._id }, { $set: { active: !option.active } });
  refresh();
  return { ok: true };
}

/** Move one step up/down within its list (swaps `order` with the neighbour). */
export async function moveTaskOptionAction(formData) {
  const caller = await authorizeFullAccess();
  if (caller.error) return fail(caller.error);

  const option = await findOption(formData);
  if (!option) return fail("That option no longer exists.");
  const up = str(formData.get("direction")) === "up";

  // Normalise orders to 1..n first, so duplicates/gaps can't block a swap.
  const all = await TaskOption.find({ list: option.list }).sort({ order: 1, label: 1 }).select("_id").lean();
  const ids = all.map((o) => o._id.toString());
  const i = ids.indexOf(option._id.toString());
  const j = up ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= ids.length) return { ok: true };
  [ids[i], ids[j]] = [ids[j], ids[i]];
  await TaskOption.bulkWrite(ids.map((id, n) => ({ updateOne: { filter: { _id: id }, update: { $set: { order: n + 1 } } } })));
  refresh();
  return { ok: true };
}

/** Delete, unless any task references it (then suggest deactivating). */
export async function deleteTaskOptionAction(formData) {
  const caller = await authorizeFullAccess();
  if (caller.error) return fail(caller.error);

  const option = await findOption(formData);
  if (!option) return fail("That option no longer exists.");
  // A platform linked from any work type can't be deleted (deactivating keeps links).
  if (option.list === "platform") {
    const linked = await TaskOption.countDocuments({ list: { $in: PLATFORM_LINKED_LISTS }, platforms: option._id });
    if (linked > 0) return fail(linkedMessage(linked));
  }
  const used = await Task.countDocuments({
    $or: [
      { "details.videoType": option._id },
      { "details.platforms": option._id },
      { "details.platform": option._id },
      { "details.workType": option._id },
      { "details.articleType": option._id },
      { "details.photoType": option._id },
    ],
  });
  if (used > 0) {
    return fail(
      `${used} task${used === 1 ? " uses" : "s use"} “${option.label}”, so it can't be deleted. Deactivate it instead — it will leave the pickers but stay on those tasks.`
    );
  }
  await TaskOption.deleteOne({ _id: option._id });
  refresh();
  return { ok: true };
}

/**
 * Folder ID "next number" for the current Bangkok month + one issuing suffix
 * (lib/tasks/folderCounter.js). Rejects a number the system already issued.
 */
export async function setNextFolderNumberAction(formData) {
  const caller = await authorizeFullAccess();
  if (caller.error) return fail(caller.error);

  const raw = str(formData.get("next")).trim();
  const next = /^\d{1,6}$/.test(raw) ? Number(raw) : NaN;
  const res = await setNextFolderNumber(str(formData.get("suffix")), next);
  if (!res.ok) return fail(res.error);
  refresh();
  return { ok: true, nextId: res.nextId };
}

// ── External Presenters (round 38) ───────────────────────────────────────

async function findExternalPerson(formData) {
  const id = str(formData.get("id"));
  if (!mongoose.isValidObjectId(id)) return null;
  return ExternalPerson.findById(id).lean();
}

/** Tasks whose Presenters include this external person. */
const externalUsage = (id) =>
  Task.countDocuments({ $or: [{ "details.presenters": { $elemMatch: { kind: "external", id } } }, { "details.presentersSecondary": { $elemMatch: { kind: "external", id } } }] });

/** Rename + note. The new name's nameKey must stay unique (case/space-insensitive). */
export async function updateExternalPersonAction(formData) {
  const caller = await authorizeFullAccess();
  if (caller.error) return fail(caller.error);

  const person = await findExternalPerson(formData);
  if (!person) return fail("That person no longer exists.");
  const name = cleanExternalName(formData.get("name"));
  if (!name) return fail("Name is required.");
  if (name.length > EXTERNAL_NAME_MAX) return fail(`Use at most ${EXTERNAL_NAME_MAX} characters.`);
  const note = str(formData.get("note")).trim();
  if (note.length > EXTERNAL_NOTE_MAX) return fail(`Keep the note to ${EXTERNAL_NOTE_MAX} characters.`);
  const nameKey = externalNameKey(name);
  if (await ExternalPerson.exists({ nameKey, _id: { $ne: person._id } })) return fail(`“${name}” already exists.`);
  try {
    await ExternalPerson.updateOne({ _id: person._id }, { $set: { name, nameKey, note } });
  } catch (err) {
    if (err?.code === 11000) return fail(`“${name}” already exists.`);
    throw err;
  }
  refresh();
  return { ok: true };
}

/** Active ↔ inactive (inactive: hidden from the picker, still shown on tasks). */
export async function toggleExternalPersonAction(formData) {
  const caller = await authorizeFullAccess();
  if (caller.error) return fail(caller.error);

  const person = await findExternalPerson(formData);
  if (!person) return fail("That person no longer exists.");
  await ExternalPerson.updateOne({ _id: person._id }, { $set: { active: !person.active } });
  refresh();
  return { ok: true };
}

/** Delete, only while no task uses them (else suggest deactivating). */
export async function deleteExternalPersonAction(formData) {
  const caller = await authorizeFullAccess();
  if (caller.error) return fail(caller.error);

  const person = await findExternalPerson(formData);
  if (!person) return fail("That person no longer exists.");
  const used = await externalUsage(person._id);
  if (used > 0) {
    return fail(`${used} task${used === 1 ? " uses" : "s use"} “${person.name}”, so they can't be deleted. Deactivate them instead.`);
  }
  await ExternalPerson.deleteOne({ _id: person._id });
  refresh();
  return { ok: true };
}

// ── Playlists (round 62) ──────────────────────────────────────────────────

async function findPlaylist(formData) {
  const id = str(formData.get("id"));
  if (!mongoose.isValidObjectId(id)) return null;
  return PostPlaylist.findById(id).lean();
}

/** Add (admin) — names are usually created from a Post on save. */
export async function createPlaylistAction(formData) {
  const caller = await authorizeFullAccess();
  if (caller.error) return fail(caller.error);
  const name = cleanPlaylistName(formData.get("name"));
  if (!name) return fail("Name is required.");
  const nameKey = playlistKey(name);
  if (await PostPlaylist.exists({ nameKey })) return fail(`“${name}” already exists.`);
  const last = await PostPlaylist.findOne().sort({ order: -1 }).select("order").lean();
  try {
    await PostPlaylist.create({ name, nameKey, active: true, order: (last?.order ?? 0) + 1, createdBy: caller.me._id });
  } catch (err) {
    if (err?.code === 11000) return fail(`“${name}” already exists.`);
    throw err;
  }
  refresh();
  return { ok: true };
}

/** Rename (tasks store ids, so the new name shows everywhere). */
export async function renamePlaylistAction(formData) {
  const caller = await authorizeFullAccess();
  if (caller.error) return fail(caller.error);
  const playlist = await findPlaylist(formData);
  if (!playlist) return fail("That playlist no longer exists.");
  const name = cleanPlaylistName(formData.get("name"));
  if (!name) return fail("Name is required.");
  const nameKey = playlistKey(name);
  if (await PostPlaylist.exists({ nameKey, _id: { $ne: playlist._id } })) return fail(`“${name}” already exists.`);
  try {
    await PostPlaylist.updateOne({ _id: playlist._id }, { $set: { name, nameKey } });
  } catch (err) {
    if (err?.code === 11000) return fail(`“${name}” already exists.`);
    throw err;
  }
  refresh();
  return { ok: true };
}

/** Active ⇄ inactive (inactive: hidden from the picker, still shown on tasks). */
export async function togglePlaylistAction(formData) {
  const caller = await authorizeFullAccess();
  if (caller.error) return fail(caller.error);
  const playlist = await findPlaylist(formData);
  if (!playlist) return fail("That playlist no longer exists.");
  await PostPlaylist.updateOne({ _id: playlist._id }, { $set: { active: !playlist.active } });
  refresh();
  return { ok: true };
}

/** Swap with the neighbour (orders normalised to 1..n first). */
async function moveIn(Model, doc, up) {
  const all = await Model.find().sort({ order: 1, name: 1 }).select("_id").lean();
  const ids = all.map((o) => o._id.toString());
  const i = ids.indexOf(doc._id.toString());
  const j = up ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= ids.length) return;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  await Model.bulkWrite(ids.map((id, n) => ({ updateOne: { filter: { _id: id }, update: { $set: { order: n + 1 } } } })));
}

export async function movePlaylistAction(formData) {
  const caller = await authorizeFullAccess();
  if (caller.error) return fail(caller.error);
  const playlist = await findPlaylist(formData);
  if (!playlist) return fail("That playlist no longer exists.");
  await moveIn(PostPlaylist, playlist, str(formData.get("direction")) === "up");
  refresh();
  return { ok: true };
}

/** Delete only while no Post uses it (else: deactivate). */
export async function deletePlaylistAction(formData) {
  const caller = await authorizeFullAccess();
  if (caller.error) return fail(caller.error);
  const playlist = await findPlaylist(formData);
  if (!playlist) return fail("That playlist no longer exists.");
  const used = await Task.countDocuments({ "details.playlists": playlist._id });
  if (used > 0) {
    return fail(
      `${used} task${used === 1 ? " uses" : "s use"} “${playlist.name}”, so it can't be deleted. Deactivate it instead — it will leave the picker but stay on those tasks.`
    );
  }
  await PostPlaylist.deleteOne({ _id: playlist._id });
  refresh();
  return { ok: true };
}

// ── Tag Presets (round 62) ───────────────────────────────────────────────

async function findPreset(formData) {
  const id = str(formData.get("id"));
  if (!mongoose.isValidObjectId(id)) return null;
  return PostTagPreset.findById(id).lean();
}

/** Related items (JSON [{ kind, refId }]) → stored snapshots from the MSDB mirror; or { error }. */
async function readPresetRelated(raw) {
  let list;
  try {
    list = JSON.parse(str(raw) || "[]");
  } catch {
    return { error: "Choose related items from the list." };
  }
  if (!Array.isArray(list)) return { error: "Choose related items from the list." };
  const seen = new Set();
  const items = [];
  for (const r of list) {
    const kind = str(r?.kind);
    const refId = str(r?.refId);
    if (!RELATED_KINDS.includes(kind) || !refId) return { error: "Choose related items from the list." };
    if (seen.has(`${kind}:${refId}`)) continue;
    seen.add(`${kind}:${refId}`);
    items.push({ kind, refId });
  }
  if (items.length > PRESET_RELATED_MAX) return { error: `Choose at most ${PRESET_RELATED_MAX} related items.` };
  const related = [];
  for (const it of items) {
    const ref = await getRelatedRef(it.kind, it.refId).catch(() => null);
    if (!ref) return { error: "One of the related items no longer exists. Remove it and try again." };
    related.push({
      kind: it.kind,
      refId: it.refId,
      snapshot: { code: ref.code ?? "", name: ref.name ?? "", iconUrl: ref.iconUrl ?? null, isInhouse: !!ref.isInhouse },
    });
  }
  return { related };
}

async function readPresetFields(formData, selfId = null) {
  const name = str(formData.get("name")).replace(/\s+/g, " ").trim();
  if (!name) return { error: "Name is required." };
  if (name.length > PRESET_NAME_MAX) return { error: `Use at most ${PRESET_NAME_MAX} characters.` };
  const nameKey = name.toLowerCase();
  if (await PostTagPreset.exists({ nameKey, ...(selfId ? { _id: { $ne: selfId } } : {}) })) return { error: `“${name}” already exists.` };
  let tags;
  try {
    tags = normalizeTags(JSON.parse(str(formData.get("tags")) || "[]"));
  } catch {
    return { error: "Enter the tags again." };
  }
  if (!tags.length) return { error: "Add at least one tag." };
  if (tags.length > TAGS_MAX) return { error: `Use at most ${TAGS_MAX} tags.` };
  const rel = await readPresetRelated(formData.get("related"));
  if (rel.error) return { error: rel.error };
  return { name, nameKey, tags, related: rel.related };
}

/** Add (no id) or edit (id) a Tag Preset. */
export async function savePresetAction(formData) {
  const caller = await authorizeFullAccess();
  if (caller.error) return fail(caller.error);
  const editing = !!str(formData.get("id"));
  const existing = editing ? await findPreset(formData) : null;
  if (editing && !existing) return fail("That preset no longer exists.");
  const f = await readPresetFields(formData, existing?._id ?? null);
  if (f.error) return fail(f.error);
  try {
    if (existing) {
      await PostTagPreset.updateOne({ _id: existing._id }, { $set: { name: f.name, nameKey: f.nameKey, tags: f.tags, related: f.related } });
    } else {
      const last = await PostTagPreset.findOne().sort({ order: -1 }).select("order").lean();
      await PostTagPreset.create({ ...f, active: true, order: (last?.order ?? 0) + 1, createdBy: caller.me._id });
    }
  } catch (err) {
    if (err?.code === 11000) return fail(`“${f.name}” already exists.`);
    throw err;
  }
  refresh();
  return { ok: true };
}

export async function togglePresetAction(formData) {
  const caller = await authorizeFullAccess();
  if (caller.error) return fail(caller.error);
  const preset = await findPreset(formData);
  if (!preset) return fail("That preset no longer exists.");
  await PostTagPreset.updateOne({ _id: preset._id }, { $set: { active: !preset.active } });
  refresh();
  return { ok: true };
}

export async function movePresetAction(formData) {
  const caller = await authorizeFullAccess();
  if (caller.error) return fail(caller.error);
  const preset = await findPreset(formData);
  if (!preset) return fail("That preset no longer exists.");
  await moveIn(PostTagPreset, preset, str(formData.get("direction")) === "up");
  refresh();
  return { ok: true };
}

/** Presets aren't referenced by tasks (their tags are copied in), so delete is free. */
export async function deletePresetAction(formData) {
  const caller = await authorizeFullAccess();
  if (caller.error) return fail(caller.error);
  const preset = await findPreset(formData);
  if (!preset) return fail("That preset no longer exists.");
  await PostTagPreset.deleteOne({ _id: preset._id });
  refresh();
  return { ok: true };
}

/** Tag Preset "Related" search (the task Related picker's search, admin-scoped). */
export async function searchPresetRelatedAction(type, q) {
  const caller = await authorizeFullAccess();
  if (caller.error) return fail(caller.error);
  try {
    return { ok: true, results: await searchRelated({ type: str(type), q: str(q) }) };
  } catch {
    return fail("Search is unavailable right now.");
  }
}

/** "Sync now": refresh the MSDB mirror (Related pickers) from the MSDB API. */
export async function syncMsdbNowAction() {
  const caller = await authorizeFullAccess();
  if (caller.error) return fail(caller.error);

  const result = await syncMsdbRefs({ reason: "manual" });
  refresh();
  if (result.skipped) return fail("A sync is already running. Try again in a couple of minutes.");
  if (!result.ok) return fail(`Some lists didn't sync: ${result.error}`);
  return { ok: true };
}
