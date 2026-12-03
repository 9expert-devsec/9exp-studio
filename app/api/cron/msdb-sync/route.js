// Daily MSDB mirror sync (vercel.json `crons`, 20:00 UTC = 03:00 Bangkok).
// Requires `Authorization: Bearer ${CRON_SECRET}` (lib/cronAuth.js; Vercel Cron
// sends it when CRON_SECRET is set). Missing/wrong header, or CRON_SECRET unset → 401.
// proxy.js skips /api/cron (no session here); this check is the only gate.

import { cronAuthorized, cronUnauthorized } from "@/lib/cronAuth";
import { syncMsdbRefs } from "@/lib/msdbSync";

export const maxDuration = 60;

export async function GET(request) {
  if (!cronAuthorized(request)) return cronUnauthorized();
  const result = await syncMsdbRefs({ reason: "cron" });
  if (result.skipped) return Response.json({ ok: true, skipped: true });
  return Response.json({ ok: result.ok, counts: result.counts, error: result.error }, { status: result.ok ? 200 : 502 });
}
