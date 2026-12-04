// Task Detail read access — the pure decision (no DB), shared by the server
// (lib/projects/access.js taskReadAccess) and node checks.
//
// Round 76.1 ruling (owner): EVERY signed-in user may open and read ANY task —
// e.g. from the Dashboard, which shows every team's tasks. Only people with the
// right through the project / the task itself may CHANGE it.
//
//   "full"      the viewer can see the task's own project (admin / owner / member),
//               or the task is a standalone Post / Article (round 63: everyone)
//   "read_only" any other signed-in viewer — this replaces the round-34 (Related
//               Asset linked from a visible project) and round-69 (Content Library
//               item) special cases, which were narrower versions of the same rule
//   "none"      signed out, or the task / its project doesn't exist → "Task not found"
// Read-only never grants a write: every action keeps its own permission check
// (canView / canEditTask / canChangeTaskStatus / findViewableProject …).

/**
 * @param {{ signedIn: boolean, projectExists: boolean, canViewOwnProject: boolean }} input
 * @returns {"full" | "read_only" | "none"}
 */
export function decideTaskPanelAccess({ signedIn, projectExists, canViewOwnProject }) {
  if (!signedIn || !projectExists) return "none";
  return canViewOwnProject ? "full" : "read_only";
}
