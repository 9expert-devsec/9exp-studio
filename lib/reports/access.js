// Who may see what under /reports (round 68). Server only. THE one place:
// the layout, the page, every loader and the share actions call these.
//
//   full      — superadmin / manager (lib/permissionRules.js full access): every
//               platform tab, ภาพรวม, Playlist, share links.
//   playlist  — a role with the OPT-IN permission reports_playlist (e.g.
//               instructors): YouTube › Playlist only. Every other variant and
//               loader answers notFound() — enforced here, not just hidden.
//   null      — no access (notFound()).
// The caller is re-read from the DB on every request (lib/team.js), never the JWT.

import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { hasPermission } from "@/lib/permissions";
import { REPORTS_PLAYLIST, isFullAccess } from "@/lib/permissionRules";
import { getActiveUser } from "@/lib/team";

/** @returns {Promise<{ me: object, level: "full" | "playlist" } | null>} */
export const getReportAccess = cache(async () => {
  const me = await getActiveUser();
  if (!me) return null;
  if (isFullAccess(me)) return { me, level: "full" };
  if (await hasPermission(me, REPORTS_PLAYLIST)) return { me, level: "playlist" };
  return null;
});

/** Full access (ภาพรวม, other platforms, share links) or notFound(). */
export async function requireFullReport() {
  const a = await getReportAccess();
  if (a?.level !== "full") notFound();
  return a;
}

/** Full access or the Playlist permission, or notFound(). */
export async function requirePlaylistReport() {
  const a = await getReportAccess();
  if (!a) notFound();
  return a;
}
