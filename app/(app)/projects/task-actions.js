"use server";

// Every export of a "use server" module is a public POST endpoint.
// Export ONLY the task actions below; helpers stay module-private.
//
// Each write action re-reads the viewer from the DB, re-loads the project with
// findViewableProject (missing / not viewable → "not found"; round 76.2: projectForWrite
// tells the two apart — WRITE_NOT_FOUND / WRITE_FORBIDDEN), loads the content
// ONLY within that project (findProjectContent) and the task ONLY within that
// content + project (findContentTask), then re-checks lib/projects/access.js.
// Type and status keys are validated against the catalog (lib/tasks/types.js);
// Step 2 details (incl. assignee / reviewer eligibility and MSDB snapshots) by
// lib/tasks/details.js. Every write is followed by recomputeRollups().
//
// Round 63: a Post / Article may be STANDALONE (no project / content;
// lib/tasks/standalone.js). Actions on an existing task post an EMPTY projectId
// for it → the standalone scope (access.js findPostedScope), whose task query
// matches only tasks with no project. Create and Edit's สังกัด card validate the
// chosen scope with findTaskScope (content required with a project, and from
// THAT project; other types never standalone). Standalone tasks are numbered by
// their own sequence and never touch a project's progress (recomputeRollups
// returns at once without a project).

import { after } from "next/server";
import { recordRecent } from "@/lib/search/recents";
import { lineAfterTaskSave } from "@/lib/line/events";
import { notifyAssigned } from "@/lib/notifications/store";
import { refresh } from "next/cache";
import {
  canChangeTaskStatus,
  canCreateTask,
  canDeleteTask,
  canEditTask,
  canReorderTasks,
  taskReadAccess,
  findContentTask,
  findPostedScope,
  findProjectContent,
  findTaskScope,
  getProjectViewer,
  STANDALONE_PROJECT,
  taskEligibility,
  CONTENT_GONE,
  WRITE_NOT_FOUND,
  projectForWrite,
  writeScopeMessage,
  DENIED,
} from "@/lib/projects/access";
import { recomputeRollups } from "@/lib/projects/progress";
import { loadTaskPanel } from "@/lib/projects/queries";
import { TASK_SEQ, createNumbered, ensureSeq, logDuplicateKey, moveNumbered, taskSeqFor } from "@/lib/projects/sequence";
import { STANDALONE_LABEL, isStandaloneType, scopeChanged } from "@/lib/tasks/standalone";
import TaskActivity from "@/models/TaskActivity";
import TaskComment from "@/models/TaskComment";
import TaskWorkEntry from "@/models/TaskWorkEntry";
import { DuplicateKeyError, duplicateKeyKind, duplicateKeyMessage } from "@/lib/projects/dupKey";
import { canOverrideTaskStatus } from "@/lib/permissions";
import { canTransition, nextHoldMemory, taskHasRelatedAssets } from "@/lib/tasks/transitions";
import { parseTaskForm, parseTaskTitle } from "@/lib/projects/validate";
import { appendedSortOrder, insertAfter, orderWrites, sortByOrder, validateReorder } from "@/lib/projects/order";
import { buildTaskCopy } from "@/lib/tasks/duplicate";
import { deleteActivity, editEntries, editPeopleKeys, loadActivityPage, logActivity } from "@/lib/tasks/activity";
import { peopleNames, resolvePresenters } from "@/lib/tasks/externalPeople";
import { resolvePlaylists } from "@/lib/tasks/playlists";
import { searchRelated } from "@/lib/msdb";
import { escapeRegex, parseBangkokDateTime } from "@/lib/projects/rules";
import { assetRows } from "@/lib/tasks/assetRows";
import { parseTaskDetails, removedPhotoIds } from "@/lib/tasks/details";
import { createTaskFolder, discardFolder } from "@/lib/tasks/folderCounter";
import { applySourceReady, applySourceReadyForClip } from "@/lib/tasks/sourceReady";
import { needsSubmit, reviewMoveOpts } from "@/lib/tasks/reviews";
import { deleteReviews, withdrawOpenCycle } from "@/lib/tasks/reviewStore";
import { deleteComments } from "@/lib/tasks/comments";
import { deleteWorkEntries } from "@/lib/tasks/workplanStore";
import { deleteBriefData } from "@/lib/tasks/briefRefStore";
import { flowAction, parseArticlePublish, parsePostLinks, postLinksComplete } from "@/lib/tasks/statusView";
import mongoose from "mongoose";
import { bangkokDay } from "@/lib/tasks/workplan";
import { AUTO_DUE_TIME, autoDueDay, autoStatusForSessions, isHexId, parseShootSessions, sessionsFromDetails } from "@/lib/tasks/shootSessions";
import { syncShootPlans } from "@/lib/tasks/shootPlanStore";
import { moveSessionLocations } from "@/lib/tasks/production";
import { recheckAssetDependents, recheckAssetTask, readinessOf } from "@/lib/tasks/assetFlowStore";
import { deleteTaskCascade, taskDeleteSummary } from "@/lib/tasks/deleteStore";
import { locationsSet, locationsText, parseLocations } from "@/lib/tasks/fileLocations";
import { draftExitTarget } from "@/lib/tasks/assets";
import { folderSuffixForType, parseFolderId } from "@/lib/tasks/folderId";
import TaskFolder from "@/models/TaskFolder";
import { deleteTaskPhoto, signTaskPhotoUpload, isOwnTaskPhotoId } from "@/lib/cloudinary";
import { ASSET_TASK_TYPE_KEYS, getTaskType, initialStatus, isValidStatus } from "@/lib/tasks/types";
import Task from "@/models/Task";

const fail = (error, fieldErrors) => ({ ok: false, error, ...(fieldErrors ? { fieldErrors } : {}) });
const str = (v) => (typeof v === "string" ? v : "");
const SIGNED_OUT = "Your session has expired. Please sign in again.";
// Round 76.2: Thai, and "missing" vs "not yours" told apart (access.js projectForWrite).
const PROJECT_NOT_FOUND = WRITE_NOT_FOUND;
const CONTENT_NOT_FOUND = CONTENT_GONE;
const TASK_NOT_FOUND = WRITE_NOT_FOUND;
const PROJECT_CANCELLED = DENIED.taskProjectCancelled;
const CHECK_FIELDS = "Please fix the highlighted fields.";

/**
 * Viewer + project + content from the posted ids, all scoped; or { error }.
 * Round 63: an empty projectId = the standalone scope (access.js findPostedScope).
 */
async function loadScope(formData) {
  const viewer = await getProjectViewer();
  if (!viewer) return { error: SIGNED_OUT };
  const scope = await findPostedScope(viewer, str(formData.get("projectId")), str(formData.get("contentId")));
  if (scope.error) return { error: writeScopeMessage(scope.error) };
  return { viewer, ...scope };
}

/** A scope's name for Activity ("Project · Content", or "ไม่สังกัดโปรเจกต์"). */
const scopeName = (project, content) => (project?._id ? `${project.name} · ${content?.name ?? "—"}` : STANDALONE_LABEL);

/** Scope field errors → a failure whose message is the first one (the form shows it even without the card). */
const scopeFail = (errors) => fail(Object.values(errors)[0], errors);

/** Step 2 was submitted: validate details for `type` (or { skip: true }). */
async function readDetails(formData, type, project, existing, viewer) {
  if (str(formData.get("withDetails")) !== "1") return { skip: true };
  return parseTaskDetails(type, formData.get("details"), { project, existing, viewerId: String(viewer.id) });
}

/** Folder-level texts as pseudo detail fields (activity diff / folderless tasks). */
function folderTextFields(type, texts) {
  if (type === "graphic") return { fileLocation: texts?.location ?? "" };
  if (type === "photo") return { folderName: texts?.name ?? "", folderLocation: texts?.location ?? "" };
  return {};
}

/** A stored task's folder texts: its folder first; Graphic falls back to its legacy details.fileLocation. */
async function currentFolderTexts(task) {
  const folder = task.folderId ? await TaskFolder.findOne({ folderId: task.folderId }).select("name location").lean() : null;
  const d = task.details ?? {};
  if (task.type === "graphic") return { location: folder?.location || d.fileLocation || "" };
  return { name: folder?.name || d.folderName || "", location: folder?.location || d.folderLocation || "" };
}

/**
 * Save the folder texts: on the folder (scoped to this project; every task in it
 * sees them), or — a task with no folder — back into its details. Upsert: a task
 * whose folder hasn't been back-filled yet (scripts/migrate-task-folders.mjs not
 * run) gets its folder created here instead of losing the texts.
 */
async function applyFolderTexts(type, folderId, project, set, details) {
  const suffix = folderId ? parseFolderId(folderId)?.suffix : null;
  if (folderId && suffix) {
    await TaskFolder.updateOne(
      { folderId, project: project._id },
      { $set: set, $setOnInsert: { suffix, createdBy: null } },
      { upsert: true }
    );
    return details;
  }
  return { ...details, ...folderTextFields(type, set) };
}

/** A content's tasks, order fields only (scoped to content + project). Standalone: none (no manual order). */
const siblingTasks = async (project, content) =>
  content._id ? Task.find({ content: content._id, project: project._id }).select("_id number sortOrder").lean() : [];

/**
 * Round 57.1 — Production นัดถ่าย side effects of a save, decided BEFORE the write
 * (lib/tasks/shootSessions.js): Due empty → the last session's day at 18:00
 * (never overwrites a set Due); ยังไม่เริ่ม + first session(s) → นัดถ่ายแล้ว. Mutates
 * `values.dueAt`; returns the automatic status (or null).
 * @param {{ type: string, status: string, details?: object }} before  the stored task (create: details {})
 * @param {{ details: object, startAt: Date|null, dueAt: Date|null }} values
 */
function shootSideEffects(before, values) {
  if (before.type !== "production") return null;
  const sessions = values.details?.shootSessions ?? [];
  const day = autoDueDay({ sessions, hasDue: !!values.dueAt, startDay: bangkokDay(values.startAt) });
  if (day) values.dueAt = parseBangkokDateTime(day, AUTO_DUE_TIME);
  return autoStatusForSessions(before.type, before.status, sessionsFromDetails(before.details).length, sessions.length);
}

/** The System status_changed entry of an automatic นัดถ่ายแล้ว (actor null = System). */
const shootStatusEntry = (task, project, from, to, n) => ({
  task: task._id,
  project: project._id,
  actor: null,
  type: "status_changed",
  data: { from, to, shootSessions: n },
});

/** Best-effort Cloudinary cleanup (never blocks or fails the action). */
async function deletePhotos(publicIds) {
  await Promise.all(publicIds.map((id) => deleteTaskPhoto(id)));
}

/**
 * Create a task. Step 1 alone: title + type, the type's initial status (post also
 * gets the initial Status Asset), no assignee / dates. From Step 2
 * (withDetails=1): the same doc also gets details + assignee + startAt/dueAt, in
 * ONE create (atomic). A disabled type (production) or one the viewer's role
 * doesn't work on is rejected even if posted.
 */
export async function createTaskAction(formData) {
  const viewer = await getProjectViewer();
  if (!viewer) return fail(SIGNED_OUT);
  const parsed = parseTaskForm(formData);
  if (parsed.errors) return fail(CHECK_FIELDS, parsed.errors);
  const { title, type } = parsed.values;
  // Round 63: the สังกัด card — no project = standalone (Post / Article only); a
  // project needs a content of THAT project.
  const scope = await findTaskScope(viewer, { type, projectId: str(formData.get("projectId")), contentId: str(formData.get("contentId")) });
  if (scope.errors) return scopeFail(scope.errors);
  const { project, content } = scope;
  if (project.status === "cancelled") return fail(PROJECT_CANCELLED);
  if (!(await canCreateTask(viewer, project, type))) {
    return fail(CHECK_FIELDS, { type: DENIED.createType });
  }

  const status = initialStatus(type);
  if (!isValidStatus(type, status)) return fail(CHECK_FIELDS, { type: "This task type isn't available yet." });

  const extra = await readDetails(formData, type, project, null, viewer);
  if (extra.errors) return fail(CHECK_FIELDS, extra.errors);
  const { folder: folderSpec, ...more } = extra.values ?? { details: {}, assignee: null, startAt: null, dueAt: null };
  // Production: new external presenter names → saved ExternalPerson ids (reused by nameKey).
  if (type === "production" && extra.values) {
    more.details.presenters = await resolvePresenters(more.details.presenters, viewer.id);
    more.details.presentersSecondary = await resolvePresenters(more.details.presentersSecondary, viewer.id); // round 59
  }
  // Round 62: Post playlists — new names become PostPlaylist ids.
  if (more?.details && type === "post" && Array.isArray(more.details.playlists)) {
    more.details.playlists = await resolvePlaylists(more.details.playlists, viewer.id);
  }
  // Round 57.1: sessions → Due fill + ยังไม่เริ่ม → นัดถ่ายแล้ว.
  const autoStatus = extra.values ? shootSideEffects({ type, status, details: {} }, more) : null;

  // Shared folder (graphic → G, photo → P; rounds 36–37; lib/tasks/folders.js).
  // A Folder ID is issued ONLY for an explicit "New Folder" in Step 2: the ID
  // and its folder are created here, on the server. "Choose Folder" only links an
  // existing folder of this project (validated by the details parser) and saves
  // the folder texts on it. Step 1 only (no Step 2 posted) → no folder at all.
  // If the insert below fails, a new folder is removed (its number is skipped).
  let folderId = null;
  let newFolder = false;
  if (folderSuffixForType(type) && folderSpec) {
    if (folderSpec.mode === "choose") {
      folderId = folderSpec.folderId;
      await TaskFolder.updateOne({ folderId, project: project._id }, { $set: folderSpec.set });
    } else if (folderSpec.mode === "new") {
      folderId = await createTaskFolder(type, { project: project._id, ...folderSpec.set, createdBy: viewer.id });
      newFolder = !!folderId;
    } else {
      // No folder: keep the typed folder texts on the task itself.
      more.details = await applyFolderTexts(type, null, project, folderSpec.set, more.details);
    }
  }
  // Manually ordered content → append at the end (else ordered by number).
  const sortOrder = appendedSortOrder(await siblingTasks(project, content));

  let task;
  try {
    task = await createNumbered(...taskSeqFor(content._id), {
      ...(folderId ? { folderId } : {}),
      ...(sortOrder ? { sortOrder } : {}),
      project: project._id,
      content: content._id,
      title,
      type,
      status: autoStatus ?? status,
      assetStatus: null, // post: derived at read time (lib/tasks/assets.js), never stored
      assignee: more.assignee,
      startAt: more.startAt,
      dueAt: more.dueAt,
      details: more.details,
      createdBy: viewer.id,
      updatedBy: viewer.id,
    });
  } catch (err) {
    // A non-numbering unique clash (round 39): its own message, never "Could not number".
    if (!(err instanceof DuplicateKeyError)) throw err;
    if (newFolder) await discardFolder(folderId);
    return fail(duplicateKeyMessage(err.kind));
  }
  if (!task) {
    if (newFolder) await discardFolder(folderId);
    return fail("Could not number this task — please try again.");
  }
  await logActivity({ task: task._id, project: project._id, actor: viewer.id, type: "created", data: {} });
  await notifyAssigned(null, task, viewer.id); // round 83: มอบหมายงาน
  after(() => lineAfterTaskSave(null, task, viewer.id)); // LINE-04
  if (autoStatus) await logActivity(shootStatusEntry(task, project, status, autoStatus, more.details.shootSessions.length));
  // Round 57.1: one linked Work Plan block per session × Studio person.
  if (type === "production") await syncShootPlans(task, viewer.id);
  // Round 45: a Clip linked to a Production that is already done → รอตัดต่อ.
  await applySourceReadyForClip(task);

  await recomputeRollups({ projectId: project._id, contentId: content._id });
  refresh();
  return { ok: true };
}

/**
 * Edit a task: the title always; from Step 2 (withDetails=1) also details,
 * assignee and timeline. The type is locked after creation; status has its own
 * action.
 */
export async function updateTaskAction(formData) {
  const scope = await loadScope(formData);
  if (scope.error) return fail(scope.error);
  const { viewer, project, content } = scope;

  const task = await findContentTask(project, content, str(formData.get("taskId")));
  if (!task) return fail(TASK_NOT_FOUND);
  if (!canEditTask(viewer, project, task)) {
    return fail(
      project.status === "cancelled"
        ? PROJECT_CANCELLED
        : DENIED.editTask
    );
  }

  // Round 63 — Post / Article สังกัด card: attach to a project + content, move to
  // another one, or detach (standalone). Same checks as create; the viewer must
  // be able to create this type in the target.
  let target = null;
  if (isStandaloneType(task.type) && str(formData.get("withScope")) === "1") {
    const t = await findTaskScope(viewer, { type: task.type, projectId: str(formData.get("targetProjectId")), contentId: str(formData.get("targetContentId")) });
    if (t.errors) return scopeFail(t.errors);
    if (scopeChanged(task, { projectId: t.project._id, contentId: t.content._id })) {
      if (t.project.status === "cancelled") return scopeFail({ projectId: "โปรเจกต์นี้ถูกยกเลิกแล้ว" });
      if (!(await canCreateTask(viewer, t.project, task.type))) return scopeFail({ projectId: "คุณสร้างงานประเภทนี้ในโปรเจกต์นี้ไม่ได้" });
      target = t;
    }
  }

  const parsedTitle = parseTaskTitle(formData);
  // Eligibility (assignee) is checked against the scope the task is moving to.
  const extra = await readDetails(formData, task.type, target?.project ?? project, task, viewer);
  const errors = { ...(parsedTitle.error ? { title: parsedTitle.error } : {}), ...(extra.errors ?? {}) };
  if (Object.keys(errors).length) return fail(CHECK_FIELDS, errors);

  const set = { title: parsedTitle.title };
  // Folder (Graphic / Photo, rounds 36–37; lib/tasks/folders.js): a task WITH a
  // folder keeps it or switches to another existing folder of this project +
  // suffix (validated by the parser) — never a new number. A task WITHOUT one
  // may get a NEW folder only on an explicit "New Folder" (the parser returns
  // mode "new" only then). The folder-level texts go to the folder (all its
  // tasks), or back into the details of a task that has no folder.
  let textsBefore = null;
  let textsAfter = null;
  let issuedFolderId = null;
  let autoStatus = null;
  if (extra.values) {
    const { folder, ...values } = extra.values;
    // Production: new external presenter names → saved ExternalPerson ids (reused by nameKey).
    if (task.type === "production") {
      values.details.presenters = await resolvePresenters(values.details.presenters, viewer.id);
      values.details.presentersSecondary = await resolvePresenters(values.details.presentersSecondary, viewer.id); // round 59
    }
    // Round 62: Post playlists — new names become PostPlaylist ids.
    if (task.type === "post" && Array.isArray(values.details.playlists)) {
      values.details.playlists = await resolvePlaylists(values.details.playlists, viewer.id);
    }
    // Round 57.1: sessions → Due fill + ยังไม่เริ่ม → นัดถ่ายแล้ว (status in the same write).
    autoStatus = shootSideEffects(task, values);
    if (autoStatus) Object.assign(values, { status: autoStatus, statusBeforeHold: null });
    Object.assign(set, values);
    if (folder) {
      textsBefore = await currentFolderTexts(task);
      let folderId = task.folderId ?? null;
      if (folder.mode === "choose") folderId = folder.folderId;
      else if (folder.mode === "new" && !task.folderId) {
        issuedFolderId = await createTaskFolder(task.type, { project: project._id, ...folder.set, createdBy: viewer.id });
        folderId = issuedFolderId;
      }
      if (folderId !== (task.folderId ?? null)) set.folderId = folderId;
      // A just-created folder already holds the texts.
      set.details = issuedFolderId ? set.details : await applyFolderTexts(task.type, folderId, project, folder.set, set.details);
      textsAfter = folder.set;
    }
  }
  // Round 63: moving without Step 2 posted — a stored assignee who isn't eligible
  // in the new scope is cleared (the card clears it in the form too).
  if (target && !extra.values && task.assignee) {
    const eligible = await taskEligibility(target.project, task.type);
    if (!eligible.assignee.has(String(task.assignee))) set.assignee = null;
  }
  const filter = { _id: task._id, content: content._id, project: project._id };
  try {
    if (target) {
      // Keep the number free forever in the scope it leaves, then take the next
      // number of the target (another content's sequence, or the standalone one).
      await ensureSeq(...taskSeqFor(content._id));
      const sortOrder = appendedSortOrder(await siblingTasks(target.project, target.content));
      const moved = await moveNumbered(...taskSeqFor(target.content._id), filter, {
        ...set,
        ...(sortOrder ? { sortOrder } : {}),
        project: target.project._id,
        content: target.content._id,
        updatedBy: viewer.id,
      });
      if (!moved) {
        if (issuedFolderId) await discardFolder(issuedFolderId);
        return fail("Could not move this task — please try again.");
      }
    } else await Task.updateOne(filter, { $set: { ...set, updatedBy: viewer.id } });
  } catch (err) {
    if (err instanceof DuplicateKeyError) {
      if (issuedFolderId) await discardFolder(issuedFolderId);
      return fail(duplicateKeyMessage(err.kind));
    }
    // e.g. switching to a shared folder while a stale unique folderId index exists (round 39).
    const kind = duplicateKeyKind(err, TASK_SEQ.childKey);
    if (!kind) throw err;
    if (issuedFolderId) await discardFolder(issuedFolderId);
    return fail(duplicateKeyMessage(logDuplicateKey(TASK_SEQ, err, kind).kind));
  }

  // Activity: what actually changed (nothing → no entry). Folder texts are
  // compared as pseudo details ("File Location", "Folder Name", "Folder Location").
  const before = textsBefore ? { ...task, details: { ...task.details, ...folderTextFields(task.type, textsBefore) } } : task;
  const edited = { ...task, ...set, ...(textsAfter ? { details: { ...set.details, ...folderTextFields(task.type, textsAfter) } } : {}) };
  const peopleKeys = editPeopleKeys(before, edited);
  const names = peopleKeys.length ? await peopleNames(peopleKeys) : undefined;
  await logActivity(editEntries(before, edited, { actor: viewer.id, names }));
  await notifyAssigned(task, { ...task, ...set }, viewer.id); // round 83: newly added people
  after(() => lineAfterTaskSave(task, { ...task, ...set }, viewer.id)); // LINE-04
  if (target) {
    await logActivity({
      task: task._id,
      project: target.project._id,
      actor: viewer.id,
      type: "scope_changed",
      data: { from: scopeName(project, content), to: scopeName(target.project, target.content) },
    });
    // The task's records follow it (they are read by task; `project` is a lookup aid).
    await Promise.all(
      [TaskActivity, TaskComment, TaskWorkEntry].map((M) => M.updateMany({ task: task._id }, { $set: { project: target.project._id } }))
    );
    // Both scopes re-derive (a standalone side is a no-op).
    await recomputeRollups({ projectId: project._id, contentId: content._id });
    await recomputeRollups({ projectId: target.project._id, contentId: target.content._id });
  }
  if (task.type === "production" && extra.values) {
    if (autoStatus) {
      await logActivity(shootStatusEntry(task, project, task.status, autoStatus, set.details.shootSessions.length));
      await recomputeRollups({ projectId: project._id, contentId: content._id });
      await recheckAssetDependents([task._id]);
    }
    // Round 57.1: linked plans follow sessions AND people (added / removed person).
    await syncShootPlans({ ...task, ...set }, viewer.id);
  }

  // Photos removed in the form are deleted from Cloudinary only now, after the
  // save (so Cancel never loses a saved photo).
  if (extra.values) await deletePhotos(removedPhotoIds(task.details, extra.values.details));

  // Round 49: an Article / Post whose asset list changed — re-check รอชิ้นงาน.
  const assetKey = (d) => (d?.relatedAssets ?? []).map(String).join(",");
  if ((task.type === "article" || task.type === "post") && extra.values && assetKey(task.details) !== assetKey(set.details)) {
    await recheckAssetTask({ ...task, details: set.details });
  }

  // Round 45: a Clip edited to link ANOTHER Production that is already done →
  // รอตัดต่อ (only when the link changed; the rule checks it is at รอ Source).
  const linkBefore = String(task.details?.relatedProductionId ?? "");
  const linkAfter = String(set.details?.relatedProductionId ?? "");
  if (task.type === "clip" && extra.values && linkAfter && linkAfter !== linkBefore) {
    await applySourceReadyForClip({ ...task, details: set.details });
  }

  refresh();
  return { ok: true };
}

/**
 * Change a task's status (must be valid for its type in the catalog). A post's
 * Status Asset is derived from its Related Assets (lib/tasks/assets.js), never set
 * here; any posted assetStatus is ignored.
 */
export async function changeTaskStatusAction(formData) {
  const scope = await loadScope(formData);
  if (scope.error) return fail(scope.error);
  const { viewer, project, content } = scope;

  const task = await findContentTask(project, content, str(formData.get("taskId")));
  if (!task) return fail(TASK_NOT_FOUND);
  if (!canChangeTaskStatus(viewer, project, task)) {
    return fail(
      project.status === "cancelled"
        ? PROJECT_CANCELLED
        : DENIED.changeStatus
    );
  }

  const status = str(formData.get("status"));
  if (!isValidStatus(task.type, status)) return fail("Choose a status for this task type.");
  if (status === task.status) return { ok: true };
  // Round 46: into รอตรวจ only through Submit for Review (review-actions.js).
  if (needsSubmit(task.type, status)) return fail("Use Submit for Review to send this task for review.");

  // Round 40: only the arrows + escape hatches (or an override) — lib/tasks/transitions.js.
  const move = canTransition(task.type, task.status, status, {
    canOverride: canOverrideTaskStatus(viewer, project),
    hasRelatedAssets: taskHasRelatedAssets(task),
    statusBeforeHold: task.statusBeforeHold ?? null,
    ...reviewMoveOpts(task.type), // round 46: out of รอตรวจ forward only by verdicts
  });
  if (!move.ok) return fail(move.reason);

  // The status filter makes it atomic: a concurrent change in between → reload.
  const res = await Task.updateOne(
    { _id: task._id, content: content._id, project: project._id, status: task.status },
    {
      $set: {
        status,
        statusBeforeHold: nextHoldMemory(task.type, task.status, status, task.statusBeforeHold ?? null),
        updatedBy: viewer.id,
      },
    }
  );
  if (!res.matchedCount) return fail("This task's status just changed. Reload and try again.");
  await logActivity({
    task: task._id,
    project: project._id,
    actor: viewer.id,
    type: "status_changed",
    data: { from: task.status, to: status, ...(move.kind === "override" ? { override: true } : {}) },
  });
  // Round 45: a Production now เสร็จสมบูรณ์ → its linked Clips at รอ Source move
  // to รอตัดต่อ (lib/tasks/sourceReady.js; legal arrows only, never backwards).
  if (task.type === "production") await applySourceReady({ ...task, status });
  // Round 46: left รอตรวจ by an escape hatch → the open review cycle is withdrawn.
  await withdrawOpenCycle(task, { from: task.status, to: status, actor: viewer.id });
  // Round 49: any status change may complete someone's assets; Set status… to
  // รอชิ้นงาน re-checks the task itself at once.
  await recheckAssetDependents([task._id]);
  if (status === "waiting_assets") await recheckAssetTask({ ...task, status });

  await recomputeRollups({ projectId: project._id, contentId: content._id });
  refresh();
  return { ok: true };
}

// ── Status flows (round 48): Production / Graphic / Photo primary buttons ──

const FLOW_FILE_LOCATION_MAX = 1000;
const STATUS_DENIED = DENIED.changeStatus;
const moveOpts = (viewer, project, task) => ({
  canOverride: canOverrideTaskStatus(viewer, project),
  hasRelatedAssets: taskHasRelatedAssets(task),
  statusBeforeHold: task.statusBeforeHold ?? null,
  ...reviewMoveOpts(task.type),
});

/**
 * A Task Detail primary button (lib/tasks/statusView.js FLOW_ACTIONS): ONE legal
 * move from the action's `from` status (canTransition), stamping Task.flow[stamp];
 * File Location actions also save it (Production → details.fileLocation; Photo →
 * its folder, or details.folderLocation without one). Same permission as Change
 * status. Form: projectId, contentId, taskId, actionId, fileLocation?
 */
export async function runFlowAction(formData) {
  const scope = await loadScope(formData);
  if (scope.error) return fail(scope.error);
  const { viewer, project, content } = scope;
  const task = await findContentTask(project, content, str(formData.get("taskId")));
  if (!task) return fail(TASK_NOT_FOUND);
  if (!canChangeTaskStatus(viewer, project, task)) return fail(project.status === "cancelled" ? PROJECT_CANCELLED : STATUS_DENIED);

  const actionId = str(formData.get("actionId"));
  const a = flowAction(task.type, actionId);
  if (!a || ["shoot", "publish", "postLinks"].includes(a.dialog)) return fail("This action isn't available for this task.");
  if (task.status !== a.from) return fail("This task's status just changed. Reload and try again.");
  // Round 49 draft exit: รอชิ้นงาน while an asset is pending, else รอเผยแพร่.
  let to = a.to;
  const set = { statusBeforeHold: null, updatedBy: viewer.id };
  if (a.branch) {
    const readiness = await readinessOf(task);
    to = draftExitTarget(readiness);
    set["flow.draftExit"] = readiness.total === 0 ? "no_assets" : readiness.allReady ? "skipped" : "waited";
    set["flow.assetsAtExit"] = readiness.total;
  }
  const move = canTransition(task.type, task.status, to, { ...moveOpts(viewer, project, task), ...(a.branch ? { hasRelatedAssets: true, allowAuto: true } : {}) });
  if (!move.ok) return fail(move.reason);
  set.status = to;
  if (a.stamp) set[`flow.${a.stamp}`] = new Date();
  let fileLocation = "";
  if (a.dialog === "fileLocation" && task.type === "production") {
    // Round 75: a Production may hold several File Locations (the first required,
    // extras optional, no limit) — details.fileLocations + the first mirrored.
    const parsed = parseLocations(str(formData.get("fileLocations")) || JSON.stringify([{ value: str(formData.get("fileLocation")) }]));
    if (parsed.error) return fail(CHECK_FIELDS, { fileLocation: parsed.error });
    Object.assign(set, locationsSet(parsed.locations));
    fileLocation = locationsText(parsed.locations);
  } else if (a.dialog === "fileLocation") {
    fileLocation = str(formData.get("fileLocation")).trim();
    if (!fileLocation) return fail(CHECK_FIELDS, { fileLocation: "ระบุ File Location" });
    if (fileLocation.length > FLOW_FILE_LOCATION_MAX) return fail(CHECK_FIELDS, { fileLocation: `ไม่เกิน ${FLOW_FILE_LOCATION_MAX} ตัวอักษร` });
    if (task.type !== "photo") set["details.fileLocation"] = fileLocation;
    else if (!task.folderId) set["details.folderLocation"] = fileLocation;
  }

  const res = await Task.updateOne({ _id: task._id, content: content._id, project: project._id, status: task.status }, { $set: set });
  if (!res.matchedCount) return fail("This task's status just changed. Reload and try again.");
  // Photo with a shared folder: the location is the FOLDER's (round 36).
  if (fileLocation && task.type === "photo" && task.folderId) {
    await TaskFolder.updateOne({ folderId: task.folderId, project: project._id }, { $set: { location: fileLocation } });
  }
  await logActivity({
    task: task._id,
    project: project._id,
    actor: viewer.id,
    type: "status_changed",
    data: { from: task.status, to, action: actionId, ...(fileLocation ? { fileLocation } : {}) },
  });
  // Round 45 automation, unchanged: Production เสร็จสมบูรณ์ → linked Clips at รอ Source.
  if (task.type === "production") await applySourceReady({ ...task, status: to });
  await recheckAssetDependents([task._id]); // round 49

  await recomputeRollups({ projectId: project._id, contentId: content._id });
  refresh();
  return { ok: true };
}

/**
 * Production "ตั้งวันถ่ายทำ" / "แก้ไขนัดถ่าย" (round 57.1): saves the WHOLE
 * session list (details.shootSessions, at least one; lib/tasks/shootSessions.js).
 * Same side effects as Edit Task: Due empty → the last session's day 18:00;
 * ยังไม่เริ่ม → นัดถ่ายแล้ว (automatic on the first session, or `advance=1` from the
 * primary button when sessions already existed); the linked Work Plan follows.
 * Form: projectId, contentId, taskId, shootSessions (JSON rows), advance?
 */
export async function setShootAction(formData) {
  const scope = await loadScope(formData);
  if (scope.error) return fail(scope.error);
  const { viewer, project, content } = scope;
  const task = await findContentTask(project, content, str(formData.get("taskId")));
  if (!task) return fail(TASK_NOT_FOUND);
  if (task.type !== "production") return fail("This task type has no shoot appointment.");
  if (!canChangeTaskStatus(viewer, project, task)) return fail(project.status === "cancelled" ? PROJECT_CANCELLED : STATUS_DENIED);

  let raw;
  try {
    raw = JSON.parse(str(formData.get("shootSessions")));
  } catch {
    raw = null;
  }
  if (!Array.isArray(raw) || !raw.length) return fail(CHECK_FIELDS, { shootSessions: "เพิ่มอย่างน้อย 1 วันถ่าย" });
  const parsed = parseShootSessions(raw, {
    storedIds: sessionsFromDetails(task.details).map((x) => x._id).filter(isHexId),
    newId: () => new mongoose.Types.ObjectId().toHexString(),
  });
  if (parsed.errors) return fail(CHECK_FIELDS, parsed.errors);

  // Round 59: a session location still stored (not migrated yet) moves to the task's locations.
  const details = { ...(task.details ?? {}), locations: moveSessionLocations(task.details).locations, shootSessions: parsed.value };
  delete details.shoot; // converted (round 57.1)
  const values = { details, startAt: task.startAt ?? null, dueAt: task.dueAt ?? null };
  let to = shootSideEffects(task, values);
  const a = str(formData.get("advance")) === "1" ? flowAction(task.type, "set_shoot") : null;
  if (!to && a && task.status === a.from) to = a.to;
  if (to) {
    const move = canTransition(task.type, task.status, to, moveOpts(viewer, project, task));
    if (!move.ok) return fail(move.reason);
  }
  const set = { details, updatedBy: viewer.id, ...(values.dueAt !== (task.dueAt ?? null) ? { dueAt: values.dueAt } : {}), ...(to ? { status: to, statusBeforeHold: null } : {}) };
  const res = await Task.updateOne({ _id: task._id, content: content._id, project: project._id, status: task.status }, { $set: set });
  if (!res.matchedCount) return fail("This task's status just changed. Reload and try again.");

  await logActivity(editEntries(task, { ...task, ...set }, { actor: viewer.id }));
  if (to) {
    await logActivity(
      a && to === a.to && autoStatusForSessions(task.type, task.status, sessionsFromDetails(task.details).length, parsed.value.length) == null
        ? { task: task._id, project: project._id, actor: viewer.id, type: "status_changed", data: { from: task.status, to, action: "set_shoot" } }
        : shootStatusEntry(task, project, task.status, to, parsed.value.length)
    );
    await recomputeRollups({ projectId: project._id, contentId: content._id });
    await recheckAssetDependents([task._id]); // round 49 (every status write)
  }
  await syncShootPlans({ ...task, ...set }, viewer.id);
  refresh();
  return { ok: true };
}

/**
 * Article "บันทึกการเผยแพร่" (round 49): ลิงก์บทความ* (http/https) + วันเวลาที่
 * เผยแพร่* → Task.flow.publishedUrl / publishedAt and รอเผยแพร่ → เผยแพร่แล้ว.
 * Same right as Change status. Form: projectId, contentId, taskId, url, date, time.
 */
export async function publishArticleAction(formData) {
  const scope = await loadScope(formData);
  if (scope.error) return fail(scope.error);
  const { viewer, project, content } = scope;
  const task = await findContentTask(project, content, str(formData.get("taskId")));
  if (!task) return fail(TASK_NOT_FOUND);
  if (task.type !== "article") return fail("Only articles are published here.");
  if (!canChangeTaskStatus(viewer, project, task)) return fail(project.status === "cancelled" ? PROJECT_CANCELLED : STATUS_DENIED);
  const a = flowAction("article", "publish");
  if (task.status !== a.from) return fail("This task's status just changed. Reload and try again.");
  const move = canTransition(task.type, task.status, a.to, moveOpts(viewer, project, task));
  if (!move.ok) return fail(move.reason);
  const parsed = parseArticlePublish({ url: str(formData.get("url")), date: str(formData.get("date")), time: str(formData.get("time")) });
  if (parsed.errors) return fail(CHECK_FIELDS, parsed.errors);

  const res = await Task.updateOne(
    { _id: task._id, content: content._id, project: project._id, status: task.status },
    {
      $set: {
        status: a.to,
        statusBeforeHold: null,
        updatedBy: viewer.id,
        "flow.publishedUrl": parsed.value.url,
        "flow.publishedAt": parsed.value.publishedAt,
      },
    }
  );
  if (!res.matchedCount) return fail("This task's status just changed. Reload and try again.");
  await logActivity({
    task: task._id,
    project: project._id,
    actor: viewer.id,
    type: "status_changed",
    data: { from: task.status, to: a.to, action: "publish", publishedUrl: parsed.value.url },
  });
  await recomputeRollups({ projectId: project._id, contentId: content._id });
  await recheckAssetDependents([task._id]); // an Article can be a Post's asset
  refresh();
  return { ok: true };
}

/**
 * Post "บันทึกการโพสต์" (round 49): one link per platform of the post (partial
 * saves allowed; a saved link is kept unless replaced). Once EVERY platform has
 * a link, รอเผยแพร่ → เผยแพร่แล้ว. Same right as Change status.
 * Form: projectId, contentId, taskId, links (JSON [{ platformId, url, date, time }]).
 * Errors: fieldErrors { "<platformId>": message }.
 */
export async function savePostLinksAction(formData) {
  const scope = await loadScope(formData);
  if (scope.error) return fail(scope.error);
  const { viewer, project, content } = scope;
  const task = await findContentTask(project, content, str(formData.get("taskId")));
  if (!task) return fail(TASK_NOT_FOUND);
  if (task.type !== "post") return fail("Only posts are published here.");
  if (!canChangeTaskStatus(viewer, project, task)) return fail(project.status === "cancelled" ? PROJECT_CANCELLED : STATUS_DENIED);
  const a = flowAction("post", "post_links");
  if (task.status !== a.from) return fail("This task's status just changed. Reload and try again.");

  const platformIds = [task.details?.platform].filter(Boolean).map(String);
  let raw = [];
  try {
    raw = JSON.parse(str(formData.get("links")) || "[]");
  } catch {
    raw = [];
  }
  const parsed = parsePostLinks(raw, platformIds);
  if (parsed.errors) return fail(CHECK_FIELDS, parsed.errors);
  const byId = new Map((task.flow?.publishLinks ?? []).map((l) => [String(l.platformId), l]));
  for (const l of parsed.value) byId.set(l.platformId, l);
  const links = platformIds.map((id) => byId.get(id)).filter(Boolean);
  const platforms = platformIds.map((id) => ({ id }));
  const complete = postLinksComplete(platforms, links);
  if (complete) {
    const move = canTransition(task.type, task.status, a.to, moveOpts(viewer, project, task));
    if (!move.ok) return fail(move.reason);
  }

  const res = await Task.updateOne(
    { _id: task._id, content: content._id, project: project._id, status: task.status },
    { $set: { "flow.publishLinks": links, updatedBy: viewer.id, ...(complete ? { status: a.to, statusBeforeHold: null } : {}) } }
  );
  if (!res.matchedCount) return fail("This task's status just changed. Reload and try again.");
  const base = { task: task._id, project: project._id, actor: viewer.id };
  await logActivity(
    complete
      ? { ...base, type: "status_changed", data: { from: task.status, to: a.to, action: "post_links", links: links.length } }
      : { ...base, type: "post_links", data: { saved: links.length, total: platformIds.length } }
  );
  if (complete) await recomputeRollups({ projectId: project._id, contentId: content._id });
  refresh();
  return { ok: true, published: complete };
}


/** Hard delete, reached only through the confirm dialog (task ⋯ → Delete task). */
export async function deleteTaskAction(formData) {
  const scope = await loadScope(formData);
  if (scope.error) return fail(scope.error);
  const { viewer, project, content } = scope;

  const task = await findContentTask(project, content, str(formData.get("taskId")));
  if (!task) return fail(TASK_NOT_FOUND);
  if (!canDeleteTask(viewer, project, task)) {
    return fail(
      project.status === "cancelled"
        ? PROJECT_CANCELLED
        : DENIED.deleteTask
    );
  }

  // Round 74: the ONE task cascade (lib/tasks/deleteStore.js, shared with the project
  // delete): children, outside references cleaned + their รอชิ้นงาน re-check, an
  // unused folder, Cloudinary photos, the AuditLog record, the parent's progress.
  // Works for standalone Post / Article tasks too (empty projectId → standalone scope).
  try {
    await deleteTaskCascade({ viewer, task, project, content });
  } catch (err) {
    console.error(`[tasks] delete ${String(task._id)} failed: ${err?.name ?? "Error"} ${String(err?.message ?? "").slice(0, 200)}`);
    return fail("ลบ Task ไม่สำเร็จ ลองใหม่อีกครั้ง (ข้อมูลยังไม่ถูกลบ)");
  }
  refresh();
  return { ok: true, title: task.title };
}

/** Round 74: counts + the tasks that will lose a reference, for the delete dialog (same permission). */
export async function taskDeleteSummaryAction(formData) {
  const scope = await loadScope(formData);
  if (scope.error) return fail(scope.error);
  const { viewer, project, content } = scope;
  const task = await findContentTask(project, content, str(formData.get("taskId")));
  if (!task) return fail(TASK_NOT_FOUND);
  if (!canDeleteTask(viewer, project, task)) return fail(DENIED.deleteTask);
  return { ok: true, title: task.title, summary: await taskDeleteSummary(task) };
}

/**
 * Drag to reorder the tasks of ONE content (display order only; numbers never
 * change). `orderedIds` must be exactly that content's current tasks. Same
 * permission as editing the content (canEditContent).
 */
export async function reorderTasksAction(projectId, contentId, orderedIds) {
  const viewer = await getProjectViewer();
  if (!viewer) return fail(SIGNED_OUT);
  const found = await projectForWrite(viewer, str(projectId));
  if (found.error) return fail(writeScopeMessage(found.error));
  const { project } = found;
  const content = await findProjectContent(project, str(contentId));
  if (!content) return fail(CONTENT_NOT_FOUND);
  if (!canReorderTasks(viewer, project, content)) {
    return fail(project.status === "cancelled" ? PROJECT_CANCELLED : DENIED.reorder);
  }

  const current = await siblingTasks(project, content);
  const check = validateReorder(current.map((t) => t._id.toString()), orderedIds);
  if (!check.ok) return fail("The task list changed. Reload the page and try again.");

  await Task.bulkWrite(orderWrites(check.ids, { content: content._id, project: project._id }));
  refresh();
  return { ok: true };
}

/**
 * Duplicate a task (lib/tasks/duplicate.js): same content, next task number,
 * placed right after the original; status reset, " (copy)", no photos, the SAME
 * folder as the original (round 36: no new Folder ID), nobody assigned and no
 * in-app notification (LINE-04B / 04C). Same permission as creating that type here.
 */
export async function duplicateTaskAction(formData) {
  const scope = await loadScope(formData);
  if (scope.error) return fail(scope.error);
  const { viewer, project, content } = scope;
  if (project.status === "cancelled") return fail(PROJECT_CANCELLED);

  const task = await findContentTask(project, content, str(formData.get("taskId")));
  if (!task) return fail(TASK_NOT_FOUND);
  if (!(await canCreateTask(viewer, project, task.type))) {
    return fail(`You can't create ${getTaskType(task.type)?.label ?? task.type} tasks in this project.`);
  }

  let copy;
  try {
    copy = await createNumbered(...taskSeqFor(content._id), buildTaskCopy(task, { createdBy: viewer.id }));
  } catch (err) {
    if (!(err instanceof DuplicateKeyError)) throw err;
    return fail(duplicateKeyMessage(err.kind));
  }
  if (!copy) return fail("Could not number this task — please try again.");
  await logActivity({ task: copy._id, project: project._id, actor: viewer.id, type: "created", data: { duplicatedFrom: task.title } });
  // LINE-04C: no in-app bell on a copy (kept presenters included), same as a content duplicate.
  after(() => lineAfterTaskSave(null, copy, viewer.id)); // LINE-04
  // Round 45: the copy keeps the Related Production link and starts at รอ Source.
  await applySourceReadyForClip(copy);
  // Round 64.1: no dates are copied (lib/tasks/duplicate.js) — no shoot sessions,
  // so no linked Work Plan entries for the copy.

  // Right after the original: (re)write the whole content's order (standalone: no manual order).
  if (content._id) {
    const ordered = sortByOrder(await siblingTasks(project, content)).map((t) => t._id.toString());
    const ids = insertAfter(ordered, task._id.toString(), copy._id.toString());
    await Task.bulkWrite(orderWrites(ids, { content: content._id, project: project._id }));
  }

  await recomputeRollups({ projectId: project._id, contentId: content._id });
  refresh();
  return { ok: true };
}

/**
 * Graphic photos: signed params for ONE direct browser upload to Cloudinary
 * (lib/cloudinary.js). Only for a viewer who may create or edit tasks in this
 * project (open, viewable).
 */
export async function signTaskPhotoUploadAction(projectId) {
  const viewer = await getProjectViewer();
  if (!viewer) return fail(SIGNED_OUT);
  const found = await projectForWrite(viewer, str(projectId));
  if (found.error) return fail(writeScopeMessage(found.error));
  const { project } = found;
  if (project.status === "cancelled") return fail(PROJECT_CANCELLED);
  try {
    return { ok: true, ...signTaskPhotoUpload(String(viewer.id)) };
  } catch {
    return fail("Photo upload isn't available right now.");
  }
}

/**
 * Remove a photo the viewer just uploaded in the form (not yet saved on any
 * task). Saved photos are deleted by the save/delete actions instead.
 */
export async function deleteUnsavedTaskPhotoAction(projectId, publicId) {
  const viewer = await getProjectViewer();
  if (!viewer) return fail(SIGNED_OUT);
  const found = await projectForWrite(viewer, str(projectId));
  if (found.error) return fail(writeScopeMessage(found.error));
  const { project } = found;
  const id = str(publicId);
  if (!isOwnTaskPhotoId(id, String(viewer.id))) return fail("That photo can't be removed.");
  if (await Task.exists({ "details.photos.publicId": id })) return { ok: true }; // saved: the save handles it
  await deleteTaskPhoto(id);
  return { ok: true };
}

/**
 * Task Detail → Activity: one more page (or a new filter) of a task's activity.
 * Same read rule as the panel (access.js taskReadAccess): the task's project is
 * visible, or the task is a Related Asset of a Post/Article in a visible project
 * (read-only). Reading only — no write is allowed here.
 * @param {string} taskId @param {string} filter all|status|edits|people|assets
 * @param {{ at: string, id: string } | null} cursor
 */
export async function loadTaskActivityAction(taskId, filter, cursor) {
  const viewer = await getProjectViewer();
  if (!viewer) return fail(SIGNED_OUT);
  const id = str(taskId);
  if (!/^[a-f0-9]{24}$/i.test(id)) return fail(TASK_NOT_FOUND);
  const task = await Task.findById(id).select("type project").lean();
  if (!task) return fail(TASK_NOT_FOUND);
  if ((await taskReadAccess(viewer, task)).mode === "none") return fail(TASK_NOT_FOUND);
  const page = await loadActivityPage(task, {
    filter: str(filter),
    cursor: cursor && typeof cursor === "object" ? { at: str(cursor.at), id: str(cursor.id) } : null,
  });
  return { ok: true, ...page };
}

/**
 * Task Detail panel data for one task id (round 35: loaded on the client, so an
 * open/close never re-renders the page). Same read rule as loadTaskPanel /
 * taskReadAccess — `panel: null` = "Task not found". Reading only.
 * @param {string} taskId
 */
export async function loadTaskPanelAction(taskId) {
  const viewer = await getProjectViewer();
  if (!viewer) return fail(SIGNED_OUT);
  const panel = await loadTaskPanel(viewer, str(taskId));
  // Round 82: Global Search "เปิดล่าสุด" (after the response; never blocks the panel).
  if (panel) after(() => recordRecent(viewer, "task", str(taskId)));
  return { ok: true, panel };
}

/**
 * Post "Related Assets" picker: Clip / Graphic / Photo / Article tasks from ANY
 * project (ruling: not limited to the viewer's projects), so any signed-in user
 * may search. Title or Folder ID (regex-escaped, case-insensitive), optional type,
 * newest first, max 30. Returns only what the rows show.
 * Round 85: optional `projectId` = the picker's "In Project" chip (only that
 * project's assets, still any type unless `type` narrows it).
 * @param {string} q @param {string} type "" (all) | clip | graphic | photo | article
 * @param {string} [projectId]
 */
export async function searchRelatedAssetsAction(q, type, projectId = "") {
  const viewer = await getProjectViewer();
  if (!viewer) return fail(SIGNED_OUT);
  const types = ASSET_TASK_TYPE_KEYS.includes(str(type)) ? [str(type)] : ASSET_TASK_TYPE_KEYS;
  const term = str(q).trim().slice(0, 100);
  const filter = { type: { $in: types } };
  if (str(projectId)) {
    if (!mongoose.isValidObjectId(str(projectId))) return { ok: true, results: [] };
    filter.project = str(projectId);
  }
  if (term) {
    const re = new RegExp(escapeRegex(term), "i");
    filter.$or = [{ title: re }, { folderId: re }];
  }
  // Round 97: archive Clip / Graphic / Photo / Article are selectable too (badge), after live ones.
  const tasks = await Task.find(filter)
    .sort({ archive: 1, createdAt: -1 })
    .limit(30)
    .select("type status title folderId project assignee archive")
    .lean();
  return { ok: true, results: await assetRows(tasks) };
}

/**
 * Related picker (Step 2): search the MSDB mirror, max 20. Only for a signed-in
 * viewer who can see the project. type: "course" (public + online) | "program" | "skill".
 */
export async function searchRelatedAction(projectId, type, q) {
  const viewer = await getProjectViewer();
  if (!viewer) return fail(SIGNED_OUT);
  // Round 63: no project = a standalone Post / Article form (any signed-in user).
  const found = str(projectId) ? await projectForWrite(viewer, str(projectId)) : { project: STANDALONE_PROJECT };
  if (found.error) return fail(writeScopeMessage(found.error));
  try {
    const results = await searchRelated({ type: str(type), q: str(q) });
    return { ok: true, results };
  } catch {
    return fail("Search is unavailable right now.");
  }
}
