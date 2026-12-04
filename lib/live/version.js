// Live refresh change markers (round 75). Server only. A marker is a short string
// that changes whenever something the page shows may have changed — it is NEVER the
// data itself, so polling it is cheap (a few indexed reads):
//   task:<id>     the task's updatedAt + its latest Activity entry (status moves,
//                 edits, reviews, comments… all write Activity) — "gone" if deleted
//   project:<id>  the project's tasks (latest updatedAt + count), contents (latest
//                 updatedAt + count) and the latest Activity in the project
//   global        every task (latest updatedAt + count) + the latest Activity —
//                 All Tasks, My Workspace, Review Queue, Post / Article Management,
//                 and the Dashboard next round
//   notifications the viewer's OWN notifications (round 83): todo + all counts + the
//                 latest change — the bell (components/notifications) polls it
// Access: the caller must be signed in; task / project scopes also need read access
// (lib/projects/access.js) — otherwise null (the route answers 404 and the client stops).

import "server-only";
import mongoose from "mongoose";
import dbConnect from "@/lib/db";
import { findViewableProject, taskReadAccess } from "@/lib/projects/access";
import { liveMarker } from "@/lib/notifications/read";
import Content from "@/models/Content";
import Task from "@/models/Task";
import TaskActivity from "@/models/TaskActivity";

const ms = (d) => (d ? new Date(d).getTime() : 0);

async function latest(Model, filter, field) {
  const doc = await Model.findOne(filter).sort({ [field]: -1 }).select(field).lean();
  return ms(doc?.[field]);
}

/** Parse "task:<id>" / "project:<id>" / "global". */
export function parseScope(raw) {
  const s = String(raw ?? "");
  if (s === "global") return { kind: "global" };
  if (s === "notifications") return { kind: "notifications" };
  const m = /^(task|project):([a-f0-9]{24})$/i.exec(s);
  return m ? { kind: m[1], id: m[2] } : null;
}

/** The marker for a scope, or null when the viewer may not see it. */
export async function liveVersion(viewer, scope) {
  if (!viewer || !scope) return null;
  await dbConnect();
  if (scope.kind === "notifications") return `n${await liveMarker(viewer)}`;
  if (scope.kind === "task") {
    const task = await Task.findById(scope.id).select("type project updatedAt").lean();
    if (!task) return "gone";
    if ((await taskReadAccess(viewer, task)).mode === "none") return null;
    return `t${ms(task.updatedAt)}.a${await latest(TaskActivity, { task: task._id }, "createdAt")}`;
  }
  if (scope.kind === "project") {
    const project = await findViewableProject(viewer, scope.id);
    if (!project) return null;
    const pid = new mongoose.Types.ObjectId(scope.id);
    const [tUp, tN, cUp, cN, aAt] = await Promise.all([
      latest(Task, { project: pid }, "updatedAt"),
      Task.countDocuments({ project: pid }),
      latest(Content, { project: pid }, "updatedAt"),
      Content.countDocuments({ project: pid }),
      latest(TaskActivity, { project: pid }, "createdAt"),
    ]);
    return `t${tUp}.${tN}.c${cUp}.${cN}.a${aAt}`;
  }
  const [tUp, tN, aAt] = await Promise.all([latest(Task, {}, "updatedAt"), Task.estimatedDocumentCount(), latest(TaskActivity, {}, "createdAt")]);
  return `t${tUp}.${tN}.a${aAt}`;
}
