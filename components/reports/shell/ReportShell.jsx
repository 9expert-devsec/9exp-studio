// THE report shell (round 78; reused by every Studio report in rounds 79–80,
// Figma 537:427 / 537:817). Server-renderable (no hooks):
//   breadcrumb "Reports / <name>" · title · the question-style subtitle ·
//   โหมดนำเสนอ + Export (./ShellActions) · the period bar (./PeriodBar) + the
//   report's filter dropdowns · its content · footer "ข้อมูลถึง … · นับจาก Task ใน Studio".
// #report-content is what PNG export captures and what present mode shows full
// screen (the same id as the YouTube report, round 72).
// Building blocks below: KpiCard / KpiRow, Panel (chart / table card), BarList.

import Link from "next/link";
import { Info } from "lucide-react";
import Avatar from "@/components/ui/Avatar";
import { cardClass } from "@/components/ui/Card";
import { STOPPED_STAGE, TASK_STAGES } from "@/lib/tasks/types";
import PeriodBar from "./PeriodBar";
import ShellActions from "./ShellActions";

export default function ReportShell({ name, question, period = null, statusLine = "", filters, exportData, footerAt, source = "นับจาก Task ใน Studio (ไม่รวมงานที่ยกเลิก/หยุด)", children }) {
  return (
    <div
      id="report-content"
      className="flex flex-col gap-5 [&:fullscreen]:overflow-y-auto [&:fullscreen]:bg-page [&:fullscreen]:p-8"
    >
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <ReportBreadcrumb name={name} />
          <h1 className="mt-1 text-h1 text-fg">{name}</h1>
          <p className="mt-1 text-sm text-fg-muted">{question}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2" data-export-skip="1">
          <ShellActions name={name} exportData={exportData} />
        </div>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3">
        {period ? (
          <PeriodBar key={`${period.period}|${period.start}|${period.end}`} period={period.period} start={period.start} end={period.end} label={`${period.label} · ${period.compareLabel}`} />
        ) : (
          // Round 80: "as of today" reports (Team Workload, Content Inventory) have no period.
          <p className="text-sm text-fg">{statusLine}</p>
        )}
        {filters && <div className="flex flex-wrap items-center gap-2">{filters}</div>}
      </div>

      {children}

      <p className="px-1 text-xs text-fg-muted">ข้อมูลถึง {footerAt} · {source}</p>
    </div>
  );
}

/**
 * "Reports / <name>" — THE report breadcrumb (round 78 shell; round 81: also the
 * YouTube report). "Reports" goes to the hub. Never on the public share page.
 */
export function ReportBreadcrumb({ name, className = "" }) {
  return (
    <nav aria-label="Breadcrumb" className={`text-[13px] text-fg-muted ${className}`}>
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
  );
}

const TONE_TEXT = { good: "text-success", bad: "text-danger", flat: "text-fg-muted" };

/**
 * One KPI: label, big value (+ unit), the comparison line. `parts` (optional, instead
 * of value / unit): several big number + small unit pairs, e.g. [{ value: 12, unit:
 * "ชม." }, { value: 30, unit: "น." }]; pairs wrap on a phone.
 */
export function KpiCard({ label, value, unit, parts = null, compare, hint }) {
  return (
    <section className={cardClass({ className: "flex flex-col gap-2 p-5" })}>
      <h2 className="flex items-center gap-1.5 text-sm text-fg-muted">
        {label}
        {hint && (
          <span title={hint} className="inline-flex cursor-help" tabIndex={0} aria-label={hint}>
            <Info className="size-3.5" aria-hidden="true" />
          </span>
        )}
      </h2>
      {parts?.length ? (
        <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          {parts.map((x) => (
            <span key={x.unit} className="flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="text-stat leading-none text-fg tabular-nums">{x.value}</span>
              <span className="text-sm text-fg-muted">{x.unit}</span>
            </span>
          ))}
        </p>
      ) : (
        <p className="flex items-baseline gap-1.5">
          <span className="text-stat leading-none text-fg tabular-nums">{value}</span>
          {unit && <span className="text-sm text-fg-muted">{unit}</span>}
        </p>
      )}
      {compare && <p className={`text-xs font-semibold ${TONE_TEXT[compare.tone] ?? TONE_TEXT.flat}`}>{compare.text}</p>}
    </section>
  );
}

export function KpiRow({ children }) {
  // Round 90: two columns on a phone too.
  return <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">{children}</div>;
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

/** Avatar + name + role (owner / assignee / reviewer cells). */
export function PersonCell({ person }) {
  if (!person) return <span className="text-fg-muted">—</span>;
  return (
    <span className="flex min-w-0 items-center gap-2">
      <Avatar name={person.name} url={person.avatarUrl} size={28} />
      <span className="min-w-0">
        <span className="block truncate text-fg">{person.name}</span>
        {person.role && <span className="block truncate text-xs text-fg-muted">{person.role}</span>}
      </span>
    </span>
  );
}

/** Status as dot + label in its status-group (stage) colour. */
export function StageChip({ stage, label }) {
  const s = TASK_STAGES.find((x) => x.key === stage) ?? STOPPED_STAGE;
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-track px-2.5 py-1 text-xs font-medium text-fg">
      <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${s.dot}`} />
      {label}
    </span>
  );
}

/**
 * Small vertical columns with the value on top: [{ key, label, value, color, opacity?,
 * display? }]. `display` = short text lines shown instead of the number.
 */
export function ColumnBars({ rows, unit = "", height = 140 }) {
  const top = Math.max(...rows.map((r) => r.value), 1);
  const lines = Math.max(1, ...rows.map((r) => r.display?.length ?? 1));
  return (
    <ul className="flex items-end gap-2" style={{ height: height + 40 + (lines - 1) * 16 }}>
      {rows.map((r) => (
        <li key={r.key} className="flex min-w-0 flex-1 flex-col items-center justify-end gap-1">
          {r.display ? (
            <span className="flex flex-col items-center whitespace-nowrap text-[11px] font-semibold text-fg tabular-nums">
              {r.display.map((line) => (
                <span key={line}>{line}</span>
              ))}
            </span>
          ) : (
            <span className="text-[11px] font-semibold text-fg tabular-nums">{r.value.toLocaleString("en-US")}</span>
          )}
          <span
            className="w-full max-w-10 rounded-t-[4px]"
            style={{ height: Math.max(r.value ? 3 : 0, (r.value / top) * height), backgroundColor: r.color, opacity: r.opacity ?? 1 }}
            aria-hidden="true"
          />
          <span className="text-[11px] text-fg-muted">{r.label}</span>
          {!r.display && (
            <span className="sr-only">
              {r.value} {unit}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

/**
 * Horizontal stacked rows: rows [{ key, label: node, total, parts: [{ key, value }] }],
 * series [{ key, label, color, opacity? }] (legend + segment colours).
 */
export function StackedRows({ rows, series, empty = "ไม่มีข้อมูล", labelWidth = "w-24" }) {
  if (!rows.length) return <p className="py-6 text-center text-sm text-fg-muted">{empty}</p>;
  const top = Math.max(...rows.map((r) => r.total), 1);
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-muted">
        {series.map((x) => (
          <li key={x.key} className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-[3px]" style={{ backgroundColor: x.color, opacity: x.opacity ?? 1 }} aria-hidden="true" />
            {x.label}
          </li>
        ))}
      </ul>
      <ul className="flex flex-col gap-3">
        {rows.map((r) => (
          <li key={r.key} className="flex items-center gap-3 text-sm">
            <span className={`${labelWidth} shrink-0`}>{r.label}</span>
            <span className="flex h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-track" title={series.map((x) => `${x.label} ${r.parts.find((p) => p.key === x.key)?.value ?? 0}`).join(" · ")}>
              {series.map((x) => {
                const v = r.parts.find((p) => p.key === x.key)?.value ?? 0;
                return v ? <span key={x.key} className="block h-full" style={{ width: `${(v / top) * 100}%`, backgroundColor: x.color, opacity: x.opacity ?? 1 }} /> : null;
              })}
            </span>
            <span className="w-10 shrink-0 text-right font-semibold text-fg tabular-nums">{r.total.toLocaleString("en-US")}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
