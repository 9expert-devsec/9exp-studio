"use server";

// Every export of a "use server" module is a public POST endpoint.
// Export ONLY the project actions below; helpers stay module-private.
//
// Every action re-reads the viewer from the DB (getProjectViewer: active, no pending
// password change; "admin" = superadmin) and re-checks project access itself
// (lib/projects/access.js). Hiding buttons in the UI is only a convenience.
// Round 73: a project CAN be deleted (owner / Manager / superadmin), with
// everything in it — deleteProjectAction (lib/projects/deleteStore.js).

import mongoose from "mongoose";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import {
  canCancel,
  canCreate,
  canEdit,
  canReopen,
  DENIED,
  projectForWrite,
  projectScopeMessage,
  getProjectViewer,
} from "@/lib/projects/access";
import { appendedSortOrder, validateReorder } from "@/lib/projects/order";
import { PROJECT_PIN_MAX, escapeRegex } from "@/lib/projects/rules";
import { reopenedStatus } from "@/lib/projects/status";
import { projectTaskCounts } from "@/lib/projects/progress";
import { parseProjectForm } from "@/lib/projects/validate";
import { canDeleteProject, typedNameMatches } from "@/lib/projects/deleteRules";
import { deleteProjectCascade, projectDeleteSummary } from "@/lib/projects/deleteStore";
import Project from "@/models/Project";
import ProjectPin from "@/models/ProjectPin";
import User from "@/models/User";

const fail = (error, fieldErrors) => ({ ok: false, error, ...(fieldErrors ? { fieldErrors } : {}) });
const str = (v) => (typeof v === "string" ? v : "");
const SIGNED_OUT = "Your session has expired. Please sign in again.";
// Round 77: Thai; "not found" vs "not yours" via access.js projectForWrite.
const NOT_ALLOWED = DENIED.projectOwner;
const CHECK_FIELDS = "Please fix the highlighted fields.";

export async function createProjectAction(formData) {
  const viewer = await getProjectViewer();
  if (!canCreate(viewer)) return fail(SIGNED_OUT);

  const parsed = await parseProjectForm(formData, { ownerId: viewer.id });
  if (parsed.errors) return fail(CHECK_FIELDS, parsed.errors);

  // Owner and creator are always the viewer; status always starts "open".
  const project = await Project.create({
    ...parsed.values,
    owner: viewer.id,
    createdBy: viewer.id,
    status: "open",
  });

  redirect(`/projects/${project._id}`);
}

export async function updateProjectAction(formData) {
  const viewer = await getProjectViewer();
  if (!viewer) return fail(SIGNED_OUT);

  const found = await projectForWrite(viewer, str(formData.get("id")));
  if (found.error) return fail(projectScopeMessage(found.error));
  const { project } = found;
  if (!canEdit(viewer, project)) return fail(NOT_ALLOWED);

  const parsed = await parseProjectForm(formData, {
    ownerId: project.owner,
    existingMembers: project.members ?? [],
  });
  if (parsed.errors) return fail(CHECK_FIELDS, parsed.errors);

  // Owner, status and cancellation fields are not editable here. parsed.values.type
  // is always "campaign", so a legacy "ongoing" project is normalised on this save.
  await Project.updateOne({ _id: project._id }, { $set: parsed.values }, { runValidators: true });

  redirect(`/projects/${project._id}`);
}

export async function cancelProjectAction(formData) {
  const viewer = await getProjectViewer();
  if (!viewer) return fail(SIGNED_OUT);

  const found = await projectForWrite(viewer, str(formData.get("id")));
  if (found.error) return fail(projectScopeMessage(found.error));
  const { project } = found;
  if (!canCancel(viewer, project)) {
    return fail(project.status === "cancelled" ? "This project is already cancelled." : NOT_ALLOWED);
  }

  await Project.updateOne(
    { _id: project._id, status: { $ne: "cancelled" } },
    { $set: { status: "cancelled", cancelledAt: new Date(), cancelledBy: viewer.id } }
  );

  refresh();
  return { ok: true };
}

export async function reopenProjectAction(formData) {
  const viewer = await getProjectViewer();
  if (!viewer) return fail(SIGNED_OUT);

  const found = await projectForWrite(viewer, str(formData.get("id")));
  if (found.error) return fail(projectScopeMessage(found.error));
  const { project } = found;
  if (!canReopen(viewer, project)) {
    return fail(project.status !== "cancelled" ? "This project is not cancelled." : NOT_ALLOWED);
  }

  await Project.updateOne(
    { _id: project._id, status: "cancelled" },
    {
      $set: {
        status: reopenedStatus(await projectTaskCounts(project._id)),
        cancelledAt: null,
        cancelledBy: null,
      },
    }
  );

  refresh();
  return { ok: true };
}

// Pin/unpin for the CURRENT viewer. Max PROJECT_PIN_MAX pins per
// account (server-enforced). A new pin goes last.
export async function togglePinAction(formData) {
  const viewer = await getProjectViewer();
  if (!viewer) return fail(SIGNED_OUT);

  const found = await projectForWrite(viewer, str(formData.get("id")));
  if (found.error) return fail(projectScopeMessage(found.error));
  const { project } = found;

  const removed = await ProjectPin.deleteOne({ account: viewer.id, project: project._id });
  if (removed.deletedCount > 0) {
    refresh();
    return { ok: true, pinned: false };
  }

  const pins = await ProjectPin.find({ account: viewer.id }).select("sortOrder").lean();
  if (pins.length >= PROJECT_PIN_MAX) {
    return fail(`You can pin up to ${PROJECT_PIN_MAX} projects. Unpin one first.`);
  }
  try {
    await ProjectPin.create({ account: viewer.id, project: project._id, sortOrder: appendedSortOrder(pins) });
  } catch (err) {
    if (err?.code !== 11000) throw err; // already pinned (double click): fine
  }

  refresh();
  return { ok: true, pinned: true };
}

// Drag order of the CURRENT viewer's own pins (featured row). The list must be ALL
// their pins, hidden ones included (loadProjectsView pinOrder); writes 1..n.
export async function reorderPinsAction(orderedProjectIds) {
  const viewer = await getProjectViewer();
  if (!viewer) return fail(SIGNED_OUT);

  const pins = await ProjectPin.find({ account: viewer.id }).select("project").lean();
  const check = validateReorder(pins.map((p) => p.project.toString()), orderedProjectIds);
  if (!check.ok) return fail("The pinned list changed. Reload the page and try again.");

  if (check.ids.length) {
    await ProjectPin.bulkWrite(
      check.ids.map((project, i) => ({
        updateOne: { filter: { account: viewer.id, project }, update: { $set: { sortOrder: i + 1 } } },
      }))
    );
  }
  refresh();
  return { ok: true };
}

// Member search for the project form: ACTIVE accounts by name or email, max 8.
// `exclude` (owner + already-selected ids) only narrows results; the save action
// re-validates members and strips the owner regardless.
export async function searchAccountsAction(query, exclude = []) {
  const viewer = await getProjectViewer();
  if (!viewer) return { ok: false, error: SIGNED_OUT, results: [] };

  const q = str(query).trim().slice(0, 100);
  if (!q) return { ok: true, results: [] };

  const excludeIds = (Array.isArray(exclude) ? exclude : [])
    .map(str)
    .filter((id) => mongoose.isValidObjectId(id))
    .slice(0, 200);
  const re = new RegExp(escapeRegex(q), "i");

  const users = await User.find({
    isActive: true,
    _id: { $nin: excludeIds },
    $or: [{ name: re }, { email: re }],
  })
    .select("name email avatar.url")
    .sort({ name: 1 })
    .limit(8)
    .lean();

  return {
    ok: true,
    results: users.map((u) => ({
      id: u._id.toString(),
      name: u.name,
      email: u.email,
      avatarUrl: u.avatar?.url ?? null,
    })),
  };
}

/** Counts for the delete dialog (same permission as the delete). */
export async function projectDeleteSummaryAction(id) {
  const viewer = await getProjectViewer();
  if (!viewer) return fail(SIGNED_OUT);
  const found = await projectForWrite(viewer, str(id));
  if (found.error) return fail(projectScopeMessage(found.error));
  const { project } = found;
  if (!canDeleteProject(viewer, project)) return fail(NOT_ALLOWED);
  return { ok: true, name: project.name, counts: await projectDeleteSummary(project._id) };
}

/**
 * Round 73 — delete the project and everything in it (lib/projects/deleteStore.js:
 * one transaction, outside references cleaned, an audit record kept). Owner,
 * Manager or superadmin; the typed name must equal the project name exactly.
 */
export async function deleteProjectAction(id, typedName) {
  const viewer = await getProjectViewer();
  if (!viewer) return fail(SIGNED_OUT);
  const found = await projectForWrite(viewer, str(id));
  if (found.error) return fail(projectScopeMessage(found.error));
  const { project } = found;
  if (!canDeleteProject(viewer, project)) return fail(NOT_ALLOWED);
  if (!typedNameMatches(str(typedName), project.name)) return fail("พิมพ์ชื่อโปรเจกต์ให้ตรงกันทุกตัวอักษรเพื่อยืนยัน");
  try {
    await deleteProjectCascade({ viewer, project });
  } catch (err) {
    console.error(`[projects] delete ${String(project._id)} failed: ${err?.name ?? "Error"} ${String(err?.message ?? "").slice(0, 200)}`);
    return fail("ลบโปรเจกต์ไม่สำเร็จ ลองใหม่อีกครั้ง (ข้อมูลยังไม่ถูกลบ)");
  }
  return { ok: true, name: project.name };
}
