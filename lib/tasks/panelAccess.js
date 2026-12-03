// Task Detail read access — the pure decision (no DB), shared by the server
// (lib/projects/access.js taskReadAccess) and node checks.
//
//   "full"      the viewer can see the task's own project (admin / owner / member)
//   "read_only" they can't, BUT the task is a Related Asset type (Clip / Graphic /
//               Photo / Article) and at least one Post or Article that links it
//               lives in a project the viewer CAN see (round 34 ruling) — or
//               (round 69) it is a Content Library item (finished Clip / Graphic /
//               Photo / Article), which every signed-in user may browse
//   "none"      anything else → "Task not found"
// Read-only never grants a write: every action keeps its own permission check.

import { ASSET_TASK_TYPE_KEYS } from "./types.js";

const LINKING_TYPES = ["post", "article"];

/**
 * @param {{ canViewOwnProject: boolean, taskType: string,
 *           linkedFrom: { type: string, projectVisible: boolean }[] }} input
 *   linkedFrom: the tasks whose details.relatedAssets include this task
 *   inLibrary: the task is a Content Library item right now (lib/library/rules.js isLibraryItem)
 * @returns {"full" | "read_only" | "none"}
 */
export function decideTaskPanelAccess({ canViewOwnProject, taskType, linkedFrom = [], inLibrary = false }) {
  if (canViewOwnProject) return "full";
  if (!ASSET_TASK_TYPE_KEYS.includes(taskType)) return "none";
  if (inLibrary) return "read_only";
  const visibleLink = linkedFrom.some((l) => LINKING_TYPES.includes(l.type) && l.projectVisible);
  return visibleLink ? "read_only" : "none";
}
