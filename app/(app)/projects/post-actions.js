"use server";

// Every export of a "use server" module is a public POST endpoint.
// Export ONLY the post actions below; helpers stay module-private.
//
// Round 64 — Post Management calendar: drag a post to another day = move its
// Due ("วันเวลาโพสต์") to that Bangkok day, keeping the time. Rules
// (lib/tasks/postFilters.js checkReschedule): only someone who may EDIT the task
// (lib/projects/access.js canEditTask — admin, project owner or creator; a
// standalone post: admin or creator), never a เผยแพร่แล้ว / ยกเลิก post, and the
// post must already have a Due. Atomic on the Due it read (a concurrent change →
// "reload"). Activity: post_rescheduled { from, to }.

import { refresh } from "next/cache";
import mongoose from "mongoose";
import { STANDALONE_PROJECT, WRITE_NOT_FOUND, canEditTask, getProjectViewer, projectForWrite, writeScopeMessage } from "@/lib/projects/access";
import { logActivity } from "@/lib/tasks/activity";
import { checkReschedule } from "@/lib/tasks/postFilters";
import Task from "@/models/Task";

const fail = (error) => ({ ok: false, error });
const str = (v) => (typeof v === "string" ? v : "");

/**
 * @param {string} taskId @param {string} day "YYYY-MM-DD" (Bangkok)
 * @returns {Promise<{ ok: true, dueAt: string } | { ok: false, error: string }>}
 */
export async function reschedulePostAction(taskId, day) {
  const viewer = await getProjectViewer();
  if (!viewer) return fail("Your session has expired. Please sign in again.");
  const id = str(taskId);
  if (!mongoose.isValidObjectId(id)) return fail(WRITE_NOT_FOUND);
  const task = await Task.findOne({ _id: id, type: "post" }).lean();
  if (!task) return fail(WRITE_NOT_FOUND);
  // The task's scope: its (viewable) project, or the standalone one.
  // Round 76.2: "not found" vs "not yours" (access.js projectForWrite; same rule).
  const found = task.project ? await projectForWrite(viewer, String(task.project)) : { project: STANDALONE_PROJECT };
  if (found.error) return fail(writeScopeMessage(found.error));
  const { project } = found;

  const checked = checkReschedule({ status: task.status, dueAt: task.dueAt, canEdit: canEditTask(viewer, project, task), day: str(day) });
  if (checked.error) return fail(checked.error);
  if (checked.same) return { ok: true, dueAt: new Date(task.dueAt).toISOString() };

  const res = await Task.updateOne(
    { _id: task._id, project: task.project ?? null, dueAt: task.dueAt, status: task.status },
    { $set: { dueAt: checked.dueAt, updatedBy: viewer.id } }
  );
  if (!res.matchedCount) return fail("โพสต์นี้เพิ่งถูกแก้ไข — โหลดหน้าใหม่แล้วลองอีกครั้ง");
  await logActivity({
    task: task._id,
    project: task.project ?? null,
    actor: viewer.id,
    type: "post_rescheduled",
    data: { from: new Date(task.dueAt).toISOString(), to: checked.dueAt.toISOString() },
  });
  refresh();
  return { ok: true, dueAt: checked.dueAt.toISOString() };
}
