// Reports CSV export (round 72). GET /api/reports/export?{the report's own params}.
// Manager / superadmin only (lib/reports/access.js; a Playlist-only role or anyone
// else → 404, checked here BEFORE any loader). Same filters as the page (period,
// compare, type). ONE UTF-8 file WITH a BOM (Excel shows Thai correctly) and a
// `section` column: "daily" rows (date, views, views_long / shorts / live,
// watch_hours, subs_gained / subs_lost) then "video" rows (rank, video_id, title,
// type, published, views_in_range, lifetime_views, primary_playlist, youtube_url).

import { getReportAccess } from "@/lib/reports/access";
import { exportFileBase, toCsv } from "@/lib/reports/exportRules";
import { parseReportParams } from "@/lib/reports/range";
import { loadExportRows, loadReportContext } from "@/lib/reports/youtubeReport";

export const maxDuration = 60;

const notFound = () => new Response("Not found", { status: 404 });

export async function GET(request) {
  const access = await getReportAccess();
  if (access?.level !== "full") return notFound();
  const ctx = await loadReportContext();
  if (ctx.state !== "ready") return Response.json({ ok: false, error: "ยังไม่มีข้อมูลรายงาน" }, { status: 409 });

  const sp = Object.fromEntries(new URL(request.url).searchParams);
  const p = parseReportParams(sp, { latestKey: ctx.latestKey, firstKey: ctx.firstKey });
  const { daily, videos, videoError } = await loadExportRows(p);
  const csv = toCsv([...daily, ...videos]);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${exportFileBase(p)}.csv"`,
      "Cache-Control": "private, no-store",
      ...(videoError ? { "X-Export-Warning": "videos-unavailable" } : {}),
    },
  });
}
