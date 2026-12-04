"use server";

// Team Management → Folder ID (round 84). Manager / superadmin only: every action
// re-reads the caller (authorizeFullAccess) — the page guard is not the only gate.

import { refresh } from "next/cache";
import { renameFolderId, setNextFolderNumber } from "@/lib/tasks/folderCounter";
import { isYYMM, parseFolderId } from "@/lib/tasks/folderId";
import { authorizeFullAccess } from "@/lib/team";

const fail = (error) => ({ ok: false, error });
const str = (v) => (typeof v === "string" ? v : "");

/** Next number for a month + suffix; blocked when that ID is used by a live task. */
export async function setFolderNextNumberAction(formData) {
  const caller = await authorizeFullAccess();
  if (caller.error) return fail(caller.error);
  const raw = str(formData.get("next")).trim();
  const next = /^\d{1,6}$/.test(raw) ? Number(raw) : NaN;
  const yymm = str(formData.get("yymm"));
  if (!isYYMM(yymm)) return fail("เดือนไม่ถูกต้อง");
  const res = await setNextFolderNumber(str(formData.get("suffix")), next, yymm);
  if (!res.ok) return fail(res.error);
  refresh();
  return { ok: true, nextId: res.nextId };
}

/** Rename a Folder ID for every task that shares it (+ its folder record). */
export async function renameFolderIdAction(formData) {
  const caller = await authorizeFullAccess();
  if (caller.error) return fail(caller.error);
  const from = str(formData.get("from"));
  if (!parseFolderId(from)) return fail("Folder ID เดิมไม่ถูกต้อง");
  const res = await renameFolderId(from, str(formData.get("to")), caller.me._id);
  if (!res.ok) return fail(res.error);
  refresh();
  return { ok: true, count: res.count, from: res.from, to: res.to };
}
