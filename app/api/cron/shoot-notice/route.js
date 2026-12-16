// Shoot notice (round LINE-05). vercel.json `crons` "0 * * * *" (UTC) = every hour on the
// hour in Bangkok too, every day including Sat / Sun: LINE card + in-app "นัดถ่าย…" for each
// Production session starting within 24 h, once per start time (lib/line/scheduled.js).
// Requires `Authorization: Bearer ${CRON_SECRET}`; proxy.js skips /api/cron.
// By hand (lib/cronParams.js):
//   ?dryRun=1[&now=<ISO>]     JSON of what would be sent; writes and sends nothing
//   ?testSend=<session id>    that session's card to the LINE group; no marker, no in-app

import { cronAuthorized, cronUnauthorized } from "@/lib/cronAuth";
import { parseCronParams } from "@/lib/cronParams";
import { planShootNotices, runShootNotices, testShootNotice } from "@/lib/line/scheduled";

export const maxDuration = 60;

export async function GET(request) {
  if (!cronAuthorized(request)) return cronUnauthorized();
  const { error, now, dryRun, testSend } = parseCronParams(request.url);
  if (error) return Response.json({ ok: false, error }, { status: 400 });
  try {
    if (dryRun) return Response.json({ ok: true, dryRun: true, ...(await planShootNotices(now)) });
    if (testSend) {
      const res = await testShootNotice(testSend, now);
      return Response.json({ ok: res.status === "sent", testSend: true, ...res }, { status: res.status === "sent" ? 200 : 422 });
    }
    const res = await runShootNotices(now);
    return Response.json({ ok: !res.failed, ...res }, { status: res.failed ? 502 : 200 });
  } catch (err) {
    console.error(`[line] shoot notice job failed: ${err?.name ?? "Error"}`);
    return Response.json({ ok: false }, { status: 500 });
  }
}
