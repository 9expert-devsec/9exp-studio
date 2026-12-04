import { Suspense } from "react";
import { redirect } from "next/navigation";
import { CategoriesSlide, ChartSlide, OverviewSlide, PALETTES, SLIDE_BG, SlideHeader, Top10Slide } from "@/components/reports/slides/Slides";
import { loadDeck } from "@/lib/reports/deckData";
import { SECTIONS, pageCount, parseSections, reportHref } from "@/lib/reports/exportRules";
import PrintTrigger from "./PrintTrigger";

export const metadata = {
  title: "รายงาน YouTube",
  robots: { index: false, follow: false },
};

// PDF export (round 72) — dependency-free: this print route lays the report out
// with print CSS and calls window.print() once fonts, thumbnails and charts are
// ready; the user saves as PDF. /reports/print?{report params}&format=a4|slides
// &sections=overview,chart,top10,categories&light=1|0. Own route group (no app
// shell). Manager / superadmin only (lib/reports/deckData.js → notFound()).
//   a4      A4 portrait, the 16:9 sections scaled to the page width, two per page
//           (never split across pages); light (default) or dark.
//   slides  one section per 1920×1080 page (16:9); dark unless light=1.
export default function PrintPage({ searchParams }) {
  return (
    <Suspense fallback={<p className="p-8 text-sm text-slate-500">กำลังเตรียมเอกสาร…</p>}>
      <Print searchParams={searchParams} />
    </Suspense>
  );
}

const one = (v) => (Array.isArray(v) ? v[0] : v);

async function Print({ searchParams }) {
  const sp = await searchParams;
  const d = await loadDeck(sp);
  if (d.notReady) redirect("/reports?platform=youtube");
  const format = one(sp?.format) === "slides" ? "slides" : "a4";
  const light = one(sp?.light) !== "0";
  const sections = parseSections(sp?.sections);
  const pal = light ? PALETTES.light : PALETTES.dark;
  const { p } = d;
  const range = p.compare ? `${d.rangeText} · เทียบกับ ${d.compareText}` : d.rangeText;
  const title = `รายงาน YouTube ${d.rangeText}`;
  const label = Object.fromEntries(SECTIONS.map((s) => [s.key, s.label]));

  const body = (key) =>
    ({
      overview: <OverviewSlide p={p} kpis={d.kpis} chart={d.chart} top={d.top} highlights={d.highlights} pal={pal} withChart={false} />,
      chart: <ChartSlide p={p} chart={d.chart} pal={pal} />,
      top10: <Top10Slide p={p} top={d.top} pal={pal} />,
      categories: <CategoriesSlide p={p} cats={d.cats} pal={pal} />,
    })[key];

  // Every section is a 1920×1080 canvas. Slides: one per page. A4: scaled to the
  // printable width (190 mm ≈ 718 px → zoom 0.374), two per page, never split.
  const pageCss =
    format === "slides"
      ? "@page { size: 1920px 1080px; margin: 0; } .print-page { width: 1920px; height: 1080px; break-after: page; page-break-after: always; } .print-page:last-child { break-after: auto; page-break-after: auto; }"
      : "@page { size: A4 portrait; margin: 10mm; } .print-page { width: 1920px; height: 1080px; zoom: 0.374; break-inside: avoid; page-break-inside: avoid; margin-bottom: 40px; } .print-page:nth-child(2n) { break-after: page; page-break-after: always; } .print-page:last-child { break-after: auto; page-break-after: auto; }";

  return (
    <div className="min-h-dvh bg-slate-200 print:bg-transparent">
      <style>{`
        ${pageCss}
        @media print { html, body { background: ${light ? "#fff" : "#061826"} !important; } }
        .print-page { overflow: hidden; position: relative; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      `}</style>
      <PrintTrigger title={title} backHref={reportHref(p)} pages={pageCount(format, sections)} />
      <div className="flex flex-col items-center gap-6 py-6 print:block print:p-0">
        {sections.map((key) => (
          <section
            key={key}
            aria-label={label[key]}
            className="print-page shadow-xl print:shadow-none"
            style={{ background: light ? "#ffffff" : SLIDE_BG, color: pal.fg, padding: "56px 96px 48px" }}
          >
            <SlideHeader title={`รายงานช่อง YouTube · ${d.ctx.channel?.handle || ""} — ${label[key]}`} range={range} pal={pal} />
            <div style={{ height: 1080 - 56 - 48 - 100 }}>{body(key)}</div>
          </section>
        ))}
      </div>
    </div>
  );
}
