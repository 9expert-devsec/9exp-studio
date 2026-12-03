// Daily YouTube sync (round 65; lib/integrations/youtubeSync.js).
// vercel.json `crons` calls GET at 20:10 UTC = 03:10 Bangkok (10 min after the
// MSDB sync); an external scheduler may POST instead. Both require
// `Authorization: Bearer ${CRON_SECRET}` (lib/cronAuth.js) → 401 otherwise.
// Not connected → 200 { ok: false, notConnected: true } (nothing to do, not a failure
// to alert on); a sync already running → { skipped: true }; a failed sync → 502.

import { cronAuthorized, cronUnauthorized } from "@/lib/cronAuth";
import { syncYoutube } from "@/lib/integrations/youtubeSync";

export const maxDuration = 300;

async function run(request) {
  if (!cronAuthorized(request)) return cronUnauthorized();
  const result = await syncYoutube({ reason: "cron" });
  if (result.skipped) return Response.json({ ok: true, skipped: true });
  if (result.notConnected) return Response.json({ ok: false, notConnected: true });
  return Response.json({ ok: result.ok, counts: result.counts, error: result.error }, { status: result.ok ? 200 : 502 });
}

export const GET = run;
export const POST = run;
