// Daily notifications job (round 83, vercel.json `crons` "0 2 * * *" = 09:00 Asia/
// Bangkok — lib/notifications/rules.js DAILY_JOB_HOUR_BKK; change both together):
// นัดถ่ายพรุ่งนี้ · เลยกำหนด · expiry · 90-day cleanup (lib/notifications/store.js).
// Idempotent: a second run the same day creates nothing new. Requires
// `Authorization: Bearer ${CRON_SECRET}` (lib/cronAuth.js); proxy.js skips /api/cron.

import { cronAuthorized, cronUnauthorized } from "@/lib/cronAuth";
import { runDailyJob } from "@/lib/notifications/store";

export const maxDuration = 60;

export async function GET(request) {
  if (!cronAuthorized(request)) return cronUnauthorized();
  try {
    return Response.json({ ok: true, ...(await runDailyJob(new Date())) });
  } catch (err) {
    console.error(`[notifications] daily job failed: ${err?.message ?? "error"}`);
    return Response.json({ ok: false }, { status: 500 });
  }
}
