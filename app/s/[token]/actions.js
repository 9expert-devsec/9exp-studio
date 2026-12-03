"use server";

// Every export of a "use server" module is a public POST endpoint — these two are
// meant to be public (the share page has no Studio session). Each one re-resolves
// the link from the raw token on the server (valid = not revoked, not expired);
// nothing here trusts the client. The token and PIN are never logged.

import { cookies } from "next/headers";
import { attemptPin, countView, resolveShareLink } from "@/lib/share/links";
import { SEEN_COOKIE, UNLOCK_COOKIE, sharePath, unlockOk, unlockValue } from "@/lib/share/rules";

const bkkTime = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** PIN form (useActionState). @returns {{ ok?: true, error?: string, gone?: true }} */
export async function submitPinAction(token, _prev, formData) {
  const pin = String(formData.get("pin") ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(pin)) return { error: "กรอก PIN 6 หลัก" };
  const out = await attemptPin(String(token ?? ""), pin);
  if (out.result === "invalid") return { gone: true };
  if (out.result === "locked") return { error: `ใส่ PIN ผิดหลายครั้ง ลิงก์ถูกล็อกชั่วคราว ลองใหม่หลัง ${bkkTime.format(out.until)} น.` };
  if (out.result === "wrong") return { error: `PIN ไม่ถูกต้อง${out.left ? ` (เหลืออีก ${out.left} ครั้ง)` : ""}` };
  (await cookies()).set(UNLOCK_COOKIE, unlockValue(out.link), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: sharePath(token),
    expires: new Date(out.link.expiresAt),
  });
  return { ok: true };
}

/** Count one view per browser session (a session cookie scoped to this link). */
export async function recordViewAction(token) {
  const t = String(token ?? "");
  const link = await resolveShareLink(t);
  if (!link) return;
  const jar = await cookies();
  if (link.pinHash && !unlockOk(link, jar.get(UNLOCK_COOKIE)?.value)) return;
  if (jar.get(SEEN_COOKIE)?.value === "1") return;
  jar.set(SEEN_COOKIE, "1", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: sharePath(t) }); // no expiry = session
  await countView(link._id);
}
