// Daily Work Plan LINE card (round LINE-05). vercel.json `crons` "30 1 * * 1-5" (UTC) =
// 08:30 Asia/Bangkok, Monday–Friday (the same calendar day in both zones). One card per
// Bangkok date, and nothing on Sat / Sun even when called (lib/line/scheduled.js). A day
// with no plans sends and records nothing: { ok: true, skipped: "no-plans" } (LINE-05B).
// Requires `Authorization: Bearer ${CRON_SECRET}`; proxy.js skips /api/cron.
// By hand (lib/cronParams.js):
//   ?dryRun=1[&now=<ISO>]   JSON of what would be sent; writes and sends nothing
//   ?testSend=1             today's card to the LINE group; no run record

import { cronAuthorized, cronUnauthorized } from "@/lib/cronAuth";
import { parseCronParams } from "@/lib/cronParams";
import { planDailyWorkPlan, runDailyWorkPlan, testDailyWorkPlan } from "@/lib/line/scheduled";

export const maxDuration = 60;

const BAD = ["failed", "invalid"];

export async function GET(request) {
  if (!cronAuthorized(request)) return cronUnauthorized();
  const { error, now, dryRun, testSend } = parseCronParams(request.url);
  if (error) return Response.json({ ok: false, error }, { status: 400 });
  if (testSend && testSend !== "1") return Response.json({ ok: false, error: "testSend must be 1" }, { status: 400 });
  try {
    if (dryRun) return Response.json({ ok: true, dryRun: true, ...(await planDailyWorkPlan(now)) });
    if (testSend) {
      const res = await testDailyWorkPlan(now);
      const ok = res.status === "sent" || !!res.skipped;
      return Response.json({ ok, testSend: true, ...res }, { status: ok ? 200 : 422 });
    }
    const res = await runDailyWorkPlan(now);
    const bad = BAD.includes(res.status);
    return Response.json({ ok: !bad, ...res }, { status: bad ? 502 : 200 });
  } catch (err) {
    console.error(`[line] daily work plan job failed: ${err?.name ?? "Error"}`);
    return Response.json({ ok: false }, { status: 500 });
  }
}
