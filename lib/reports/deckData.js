// Data for present mode and the PDF print route (round 72). Server only.
// Manager / superadmin only: the YouTube › ภาพรวม loaders (lib/reports/youtubeReport.js)
// — same filters, same 6-hour Analytics cache as the page, so presenting / printing
// adds no Analytics cost beyond what the page itself spends. A Playlist-only role
// (or anyone else) gets notFound() from requireFullReport.

import "server-only";
import { unstable_rethrow } from "next/navigation";
import { requireFullReport } from "@/lib/reports/access";
import { buildHighlights } from "@/lib/reports/exportRules";
import { parseReportParams, rangeLabel } from "@/lib/reports/range";
import { loadCategories, loadChart, loadKpis, loadReportContext, loadTop10 } from "@/lib/reports/youtubeReport";

async function attempt(fn, label) {
  try {
    return await fn();
  } catch (err) {
    unstable_rethrow(err);
    console.error(`[reports deck] ${label}: ${err?.name ?? "Error"} ${String(err?.message ?? "").slice(0, 200)}`);
    return { failed: true };
  }
}

/** Everything the slides need, or { notReady } (no data / not connected). */
export async function loadDeck(searchParams) {
  await requireFullReport();
  const ctx = await loadReportContext();
  if (ctx.state !== "ready") return { notReady: true, ctx };
  const p = parseReportParams(searchParams, { latestKey: ctx.latestKey, firstKey: ctx.firstKey });
  // Round 74: BOTH Top 10 modes up front (present mode switches them client-side;
  // they share the cached per-video Analytics map, so no extra cost).
  const [kpis, chart, gained, published, cats] = await Promise.all([
    attempt(() => loadKpis(p), "kpis"),
    attempt(() => loadChart(p), "chart"),
    attempt(() => loadTop10({ ...p, top: "gained" }), "top10 gained"),
    attempt(() => loadTop10({ ...p, top: "published" }), "top10 published"),
    attempt(() => loadCategories(p), "categories"),
  ]);
  const tops = { gained, published };
  const top = tops[p.top] ?? gained;
  const top1 = gained?.rows?.[0] ?? null; // "the top clip" = most views in the range
  const highlights = kpis.failed
    ? []
    : buildHighlights({
        top: top1 && top1.views != null ? { title: top1.title, views: top1.views } : null,
        totalViews: kpis.views.cur,
        mix: kpis.mix?.missing ? null : kpis.mix?.rows ?? null,
        mixPrev: kpis.mixPrev?.missing ? null : kpis.mixPrev?.rows ?? null,
        compare: p.compare,
        subs: kpis.subs?.cur ?? null,
      });
  return {
    ctx,
    p,
    kpis,
    chart,
    top,
    tops,
    cats,
    highlights,
    rangeText: rangeLabel(p.start, p.end),
    compareText: rangeLabel(p.prevStart, p.prevEnd),
  };
}
