import { Suspense } from "react";
import { redirect } from "next/navigation";
import PresentDeck from "@/components/reports/slides/PresentDeck";
import { CategoriesSlide, OverviewSlide, PALETTES, Top10Slide } from "@/components/reports/slides/Slides";
import { loadDeck } from "@/lib/reports/deckData";
import { PRESENT_SLIDES, presentHref, reportHref } from "@/lib/reports/exportRules";

export const metadata = {
  title: "โหมดนำเสนอ · รายงาน · 9Expert Studio",
};

// Present mode (round 72): /reports/present?{the report's params}. Lives in its own
// route group so the app shell (sidebar, header) is not rendered. Manager /
// superadmin only (lib/reports/deckData.js → notFound() otherwise). Slides: ภาพรวม
// (KPIs + highlights + daily chart) · Top 10 · หมวดหมู่ — the sections that exist.
export default function PresentPage({ searchParams }) {
  return (
    <Suspense fallback={<div className="fixed inset-0 bg-[#061826]" aria-hidden="true" />}>
      <Present searchParams={searchParams} />
    </Suspense>
  );
}

const one = (v) => (Array.isArray(v) ? v[0] : v);

async function Present({ searchParams }) {
  const sp = await searchParams;
  const d = await loadDeck(sp);
  if (d.notReady) redirect("/reports");
  const pal = PALETTES.dark;
  const { p } = d;
  const nodes = [
    <OverviewSlide key="overview" p={p} kpis={d.kpis} chart={d.chart} top={d.top} highlights={d.highlights} pal={pal} withChart />,
    <Top10Slide key="top10" p={p} top={d.top} pal={pal} modeHref={(mode) => presentHref({ ...p, top: mode }, 1)} />,
    <CategoriesSlide key="categories" p={p} cats={d.cats} pal={pal} />,
  ];
  return (
    <PresentDeck
      slides={PRESENT_SLIDES}
      nodes={nodes}
      initial={Number(one(sp?.s)) || 0}
      exitHref={reportHref(p)}
      title={`รายงานช่อง YouTube · ${d.ctx.channel?.handle || d.ctx.channel?.title || ""}`}
      subtitle={p.compare ? `${d.rangeText} · เทียบกับ ${d.compareText}` : d.rangeText}
    />
  );
}
