import { Suspense } from "react";
import { redirect } from "next/navigation";
import PresentDeck, { TopModePills } from "@/components/reports/slides/PresentDeck";
import { CategoriesSlide, OverviewSlide, PALETTES, Top10Slide } from "@/components/reports/slides/Slides";
import { loadDeck } from "@/lib/reports/deckData";
import { PRESENT_SLIDES, reportHref } from "@/lib/reports/exportRules";

export const metadata = {
  title: "โหมดนำเสนอ · รายงาน · 9Expert Studio",
};

// Present mode (rounds 72 / 74): /reports/present?{the report's params}. Own route
// group (no app shell). Manager / superadmin only (lib/reports/deckData.js →
// notFound() otherwise). The data for every slide — both Top 10 modes included — is
// loaded ONCE here; switching slides / modes is client-side only (PresentDeck).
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
  if (d.notReady) redirect("/reports?platform=youtube");
  const pal = PALETTES.dark;
  const { p } = d;
  const pills = <TopModePills />;
  const nodes = [
    <OverviewSlide key="overview" p={p} kpis={d.kpis} chart={d.chart} top={d.tops.gained} highlights={d.highlights} pal={pal} withChart />,
    {
      gained: <Top10Slide key="g" p={p} mode="gained" top={d.tops.gained} pal={pal} modePills={pills} />,
      published: <Top10Slide key="p" p={p} mode="published" top={d.tops.published} pal={pal} modePills={pills} />,
    },
    <CategoriesSlide key="categories" p={p} cats={d.cats} pal={pal} />,
  ];
  return (
    <PresentDeck
      slides={PRESENT_SLIDES}
      nodes={nodes}
      initial={Number(one(sp?.s)) || 0}
      initialTop={p.top}
      // Exit: the report with the same filters (period / compare / type; the mode the deck was opened with).
      exitHref={reportHref(p)}
      title={`รายงานช่อง YouTube · ${d.ctx.channel?.handle || d.ctx.channel?.title || ""}`}
      subtitle={p.compare ? `${d.rangeText} · เทียบกับ ${d.compareText}` : d.rangeText}
    />
  );
}
