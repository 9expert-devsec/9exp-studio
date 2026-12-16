// Daily notifications job (round 83; 08:30 since LINE-05). vercel.json `crons`
// "30 1 * * *" (UTC) = 08:30 Asia/Bangkok, every day:
// เลยกำหนด · expiry · 90-day cleanup (lib/notifications/store.js). The shoot notice is
// hourly: app/api/cron/shoot-notice.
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
