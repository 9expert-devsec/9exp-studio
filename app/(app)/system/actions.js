"use server";

// Every export of a "use server" module is a public POST endpoint.
// ระบบ & API (round 71) — superadmin only: requireSuperadmin() first (notFound()
// for everyone else, Manager included).

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import dbConnect from "@/lib/db";
import { validateHours } from "@/lib/integrations/quota";
import { requireSuperadmin } from "@/lib/system/access";
import SyncSchedule from "@/models/SyncSchedule";

/** Save the automatic sync times: { enabled, hours: Bangkok hours, ≤ 4, unique }. */
export async function saveSyncScheduleAction(input) {
  try {
    const me = await requireSuperadmin();
    const v = validateHours(input?.hours);
    if (v.error) return { ok: false, error: v.error };
    const enabled = input?.enabled !== false;
    if (enabled && !v.hours.length) return { ok: false, error: "เพิ่มเวลา Sync อย่างน้อย 1 รอบ หรือปิดการใช้งาน" };
    await dbConnect();
    await SyncSchedule.updateOne({ provider: "youtube" }, { $set: { enabled, hours: v.hours, updatedBy: me._id } }, { upsert: true });
    refresh();
    return { ok: true };
  } catch (err) {
    unstable_rethrow(err);
    console.error(`[system] save schedule: ${err?.name ?? "Error"}`);
    return { ok: false, error: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" };
  }
}
