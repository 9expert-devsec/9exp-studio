// THE report shell (round 78; reused by every Studio report in rounds 79–80,
// Figma 537:427 / 537:817). Server-renderable (no hooks):
//   breadcrumb "Reports / <name>" · title · the question-style subtitle ·
//   โหมดนำเสนอ + Export (./ShellActions) · the period bar (./PeriodBar) + the
//   report's filter dropdowns · its content · footer "ข้อมูลถึง … · นับจาก Task ใน Studio".
// #report-content is what PNG export captures and what present mode shows full
// screen (the same id as the YouTube report, round 72).
// Building blocks below: KpiCard / KpiRow, Panel (chart / table card), BarList.

import Link from "next/link";
import { cardClass } from "@/components/ui/Card";
import PeriodBar from "./PeriodBar";
import ShellActions from "./ShellActions";

export default function ReportShell({ name, question, period, filters, exportData, footerAt, children }) {
  return (
    <div
      id="report-content"
      className="flex flex-col gap-5 [&:fullscreen]:overflow-y-auto [&:fullscreen]:bg-page [&:fullscreen]:p-8"
    >
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <nav aria-label="Breadcrumb" className="text-[13px] text-fg-muted">
            <ol className="flex items-center gap-1.5">
              <li>
                <Link href="/reports" className="hover:text-fg hover:underline focus-visible:outline-2 focus-visible:outline-brand-500">
                  Reports
                </Link>
              </li>
              <li aria-hidden="true">/</li>
              <li aria-current="page" className="font-medium text-fg">
                {name}
              </li>
            </ol>
          </nav>
          <h1 className="mt-1 text-[27px] font-bold leading-tight text-fg sm:text-[28px]">{name}</h1>
          <p className="mt-1 text-sm text-fg-muted">{question}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2" data-export-skip="1">
          <ShellActions name={name} exportData={exportData} />
        </div>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <PeriodBar key={`${period.period}|${period.start}|${period.end}`} period={period.period} start={period.start} end={period.end} label={`${period.label} · ${period.compareLabel}`} />
        {filters && <div className="flex flex-wrap items-center gap-2">{filters}</div>}
      </div>

      {children}

      <p className="px-1 text-xs text-fg-muted">ข้อมูลถึง {footerAt} · นับจาก Task ใน Studio (ไม่รวมงานที่ยกเลิก/หยุด)</p>
    </div>
  );
}

const TONE_TEXT = { good: "text-success", bad: "text-danger", flat: "text-fg-muted" };

/** One KPI: label, big value (+ unit), the comparison line. */
export function KpiCard({ label, value, unit, compare }) {
  return (
    <section className={cardClass({ className: "flex flex-col gap-2 p-5" })}>
      <h2 className="text-sm text-fg-muted">{label}</h2>
      <p className="flex items-baseline gap-1.5">
        <span className="text-[28px] font-bold leading-none text-fg tabular-nums">{value}</span>
        {unit && <span className="text-sm text-fg-muted">{unit}</span>}
      </p>
      {compare && <p className={`text-xs font-semibold ${TONE_TEXT[compare.tone] ?? TONE_TEXT.flat}`}>{compare.text}</p>}
    </section>
  );
}

export function KpiRow({ children }) {
  return <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{children}</div>;
}

/** A chart / table card: title, sub-line, optional right-side slot. */
export function Panel({ title, sub, aside, className = "", children }) {
  return (
    <section className={cardClass({ className: `flex min-w-0 flex-col gap-4 p-5 ${className}` })}>
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-semibold text-fg">{title}</h2>
          {sub && <p className="mt-0.5 text-xs text-fg-muted">{sub}</p>}
        </div>
        {aside}
      </header>
      {children}
    </section>
  );
}

/**
 * Horizontal bars: [{ key, label, value, color }] — colour is a CSS colour
 * (theme variables welcome). Widths are relative to `max` (default: the largest).
 */
export function BarList({ rows, max, empty = "ไม่มีข้อมูลในช่วงนี้", labelWidth = "w-28" }) {
  if (!rows.length || rows.every((r) => !r.value)) return <p className="py-6 text-center text-sm text-fg-muted">{empty}</p>;
  const top = max ?? Math.max(...rows.map((r) => r.value), 1);
  return (
    <ul className="flex flex-col gap-3">
      {rows.map((r) => (
        <li key={r.key} className="flex items-center gap-3 text-sm">
          <span className={`${labelWidth} shrink-0 truncate text-fg`}>{r.label}</span>
          <span className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-track" aria-hidden="true">
            <span className="block h-full rounded-full" style={{ width: `${top ? Math.max(r.value ? 2 : 0, (r.value / top) * 100) : 0}%`, backgroundColor: r.color }} />
          </span>
          <span className="w-8 shrink-0 text-right font-semibold text-fg tabular-nums">{r.value.toLocaleString("en-US")}</span>
        </li>
      ))}
    </ul>
  );
}
