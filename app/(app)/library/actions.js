"use server";

// Every export of a "use server" module is a public POST endpoint.
// Content Library "ใช้เป็น Related Asset" (round 69). Each action re-reads the
// viewer and re-checks everything on the server:
//   - the asset is a library item (finished Clip / Graphic / Photo / Article);
//   - the target is a Post / Article the viewer may EDIT — the same rule as the
//     task edit form (lib/projects/access.js canEditTask: admin, project owner or
//     the task's creator; never in a cancelled project; standalone included);
//   - the asset is not already listed, and the list stays ≤ 20 (lib/library/rules.js
//     canAppendAsset).
// The append then follows the existing edit path: the list is written, an Activity
// "assets_changed" entry is logged (lib/tasks/activity.js editEntries), and the
// target's รอชิ้นงาน → รอเผยแพร่ re-check runs (lib/tasks/assetFlowStore.js). Its
// Status Asset is derived from the list at display time, as today.

import mongoose from "mongoose";
import { refresh } from "next/cache";
import dbConnect from "@/lib/db";
import { ARCHIVE_READ_ONLY, isArchived } from "@/lib/archive/scope";
import { canAppendAsset, isLibraryItem } from "@/lib/library/rules";
import { STANDALONE_PROJECT, canEditTask, getProjectViewer, visibleProjectsFilter } from "@/lib/projects/access";
import { logActivity, editEntries } from "@/lib/tasks/activity";
import { recheckAssetTask } from "@/lib/tasks/assetFlowStore";
import { RELATED_ASSETS_MAX } from "@/lib/tasks/assets";
import { statusInfo } from "@/lib/tasks/types";
import Project from "@/models/Project";
import Task from "@/models/Task";

const TARGET_TYPES = ["post", "article"];
const STOP = ["cancelled", "stopped"];
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const fail = (error) => ({ ok: false, error });

async function loadAsset(id) {
  if (!mongoose.isValidObjectId(id)) return null;
  const asset = await Task.findById(id).select("type status title").lean();
  return isLibraryItem(asset) ? asset : null;
}

/** Post / Article tasks the viewer can edit that don't list this asset yet (max 20). */
export async function searchAssetTargetsAction(assetId, query) {
  const viewer = await getProjectViewer();
  if (!viewer) return { ok: false, error: "เซสชันหมดอายุ กรุณาเข้าสู่ระบบอีกครั้ง", rows: [] };
  await dbConnect();
  const asset = await loadAsset(String(assetId ?? ""));
  if (!asset) return { ok: false, error: "ไม่พบชิ้นงานนี้ในคลัง", rows: [] };

  const projects = await Project.find(visibleProjectsFilter(viewer)).select("name owner members status").lean();
  const byId = new Map(projects.map((p) => [String(p._id), p]));
  const q = String(query ?? "").trim().slice(0, 100);
  const tasks = await Task.find({
    type: { $in: TARGET_TYPES },
    status: { $nin: STOP },
    archive: { $ne: true }, // round 97: archive posts / articles are read-only
    $or: [{ project: { $in: projects.map((p) => p._id) } }, { project: null }],
    "details.relatedAssets": { $ne: asset._id },
    [`details.relatedAssets.${RELATED_ASSETS_MAX - 1}`]: { $exists: false },
    ...(q ? { title: new RegExp(escapeRegex(q), "i") } : {}),
  })
    .select("title type status project createdBy")
    .sort({ updatedAt: -1 })
    .limit(200)
    .lean();

  const rows = tasks
    .filter((t) => canEditTask(viewer, t.project ? byId.get(String(t.project)) : STANDALONE_PROJECT, t))
    .slice(0, 20)
    .map((t) => ({
      id: String(t._id),
      title: t.title,
      type: t.type,
      scope: t.project ? byId.get(String(t.project))?.name ?? "—" : "งานเดี่ยว",
      statusLabel: statusInfo(t.type, t.status).label,
    }));
  return { ok: true, rows };
}

/** Append the asset to one Post / Article's Related Assets. */
export async function addRelatedAssetAction(assetId, targetId) {
  const viewer = await getProjectViewer();
  if (!viewer) return fail("เซสชันหมดอายุ กรุณาเข้าสู่ระบบอีกครั้ง");
  await dbConnect();
  const asset = await loadAsset(String(assetId ?? ""));
  if (!asset) return fail("ไม่พบชิ้นงานนี้ในคลัง");
  if (!mongoose.isValidObjectId(String(targetId ?? ""))) return fail("ไม่พบงานที่เลือก");
  const target = await Task.findById(targetId).lean();
  if (!target) return fail("ไม่พบงานที่เลือก");
  if (isArchived(target)) return fail(ARCHIVE_READ_ONLY); // round 97
  const project = target.project ? await Project.findById(target.project).lean() : STANDALONE_PROJECT;
  const canEdit = !!project && canEditTask(viewer, project, target);
  const rule = canAppendAsset(target, asset, { canEdit });
  if (!rule.ok) return fail(rule.error);

  // Conditional write: a parallel add (or a full list) can't sneak past the checks.
  const res = await Task.updateOne(
    { _id: target._id, "details.relatedAssets": { $ne: asset._id }, [`details.relatedAssets.${RELATED_ASSETS_MAX - 1}`]: { $exists: false } },
    { $push: { "details.relatedAssets": asset._id }, $set: { updatedBy: viewer.id } }
  );
  if (!res.modifiedCount) return fail("งานนี้มีชิ้นงานนี้อยู่แล้ว หรือมี Related Assets ครบแล้ว");

  const details = { ...(target.details ?? {}), relatedAssets: [...(target.details?.relatedAssets ?? []), asset._id] };
  await logActivity(editEntries(target, { ...target, details }, { actor: viewer.id }));
  await recheckAssetTask({ ...target, details });
  refresh();
  return { ok: true, task: { id: String(target._id), title: target.title } };
}
