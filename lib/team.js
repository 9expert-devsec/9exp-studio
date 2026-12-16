// Team Management data-access layer (server only).
//
// NOT a "use server" module, so nothing here is a POST endpoint. Pages and the
// server actions in app/(app)/team/** import these helpers.
//
// Authorization: the caller's session only identifies them. Their role and
// active status are re-read from MongoDB on every call, so a stale JWT role is
// never trusted for Team Management.
//
// KNOWN LIMITATIONS (sessions are JWTs, checked at the edge with no DB lookup):
// - A role change or deactivation reaches the affected user's own session only at
//   their next sign-in, or when their JWT expires (7 days). Team Management
//   itself is not affected: it re-reads the caller's role from the DB.
// - Deactivation blocks NEW sign-ins immediately (auth.js `authorize` checks isActive).

import mongoose from "mongoose";
import { auth } from "@/auth";
import dbConnect from "@/lib/db";
import { formatDate, formatDateTime, formatDayTime } from "@/lib/format";
import { weeklyHoursOf } from "@/lib/weeklyHours";
import { SUPERADMIN, isFullAccess, roleGrantsView, rolePermissionsView } from "@/lib/permissionRules";
import LineGroupMember from "@/models/LineGroupMember";
import Role from "@/models/Role";
import User from "@/models/User";

// The key itself lives in lib/permissionRules.js (pure, client-safe).
export { SUPERADMIN };

export const FULL_ACCESS_ERROR = "Only a Manager or Super Admin can do this.";

export const MUST_CHANGE_PASSWORD_ERROR =
  "You must set a new password before continuing. Go to /first-login.";

async function readCaller() {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId || !mongoose.isValidObjectId(userId)) return null;

  await dbConnect();
  return User.findById(userId).select("name role isActive mustChangePassword avatar.url").lean();
}

/**
 * Any signed-in, active user who does not still have to change their password, as a
 * fresh DB doc (role read from the DB, never the JWT), or null. Shared by other
 * modules' access checks (e.g. lib/projects/access.js).
 */
export async function getActiveUser() {
  const me = await readCaller();
  if (!me || !me.isActive || me.mustChangePassword) return null;
  return me;
}

/**
 * For pages: the signed-in caller as a fresh DB doc, or null unless they are an
 * active full-access user (superadmin or manager, lib/permissionRules.js) who does
 * not still have to change their password.
 * @returns {Promise<{ _id: mongoose.Types.ObjectId, name: string, role: string } | null>}
 */
export async function getFullAccessUser() {
  const me = await readCaller();
  if (!me || !me.isActive || me.mustChangePassword || !isFullAccess(me)) return null;
  return me;
}

/**
 * For server actions: the same check, with a clear reason when it fails.
 * The mustChangePassword check reads the DB doc (the JWT flag is only a convenience).
 * Account actions ALSO check canManageAccount / canAssignRole against the target.
 * @returns {Promise<{ me: object } | { error: string }>}
 */
export async function authorizeFullAccess() {
  const me = await readCaller();
  if (!me || !me.isActive) return { error: "Your session has expired. Please sign in again." };
  if (me.mustChangePassword) return { error: MUST_CHANGE_PASSWORD_ERROR };
  if (!isFullAccess(me)) return { error: FULL_ACCESS_ERROR };
  return { me };
}

/** Roles with the number of accounts using each key, for /team/roles. */
export async function loadRolesView() {
  const [roles, counts] = await Promise.all([
    Role.find().sort({ isSystem: -1, name: 1 }).lean(),
    User.aggregate([{ $group: { _id: "$role", count: { $sum: 1 } } }]),
  ]);
  const countByKey = new Map(counts.map((c) => [c._id, c.count]));

  return roles.map((r) => ({
    id: r._id.toString(),
    key: r.key,
    name: r.name,
    description: r.description ?? "",
    isSystem: !!r.isSystem,
    accountCount: countByKey.get(r.key) ?? 0,
    // null = not configured (unrestricted); see lib/permissions.js.
    taskTypes: Array.isArray(r.taskTypes) ? r.taskTypes : null,
    // Effective list: keys this role never configured (e.g. a newly added one) show as allowed.
    permissions: rolePermissionsView(r),
    // Round 68: opt-in grants (e.g. reports_playlist) — never implied.
    grants: roleGrantsView(r),
  }));
}

/**
 * Accounts plus the role options, for /team/accounts. Never selects passwordHash.
 * Round LINE-02: + each account's LINE binding, and `lineMembers` (the picker): the LINE
 * users seen in the team's group, newest first. The raw lineUserId stays on the server;
 * the browser only gets the LineGroupMember _id.
 */
export async function loadAccountsView() {
  const [users, roles, members] = await Promise.all([
    User.find()
      .select("name email role isActive lockedUntil lastLoginAt createdAt avatar.url weeklyHours lineUserId")
      .sort({ createdAt: -1 })
      .lean(),
    Role.find().select("key name").sort({ isSystem: -1, name: 1 }).lean(),
    LineGroupMember.find().select("lineUserId displayName lastSeenAt").sort({ lastSeenAt: -1 }).lean(),
  ]);

  const roleName = new Map(roles.map((r) => [r.key, r.name]));
  const now = new Date();
  const memberByLine = new Map(members.map((m) => [m.lineUserId, m]));
  const ownerByLine = new Map(users.filter((u) => u.lineUserId).map((u) => [u.lineUserId, u.name]));

  const accounts = users.map((u) => {
    const locked = !!u.lockedUntil && u.lockedUntil > now;
    const member = u.lineUserId ? memberByLine.get(u.lineUserId) : null;
    return {
      id: u._id.toString(),
      name: u.name,
      email: u.email,
      avatarUrl: u.avatar?.url ?? null,
      roleKey: u.role,
      roleName: roleName.get(u.role) ?? u.role,
      roleKnown: roleName.has(u.role),
      isActive: !!u.isActive,
      weeklyHours: weeklyHoursOf(u), // round 80 (missing = 40)
      locked,
      status: !u.isActive ? "inactive" : locked ? "locked" : "active",
      lastLoginLabel: formatDateTime(u.lastLoginAt),
      createdLabel: formatDate(u.createdAt),
      // memberId = its row in lineMembers (null when unbound, or that row is gone).
      line: { bound: !!u.lineUserId, displayName: member?.displayName ?? null, memberId: member?._id.toString() ?? null },
    };
  });

  return {
    accounts,
    roles: roles.map((r) => ({ key: r.key, name: r.name })),
    lineMembers: members.map((m) => ({
      id: m._id.toString(),
      displayName: m.displayName ?? null,
      lastSeenAt: formatDayTime(m.lastSeenAt, now),
      boundToName: ownerByLine.get(m.lineUserId) ?? null,
    })),
  };
}
