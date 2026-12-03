// ระบบ & API (round 71): SUPERADMIN ONLY — not Manager. Server only. The sidebar
// item, the page, every loader and every action call this; anyone else gets
// notFound() (the page / data don't exist for them). Role re-read from the DB.

import "server-only";
import { notFound } from "next/navigation";
import { SUPERADMIN } from "@/lib/permissionRules";
import { getActiveUser } from "@/lib/team";

/** Is this user (a fresh DB doc) the superadmin? */
export const isSuperadmin = (user) => !!user && user.role === SUPERADMIN;

/** The superadmin caller, or notFound(). */
export async function requireSuperadmin() {
  const me = await getActiveUser();
  if (!isSuperadmin(me)) notFound();
  return me;
}
