// Project access: the ONE place these rules live. Server only.
//
// "Admin" = the same check that gates Team Management: an active user whose DB doc
// has a full-access role (superadmin or manager, lib/permissionRules.js
// isFullAccess) and no pending mustChangePassword (lib/team.js). Per-role
// permissions are still pending, so this stays deliberately simple:
//   canCreate          any signed-in (active) account
//   canView            admin, owner, or member
//   canEdit/Cancel/Reopen  admin or owner
//   list               admin: all; others: owner OR member
//   canAddContent      anyone who can view, while the project is not cancelled
//   canEditContent     admin, project owner, or the content's creator; not cancelled
//   canDeleteContent   same as canEditContent
//   canCreateTask      can view, not cancelled, type enabled, role allows the type
//   canChangeTaskStatus  admin, owner, task creator or assignee; not cancelled
//   canEditTask        admin, owner or task creator; not cancelled
//   canDeleteTask      admin, owner or task creator; not cancelled
//   taskEligibility    who may be assignee / content reviewer / video reviewer
// Every server action re-checks these itself; hiding buttons is only UX.
//
// Round 63 — standalone Post / Article tasks (no project, lib/tasks/standalone.js)
// run through the SAME rules with STANDALONE_PROJECT / STANDALONE_CONTENT in place
// of the project / content docs (ids null, so every task query scoped by them
// matches only tasks with project: null AND content: null):
//   canView            every signed-in user (the Post / Article Management menus
//                      are open to everyone for now)
//   owner / members    none → edit / delete: admin or the task's creator;
//                      status: admin, creator or the people on the task
//   canCreateTask      Post / Article only, role allows the type
//   taskEligibility    every ACTIVE Studio member whose role works on the type
// findTaskScope() turns posted ids into one of the two scopes.

import "server-only";
import { ARCHIVE_READ_ONLY, archiveFilter, isArchived, liveFilter } from "@/lib/archive/scope";
import mongoose from "mongoose";
import { getActiveUser } from "@/lib/team";
import { isFullAccess } from "@/lib/permissionRules";
import Content from "@/models/Content";
import Project from "@/models/Project";
import Task from "@/models/Task";
import User from "@/models/User";
import { hasPermission, roleWorksOnType } from "@/lib/permissions";
import { enabledTaskTypes, isTaskTypeEnabled } from "@/lib/tasks/types";
import { decideTaskPanelAccess } from "@/lib/tasks/panelAccess";
import { canDeleteTaskRule } from "@/lib/tasks/deleteRules";
import { involvedUserIds } from "@/lib/tasks/production";
import { canCancelStatus, canReopenStatus } from "./status";
import { STANDALONE_LABEL, checkTaskScope, isStandaloneType } from "@/lib/tasks/standalone";

/** Round 63: the pseudo project / content of a standalone Post / Article task. */
export const STANDALONE_PROJECT = Object.freeze({
  _id: null,
  standalone: true,
  name: STANDALONE_LABEL,
  icon: null,
  status: "active",
  owner: null,
  members: Object.freeze([]),
});
export const STANDALONE_CONTENT = Object.freeze({ _id: null, standalone: true, name: "—", number: null });
export const isStandaloneScope = (project) => !!project?.standalone;

/** The current user for project checks, or null when signed out/inactive/must change password. */
export async function getProjectViewer() {
  const me = await getActiveUser();
  if (!me) return null;
  return { id: me._id, idStr: me._id.toString(), isAdmin: isFullAccess(me), user: me };
}

const sameId = (a, b) => !!a && !!b && a.toString() === b.toString();

export const isOwner = (viewer, project) => sameId(project.owner, viewer.id);
export const isMember = (viewer, project) => (project.members ?? []).some((m) => sameId(m, viewer.id));

export const canCreate = (viewer) => !!viewer;
export const canView = (viewer, project) =>
  !!viewer && (isStandaloneScope(project) || viewer.isAdmin || isOwner(viewer, project) || isMember(viewer, project));
// Round 97: nobody edits / cancels / reopens an archive project (lib/archive/scope.js).
export const canEdit = (viewer, project) => !!viewer && !isArchived(project) && (viewer.isAdmin || isOwner(viewer, project));
export const canCancel = (viewer, project) => canEdit(viewer, project) && canCancelStatus(project.status);
export const canReopen = (viewer, project) => canEdit(viewer, project) && canReopenStatus(project.status);

// Round 97: an archive project is never "open" for writes — every content / task right
// below (add, edit, delete, reorder, create task, edit task, change status) is off.
const projectOpen = (project) => project.status !== "cancelled" && !isArchived(project);
export const canAddContent = (viewer, project) => canView(viewer, project) && projectOpen(project);
export const canEditContent = (viewer, project, content) =>
  canView(viewer, project) &&
  projectOpen(project) &&
  (viewer.isAdmin || isOwner(viewer, project) || sameId(content.createdBy, viewer.id));
/** Same rule as editing: admin, project owner or the content's creator; not when cancelled. */
export const canDeleteContent = (viewer, project, content) => canEditContent(viewer, project, content);
/**
 * Reorder (display order only): everyone who can SEE the project — admin, owner
 * and every member (round 34 ruling); like every other write, not while the
 * project is cancelled.
 */
export const canReorderContent = (viewer, project) => canView(viewer, project) && projectOpen(project);
/** Reorder one content's task cards (callers also pass the content): the same rule. */
export const canReorderTasks = (viewer, project) => canView(viewer, project) && projectOpen(project);

// ---------------------------------------------------------------------------
// Tasks

/**
 * Which task types this viewer's ROLE may create: an enabled type the role works
 * on (lib/permissions.js roleWorksOnType: full access always; an unconfigured role
 * = all types). The project-membership requirement stays in canCreateTask
 * (canView). The drawer (disabled cards), the create action and "+ Add task" all
 * go through canCreateTask().
 */
export async function roleAllowsTaskType(viewer, type) {
  return !!viewer && isTaskTypeEnabled(type) && (await roleWorksOnType(viewer.user, type));
}

/** View the project, project not cancelled, type enabled, and the role allows it (standalone: Post / Article only). */
export async function canCreateTask(viewer, project, type) {
  if (isStandaloneScope(project) && !isStandaloneType(type)) return false;
  return canView(viewer, project) && projectOpen(project) && isTaskTypeEnabled(type) && (await roleAllowsTaskType(viewer, type));
}

/** The enabled type keys this viewer may create in this project ([] → no "+ Add task"). */
export async function creatableTaskTypes(viewer, project) {
  const keys = enabledTaskTypes().map((t) => t.key);
  const ok = await Promise.all(keys.map((key) => canCreateTask(viewer, project, key)));
  return keys.filter((_, i) => ok[i]);
}

const isTaskCreator = (viewer, task) => sameId(task.createdBy, viewer.id);

/** Edit a task (title, details): admin, project owner or the task's creator; not cancelled. */
export const canEditTask = (viewer, project, task) =>
  canView(viewer, project) && projectOpen(project) && (viewer.isAdmin || isOwner(viewer, project) || isTaskCreator(viewer, task));

/**
 * The project's people (owner + members) as ACTIVE User docs, owner first.
 * Candidate pool for assignees and reviewers.
 */
async function projectPeople(project) {
  // Round 63: standalone → every active Studio member (the role filter is applied by the caller).
  const filter = isStandaloneScope(project) ? { isActive: true } : { _id: { $in: [project.owner, ...(project.members ?? [])] }, isActive: true };
  const users = await User.find(filter).select("name email role avatar.url").limit(2000).lean();
  return users.sort((a, b) => (sameId(a._id, project.owner) ? -1 : sameId(b._id, project.owner) ? 1 : a.name.localeCompare(b.name)));
}

/**
 * Eligible people for a task of `type`, as id-string sets (also enforced on save):
 *   assignee        owner + members whose role works on `type`
 *   contentReviewer owner + members with "review_content"
 *   videoReviewer   owner + members with "review_video"
 *   designReviewer  owner + members with "review_design"
 *   editor          Photo's Editor (round 36): the same set as assignee — owner +
 *                   members whose role works on `type`
 * The owner is always eligible; full-access roles and unconfigured roles pass
 * (lib/permissions.js). Returns the User docs too, for the pickers.
 */
export async function taskEligibility(project, type) {
  const people = await projectPeople(project);
  const isOwnerDoc = (u) => sameId(u._id, project.owner);
  const [works, content, video, design] = await Promise.all([
    Promise.all(people.map((u) => roleWorksOnType(u, type))),
    Promise.all(people.map((u) => hasPermission(u, "review_content"))),
    Promise.all(people.map((u) => hasPermission(u, "review_video"))),
    Promise.all(people.map((u) => hasPermission(u, "review_design"))),
  ]);
  const pick = (flags) => new Set(people.filter((u, i) => isOwnerDoc(u) || flags[i]).map((u) => u._id.toString()));
  return {
    people,
    assignee: pick(works),
    contentReviewer: pick(content),
    videoReviewer: pick(video),
    designReviewer: pick(design),
    editor: pick(works),
  };
}

/**
 * Round 63 — the Create / Edit สังกัด card: for ONE type, the eligible assignee
 * ids of every scope at once ("" = standalone, else a project id), with the SAME
 * rule as taskEligibility(…).assignee (project: owner + members whose role works
 * on the type, the owner always; standalone: every active member whose role
 * works on it). One User read + one role check per person.
 * @param {object[]} projects  project docs (owner, members)
 * @returns {Promise<{ people: object[], byScope: Record<string, string[]> }>}
 */
export async function scopeEligibility(projects, type) {
  const people = await User.find({ isActive: true }).select("name email role avatar.url").sort({ name: 1 }).limit(2000).lean();
  const works = await Promise.all(people.map((u) => roleWorksOnType(u, type)));
  const working = new Set(people.filter((_, i) => works[i]).map((u) => u._id.toString()));
  const active = new Set(people.map((u) => u._id.toString()));
  const byScope = { "": people.filter((u) => working.has(u._id.toString())).map((u) => u._id.toString()) };
  for (const p of projects) {
    const owner = p.owner ? p.owner.toString() : "";
    const ids = [owner, ...(p.members ?? []).map(String)].filter((id) => id && active.has(id));
    byScope[p._id.toString()] = [...new Set(ids)].filter((id) => id === owner || working.has(id));
  }
  return { people, byScope };
}

/**
 * Round 63: the posted scope of a task (create, or Edit's สังกัด card) →
 * { project, content, standalone } or { errors } (field errors on projectId /
 * contentId; lib/tasks/standalone.js checkTaskScope). The project must be one
 * the viewer may see; the content is looked up by id alone, so one of another
 * project is reported as such (and never used).
 */
export async function findTaskScope(viewer, { type, projectId, contentId }) {
  const pid = typeof projectId === "string" ? projectId : "";
  const cid = typeof contentId === "string" ? contentId : "";
  const project = pid ? await findViewableProject(viewer, pid) : null;
  const content = pid && cid && mongoose.isValidObjectId(cid) ? await Content.findById(cid).lean() : null;
  const checked = checkTaskScope({ type, projectId: pid, contentId: cid, project, content });
  if (checked.errors) return checked;
  // Round 97: no task is created in (or moved into) an archive project.
  if (isArchived(project) || isArchived(content)) return { errors: { projectId: ARCHIVE_READ_ONLY } };
  return checked.standalone
    ? { project: STANDALONE_PROJECT, content: STANDALONE_CONTENT, standalone: true }
    : { project, content, standalone: false };
}

// Round 76.2 — refused task writes say WHY (the rules themselves are unchanged):
// the project / task really doesn't exist → WRITE_NOT_FOUND; it exists but the
// viewer may not see its project (not owner / member / admin) → WRITE_FORBIDDEN.
// Response shape stays { ok: false, error } — the forms / toasts show the text as is.
export const WRITE_NOT_FOUND = "ไม่พบงานนี้ หรืองานถูกลบไปแล้ว";
export const WRITE_FORBIDDEN = "คุณไม่มีสิทธิ์แก้ไขงานนี้";
export const CONTENT_GONE = "ไม่พบ Content นี้ หรือถูกลบไปแล้ว";

/**
 * The project for a WRITE: `{ project }` when the viewer may see it (canView —
 * the same rule as findViewableProject), else why not: "missing" (no such
 * project) or "forbidden" (it exists, the viewer isn't on it).
 * @returns {Promise<{ project: object } | { error: "missing" | "forbidden" }>}
 */
export async function projectForWrite(viewer, id) {
  if (!viewer || typeof id !== "string" || !mongoose.isValidObjectId(id)) return { error: "missing" };
  const project = await Project.findById(id).lean();
  if (!project) return { error: "missing" };
  if (!canView(viewer, project)) return { error: "forbidden" };
  // Round 97: archive projects are read-only for everyone (superadmin too) — every
  // write that goes through here (task / content / project / review / work plan /
  // pin / delete) is refused with ARCHIVE_READ_ONLY.
  return isArchived(project) ? { error: "archived" } : { project };
}

/** The message for a projectForWrite / findPostedScope error. */
export const writeScopeMessage = (error) =>
  error === "archived" ? ARCHIVE_READ_ONLY : error === "forbidden" ? WRITE_FORBIDDEN : error === "content" ? CONTENT_GONE : WRITE_NOT_FOUND;

// Round 77 — project / Content actions: the same split, in project words.
export const PROJECT_WRITE_NOT_FOUND = "ไม่พบโปรเจกต์นี้ หรือโปรเจกต์ถูกลบไปแล้ว";
export const PROJECT_WRITE_FORBIDDEN = "คุณไม่มีสิทธิ์แก้ไขโปรเจกต์นี้";
/** The message for a projectForWrite error in a project / Content action. */
export const projectScopeMessage = (error) =>
  error === "archived" ? ARCHIVE_READ_ONLY : error === "forbidden" ? PROJECT_WRITE_FORBIDDEN : PROJECT_WRITE_NOT_FOUND;

// Round 77 — refused / limited actions for people who ARE on the project but lack
// the right: Thai, each with its specific reason (whom to ask). Texts only — the
// rules that trigger them are unchanged (canEditTask, canChangeTaskStatus, …).
export const DENIED = {
  editTask: "เฉพาะผู้สร้างงาน เจ้าของโปรเจกต์ หรือแอดมินเท่านั้นที่แก้ไขงานนี้ได้",
  changeStatus: "เฉพาะผู้สร้าง ผู้รับงาน เจ้าของโปรเจกต์ หรือแอดมินเท่านั้นที่เปลี่ยนสถานะได้",
  submitReview: "เฉพาะผู้สร้าง ผู้รับงาน เจ้าของโปรเจกต์ หรือแอดมินเท่านั้นที่ส่งตรวจได้",
  deleteTask: "เฉพาะผู้สร้างงาน เจ้าของโปรเจกต์ หรือแอดมินเท่านั้นที่ลบงานนี้ได้",
  createType: "บทบาทของคุณสร้าง Task ประเภทนี้ไม่ได้",
  reorder: "เฉพาะสมาชิกโปรเจกต์ หรือแอดมินเท่านั้นที่จัดลำดับได้",
  projectOwner: "เฉพาะเจ้าของโปรเจกต์ หรือแอดมินเท่านั้นที่ทำรายการนี้ได้",
  contentOwner: "เฉพาะเจ้าของโปรเจกต์ ผู้สร้าง Content นี้ หรือแอดมินเท่านั้นที่ทำรายการนี้ได้",
  ownComment: "แก้ไขได้เฉพาะความคิดเห็นของคุณเอง",
  deleteComment: "คุณลบความคิดเห็นนี้ไม่ได้",
  taskProjectCancelled: "โปรเจกต์นี้ถูกยกเลิกแล้ว เปิดโปรเจกต์อีกครั้งก่อนจึงจะแก้ไขงานได้",
  contentProjectCancelled: "โปรเจกต์นี้ถูกยกเลิกแล้ว เปิดโปรเจกต์อีกครั้งก่อนจึงจะแก้ไข Content ได้",
};

/**
 * Round 63: the scope of an EXISTING task from the ids the client posts with
 * every task action: empty projectId → the standalone scope (the task query then
 * matches only tasks with no project); else the viewable project + its content.
 * Round 76.2: "project" = missing, "forbidden" = exists but not the viewer's
 * (writeScopeMessage turns either into the text).
 * @returns {Promise<{ project: object, content: object } | { error: "project" | "forbidden" | "content" }>}
 */
export async function findPostedScope(viewer, projectId, contentId) {
  if (!projectId) return { project: STANDALONE_PROJECT, content: STANDALONE_CONTENT };
  const found = await projectForWrite(viewer, projectId);
  if (found.error) return { error: found.error === "forbidden" || found.error === "archived" ? found.error : "project" };
  const { project } = found;
  const content = await findProjectContent(project, contentId);
  if (!content) return { error: "content" };
  return { project, content };
}

/**
 * Admin, project owner, the task's creator or anyone involved in it (its
 * assignee; Production: every videographer and account presenter). Like content edits,
 * not while the project is cancelled.
 */
export const canChangeTaskStatus = (viewer, project, task) =>
  canView(viewer, project) &&
  projectOpen(project) &&
  (viewer.isAdmin ||
    isOwner(viewer, project) ||
    isTaskCreator(viewer, task) ||
    // The assignee, and (Production, round 38) every videographer and account presenter.
    involvedUserIds(task).includes(String(viewer.id)));

/** Admin, project owner or the task's creator; not while the project is cancelled. */
// Round 74: the pure rule lives in lib/tasks/deleteRules.js (node-checked); same
// meaning — creator, project owner, Manager / superadmin; standalone tasks included.
export const canDeleteTask = (viewer, project, task) => canDeleteTaskRule(viewer, project, task);

/**
 * A task ONLY if it belongs to this content item AND project (both already scoped
 * by the caller), else null. Both ids are part of the query.
 */
export async function findContentTask(project, content, taskId) {
  if (!project || !content || typeof taskId !== "string" || !mongoose.isValidObjectId(taskId)) return null;
  // Round 63: the standalone scope (ids null) matches only tasks with no project / content.
  return Task.findOne({ _id: taskId, content: content._id, project: project._id }).lean();
}

/**
 * A content item ONLY if it belongs to this (already viewable) project, else null
 * (callers → notFound()). The project filter is part of the query, so a contentId
 * from another project never loads.
 */
export async function findProjectContent(project, contentId) {
  if (!project || typeof contentId !== "string" || !mongoose.isValidObjectId(contentId)) return null;
  return Content.findOne({ _id: contentId, project: project._id }).lean();
}

/** Mongo filter for the projects a viewer may list. */
export function visibleProjectsFilter(viewer) {
  if (viewer.isAdmin) return {};
  return { $or: [{ owner: viewer.id }, { members: viewer.id }] };
}

/**
 * Round 97: the projects a viewer may list in LIVE views (Projects default tab,
 * All Tasks, Post / Article Management pickers, …) — visibleProjectsFilter AND
 * not archive. `archive: true` → archive projects only (the "Archive" switch).
 */
export function listedProjectsFilter(viewer, { archive = false } = {}) {
  const vis = visibleProjectsFilter(viewer);
  const flag = archive ? archiveFilter() : liveFilter();
  return Object.keys(vis).length ? { $and: [vis, flag] } : flag;
}

/**
 * Read access to ONE task for the Task Detail panel and its Activity
 * (lib/tasks/panelAccess.js decides; this gathers the facts):
 *   { mode: "full" | "read_only", project }  or  { mode: "none" }.
 * Round 76.1: every signed-in viewer may READ any task; "read_only" when they
 * can't see its project. Grants no write access (every write re-checks).
 * @param {object} viewer @param {{ _id: unknown, type: string, project: unknown }} task
 */
export async function taskReadAccess(viewer, task) {
  if (!viewer || !task) return { mode: "none" };
  // Round 63: a standalone Post / Article is visible to every signed-in user.
  if (!task.project) return isStandaloneType(task.type) ? { mode: "full", project: STANDALONE_PROJECT } : { mode: "none" };
  const project = await Project.findById(task.project).lean();
  const mode = decideTaskPanelAccess({ signedIn: true, projectExists: !!project, canViewOwnProject: !!project && canView(viewer, project) });
  return mode === "none" ? { mode } : { mode, project };
}

/**
 * Load a project the viewer may VIEW, else null (callers → notFound(), so a project
 * the viewer can't see is indistinguishable from one that doesn't exist).
 */
export async function findViewableProject(viewer, id) {
  if (!viewer || typeof id !== "string" || !mongoose.isValidObjectId(id)) return null;
  const project = await Project.findById(id).lean();
  if (!project || !canView(viewer, project)) return null;
  return project;
}
