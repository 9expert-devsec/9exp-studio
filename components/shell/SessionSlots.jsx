// Server components that read the session. Each is rendered inside <Suspense>
// by app/(app)/layout.js (required under cacheComponents).

import mongoose from "mongoose";
import Link from "next/link";
import Avatar from "@/components/ui/Avatar";
import { auth } from "@/auth";
import dbConnect from "@/lib/db";
import { hasPermission } from "@/lib/permissions";
import { REPORTS_PLAYLIST, SUPERADMIN, isFullAccess } from "@/lib/permissionRules";
import { signOutAction } from "@/lib/session-actions";
import Role from "@/models/Role";
import User from "@/models/User";
import TeamNavLink from "./TeamNavLink";
import UserMenu from "./UserMenu";

// Display only: hides Reports + Team Management from anyone without full access
// (superadmin or manager). Round 68: Reports also shows for a role with the opt-in
// "ดู Playlist ในรายงาน" permission. Access itself is enforced server-side by
// app/(app)/reports/** and app/(app)/team/** (pages and actions re-read the role
// from the DB).
export async function FullAccessNavItems() {
  const session = await auth();
  if (!isFullAccess(session?.user)) {
    if (!session?.user) return null;
    let playlistOnly = false;
    try {
      await dbConnect();
      playlistOnly = await hasPermission(session.user, REPORTS_PLAYLIST);
    } catch {
      playlistOnly = false; // DB unreachable: hide the item (the page checks anyway)
    }
    return playlistOnly ? <TeamNavLink which="reports" /> : null;
  }
  return (
    <>
      <TeamNavLink which="reports" />
      <TeamNavLink which="team" />
      {/* Round 71: superadmin only (the /system page and its actions re-check the DB role). */}
      {session.user.role === SUPERADMIN && <TeamNavLink which="system" />}
    </>
  );
}

// Display data read from the DB (not the JWT): the role's name ("Super Admin", not
// "superadmin") and the avatar URL. Falls back to the key / initials if a doc is
// missing or the DB is unreachable.
async function pillDataFor(userId, roleKey) {
  const fallback = { roleName: roleKey ?? "", avatarUrl: null };
  try {
    await dbConnect();
    const [role, me] = await Promise.all([
      roleKey ? Role.findOne({ key: roleKey }).select("name").lean() : null,
      userId && mongoose.isValidObjectId(userId)
        ? User.findById(userId).select("avatar.url").lean()
        : null,
    ]);
    return { roleName: role?.name ?? fallback.roleName, avatarUrl: me?.avatar?.url ?? null };
  } catch {
    return fallback;
  }
}

export async function UserMenuSlot() {
  const session = await auth();
  const user = session?.user;
  if (!user) return null;

  const { roleName, avatarUrl } = await pillDataFor(user.id, user.role);

  return (
    <UserMenu
      user={{ name: user.name ?? "", email: user.email ?? "", roleName, avatarUrl }}
      signOutAction={signOutAction}
    />
  );
}

export function UserMenuSkeleton() {
  return (
    <div
      className="flex h-[34px] items-center gap-2 rounded-[18px] border border-control-line bg-control p-1 pr-2"
      aria-hidden="true"
    >
      <span className="size-6 animate-pulse rounded-[10px] bg-track" />
      <span className="hidden h-3 w-16 animate-pulse rounded bg-track sm:block" />
    </div>
  );
}

// ── Round 86: mobile shell (< lg) ────────────────────────────────────────────

/** Mobile top bar: the 40px avatar circle → Account. */
export async function MobileAvatarSlot() {
  const session = await auth();
  const user = session?.user;
  if (!user) return null;
  const { avatarUrl } = await pillDataFor(user.id, user.role);
  return (
    <Link
      href="/account"
      aria-label={`Account: ${user.name ?? ""}`}
      className="flex size-10 shrink-0 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
    >
      <Avatar name={user.name ?? ""} url={avatarUrl} size={40} round />
    </Link>
  );
}

/** Menu drawer: avatar, name (bold), role name (muted). */
export async function MobileUserCardSlot() {
  const session = await auth();
  const user = session?.user;
  if (!user) return null;
  const { roleName, avatarUrl } = await pillDataFor(user.id, user.role);
  return (
    <div className="flex items-center gap-3 rounded-[14px] bg-white/[0.04] px-3 py-3">
      <Avatar name={user.name ?? ""} url={avatarUrl} size={44} round />
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-h3 text-nav-fg-active">{user.name}</span>
        <span className="truncate text-meta text-nav-fg">{roleName}</span>
      </span>
    </div>
  );
}

export function MobileAvatarSkeleton() {
  return <span className="size-10 shrink-0 animate-pulse rounded-full bg-track" aria-hidden="true" />;
}
