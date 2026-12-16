"use server";

// Every export of a "use server" module is a public POST endpoint.
// Export ONLY the seven account actions (four account + two avatar + one LINE binding);
// helpers stay module-private.
//
// Every action:
//   1. re-reads the caller's session and 2. re-reads the caller's user doc from the
//      DB (authorizeFullAccess): an active superadmin or manager who does not
//      still have to change their own password. A stale JWT role/flag is never
//      trusted;
//   2b. checks canManageAccount against the TARGET read fresh from the DB, and
//      canAssignRole for the role it would give (lib/permissionRules.js): only a
//      superadmin may touch a superadmin account or hand out the superadmin role;
//   3. validates every input;
//   4. takes the target's role only from the validated `role` field, checked
//      against the `roles` collection. Nothing else about roles/permissions is read.
//
// Passwords: generated ones are returned to the caller ONCE in the action result;
// chosen ones are never echoed back. Neither is stored in plain text or logged.
// Admin-provisioned passwords set mustChangePassword: the person must replace them
// at their first sign-in (/first-login).
//
// See lib/team.js for the JWT session limitations (role/active changes reach the
// affected user's session at their next sign-in).

import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { refresh } from "next/cache";
import { readAvatarFile, removeAvatar, replaceAvatar } from "@/lib/avatar";
import { BCRYPT_COST, generateTemporaryPassword, validateNewPassword } from "@/lib/password";
import { MANAGE_ACCOUNT_DENIED, canAssignRole, canManageAccount } from "@/lib/permissionRules";
import { SUPERADMIN, authorizeFullAccess } from "@/lib/team";
import { parseWeeklyHours } from "@/lib/weeklyHours";
import LineGroupMember from "@/models/LineGroupMember";
import Role from "@/models/Role";
import User from "@/models/User";

const NAME_MAX = 100;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const fail = (error) => ({ ok: false, error });
const str = (v) => (typeof v === "string" ? v : "");
const LAST_SUPERADMIN =
  "This would leave no active Super Admin. Make another account an active Super Admin first.";
const PHOTO_WARNING = "Account created, but the photo could not be uploaded.";

function readName(formData) {
  const name = str(formData.get("name")).trim();
  if (!name) return { error: "Name is required." };
  if (name.length > NAME_MAX) return { error: `Name must be at most ${NAME_MAX} characters.` };
  return { name };
}

async function readRole(formData) {
  const role = str(formData.get("role")).trim().toLowerCase();
  if (!role || !(await Role.exists({ key: role }))) return { error: "Choose a valid role." };
  return { role };
}

async function findTarget(formData) {
  const id = str(formData.get("id"));
  if (!mongoose.isValidObjectId(id)) return null;
  return User.findById(id).select("role isActive").lean();
}

// authorizeFullAccess + the target (fresh from the DB) + canManageAccount.
// Returns { me, target } or { error }.
async function authorizeOnTarget(formData) {
  const caller = await authorizeFullAccess();
  if (caller.error) return caller;
  const target = await findTarget(formData);
  if (!target) return { error: "That account no longer exists." };
  if (!canManageAccount(caller.me, target)) return { error: MANAGE_ACCOUNT_DENIED };
  return { me: caller.me, target };
}

// True when `target` is an active superadmin now, will not be after the write,
// and no other active superadmin exists.
async function removesLastSuperadmin(target, next) {
  const isNow = target.isActive && target.role === SUPERADMIN;
  const willBe = next.isActive && next.role === SUPERADMIN;
  if (!isNow || willBe) return false;
  const others = await User.countDocuments({
    _id: { $ne: target._id },
    role: SUPERADMIN,
    isActive: true,
  });
  return others === 0;
}

// passwordMode: "generate" (default) | "set" (password + passwordConfirm, same rules
// as /first-login). Returns the hash, plus the plain password ONLY when generated.
async function readPasswordChoice(formData) {
  const mode = str(formData.get("passwordMode")) === "set" ? "set" : "generate";
  if (mode === "set") {
    const password = str(formData.get("password"));
    const error = validateNewPassword(password, str(formData.get("passwordConfirm")));
    if (error) return { error };
    return { mode, passwordHash: await bcrypt.hash(password, BCRYPT_COST) };
  }
  const password = generateTemporaryPassword();
  return { mode, password, passwordHash: await bcrypt.hash(password, BCRYPT_COST) };
}

// Optional `avatar` file on create. Missing/empty = no photo.
function hasAvatar(formData) {
  const file = formData.get("avatar");
  return !!file && typeof file !== "string" && file.size > 0;
}

export async function createAccountAction(formData) {
  const caller = await authorizeFullAccess();
  if (caller.error) return fail(caller.error);

  const email = str(formData.get("email")).trim().toLowerCase();
  if (!EMAIL_RE.test(email)) return fail("Enter a valid email address.");

  const name = readName(formData);
  if (name.error) return fail(name.error);

  const role = await readRole(formData);
  if (role.error) return fail(role.error);
  if (!canAssignRole(caller.me, role.role)) return fail(MANAGE_ACCOUNT_DENIED);
  // Round 80: ชั่วโมงทำงานต่อสัปดาห์ (blank = 40).
  const hours = parseWeeklyHours(formData.get("weeklyHours"));
  if (hours.error) return fail(hours.error);

  // Validate the photo up front, but upload it only after the account exists.
  let avatar = null;
  let warning;
  if (hasAvatar(formData)) {
    avatar = await readAvatarFile(formData);
    if (avatar.error) {
      warning = PHOTO_WARNING;
      avatar = null;
    }
  }

  const choice = await readPasswordChoice(formData);
  if (choice.error) return fail(choice.error);

  if (await User.exists({ email })) return fail("An account with this email already exists.");

  let user;
  try {
    user = await User.create({
      email,
      name: name.name,
      role: role.role,
      weeklyHours: hours.value,
      passwordHash: choice.passwordHash,
      mustChangePassword: true,
    });
  } catch (err) {
    if (err?.code === 11000) return fail("An account with this email already exists.");
    throw err;
  }

  // Same helper as round 13: upload, save, and delete the new upload if the save
  // fails (guarded delete). A photo failure keeps the account.
  if (avatar) {
    const result = await replaceAvatar(user._id, avatar.buffer);
    if (!result.ok) warning = PHOTO_WARNING;
  }

  refresh();
  return {
    ok: true,
    mode: choice.mode,
    ...(choice.mode === "generate" ? { password: choice.password } : {}),
    ...(warning ? { warning } : {}),
  };
}

export async function updateAccountAction(formData) {
  const auth = await authorizeOnTarget(formData);
  if (auth.error) return fail(auth.error);
  const { me, target } = auth;

  const name = readName(formData);
  if (name.error) return fail(name.error);

  const role = await readRole(formData);
  if (role.error) return fail(role.error);
  if (role.role !== target.role && !canAssignRole(me, role.role)) return fail(MANAGE_ACCOUNT_DENIED);

  const isActive = str(formData.get("isActive")) === "true";
  const isSelf = target._id.equals(me._id);
  const hours = parseWeeklyHours(formData.get("weeklyHours"));
  if (hours.error) return fail(hours.error);

  if (isSelf && !isActive) return fail("You cannot deactivate your own account.");
  if (isSelf && role.role !== target.role) return fail("You cannot change your own role.");
  if (await removesLastSuperadmin(target, { role: role.role, isActive })) {
    return fail(LAST_SUPERADMIN);
  }

  await User.updateOne(
    { _id: target._id },
    { $set: { name: name.name, role: role.role, isActive, weeklyHours: hours.value } }
  );

  refresh();
  return { ok: true };
}

// KNOWN LIMITATION: sessions are JWTs, so a session the target already has keeps
// working until it expires (7 days). Their NEXT sign-in needs the new password and
// then the forced change at /first-login.
export async function resetPasswordAction(formData) {
  const auth = await authorizeOnTarget(formData);
  if (auth.error) return fail(auth.error);
  const { me, target } = auth;
  if (target._id.equals(me._id)) {
    return fail("You cannot reset your own password here. Change it on the Account page.");
  }

  const choice = await readPasswordChoice(formData);
  if (choice.error) return fail(choice.error);

  await User.updateOne(
    { _id: target._id },
    {
      $set: {
        passwordHash: choice.passwordHash,
        passwordChangedAt: new Date(),
        mustChangePassword: true,
        failedLoginCount: 0,
      },
      $unset: { lockedUntil: 1 },
    }
  );

  refresh();
  return {
    ok: true,
    mode: choice.mode,
    ...(choice.mode === "generate" ? { password: choice.password } : {}),
  };
}

export async function unlockAccountAction(formData) {
  const auth = await authorizeOnTarget(formData);
  if (auth.error) return fail(auth.error);
  const { target } = auth;

  await User.updateOne(
    { _id: target._id },
    { $set: { failedLoginCount: 0 }, $unset: { lockedUntil: 1 } }
  );

  refresh();
  return { ok: true };
}

// Profile picture for any account (full access; a superadmin's only by a
// superadmin). Same validation and upload-then-save-then-delete-old flow as the
// self-service actions (lib/avatar.js).
export async function updateAccountAvatarAction(formData) {
  const auth = await authorizeOnTarget(formData);
  if (auth.error) return fail(auth.error);
  const { target } = auth;

  const file = await readAvatarFile(formData);
  if (file.error) return fail(file.error);

  const result = await replaceAvatar(target._id, file.buffer);
  if (result.ok) refresh();
  return result;
}

export async function removeAccountAvatarAction(formData) {
  const auth = await authorizeOnTarget(formData);
  if (auth.error) return fail(auth.error);
  const { target } = auth;

  const result = await removeAvatar(target._id);
  if (result.ok) refresh();
  return result;
}

// Round LINE-02: bind the account to a LINE user seen in the team's group, or unbind it
// (empty lineMemberId). The browser only knows the LineGroupMember _id, never the raw LINE
// user ID. A LINE user bound to another account is refused, not moved: unbind there first.
export async function setAccountLineAction(formData) {
  const auth = await authorizeOnTarget(formData);
  if (auth.error) return fail(auth.error);
  const { target } = auth;

  const memberId = formData.get("lineMemberId");
  if (typeof memberId !== "string") return fail("ข้อมูลไม่ถูกต้อง");

  if (!memberId) {
    await User.updateOne({ _id: target._id }, { $unset: { lineUserId: 1 } });
    refresh();
    return { ok: true };
  }

  const member = mongoose.isValidObjectId(memberId)
    ? await LineGroupMember.findById(memberId).select("lineUserId").lean()
    : null;
  if (!member) return fail("ไม่พบรายชื่อ LINE นี้แล้ว รีเฟรชหน้านี้แล้วลองใหม่");

  const boundElsewhere = async () => {
    const owner = await User.findOne({ lineUserId: member.lineUserId, _id: { $ne: target._id } }).select("name").lean();
    return owner ? fail(`LINE นี้ผูกกับบัญชี ${owner.name} อยู่แล้ว`) : null;
  };
  const taken = await boundElsewhere();
  if (taken) return taken;

  try {
    await User.updateOne({ _id: target._id }, { $set: { lineUserId: member.lineUserId } });
  } catch (err) {
    if (err?.code !== 11000) throw err;
    // The unique index: another account was bound to it just now.
    return (await boundElsewhere()) ?? fail("ผูก LINE ไม่สำเร็จ ลองใหม่อีกครั้ง");
  }

  refresh();
  return { ok: true };
}
