// YouTube sync cron (rounds 65 / 71; lib/integrations/youtubeSync.js).
// Round 71: vercel.json `crons` calls GET EVERY HOUR at :10 (UTC "10 * * * *");
// whether this hour is a sync slot is decided from the DB (models/SyncSchedule.js,
// lib/integrations/quota.js decideSlot) — so the ระบบ & API page changes the times
// without a redeploy:
//   disabled / not a slot hour / this slot already has a success or running run
//     → 200 { ok: true, ran: false, reason } and NOTHING is recorded
//   a slot → syncYoutube({ trigger: "cron", slot }) — one SyncRun (another run
//     holding the lock → a "skipped" SyncRun)
// An external scheduler may POST instead. Both require
// `Authorization: Bearer ${CRON_SECRET}` (lib/cronAuth.js) → 401 otherwise.
// Not connected → 200 { ok: false, notConnected: true }; a failed sync → 502.

import { cronAuthorized, cronUnauthorized } from "@/lib/cronAuth";
import { decideSlot, slotKey } from "@/lib/integrations/quota";
import { getSchedule, slotTaken } from "@/lib/integrations/scheduleStore";
import { syncYoutube } from "@/lib/integrations/youtubeSync";

export const maxDuration = 300;
const PROVIDER = "youtube";

async function run(request) {
  if (!cronAuthorized(request)) return cronUnauthorized();
  const now = new Date();
  const schedule = await getSchedule(PROVIDER);
  const decision = decideSlot(schedule, now, { alreadyRan: await slotTaken(PROVIDER, slotKey(now)) });
  if (!decision.run) return Response.json({ ok: true, ran: false, reason: decision.reason });

  const result = await syncYoutube({ reason: "cron", trigger: "cron", slot: decision.slot });
  if (result.skipped) return Response.json({ ok: true, skipped: true });
  if (result.notConnected) return Response.json({ ok: false, notConnected: true });
  return Response.json({ ok: result.ok, counts: result.counts, error: result.error }, { status: result.ok ? 200 : 502 });
}

export const GET = run;
export const POST = run;
