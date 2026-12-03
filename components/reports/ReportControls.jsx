"use client";

// Reports filter bar (rounds 66–67): one card, one row — period presets, the
// selected range, the compare switch, and the content-type toggle. The URL is the
// only state: everything is read from useSearchParams (through lib/reports/range.js,
// the same parser the server uses) and changes are router.push()es of a new query —
// no useState copy (the compare switch too: ?compare=off). The custom range inputs
// are uncontrolled (defaultValue from the URL, keyed so they reset when it changes)
// and read on "ใช้ช่วงนี้".

import { useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CalendarDays, Loader2 } from "lucide-react";
import { buttonClass } from "@/components/ui/Button";
import { PERIODS, REPORT_TYPES, parseReportParams, reportQuery } from "@/lib/reports/range";

const track = "inline-flex flex-wrap gap-0.5 rounded-[14px] bg-card-inset p-1";
const seg = (active, tone) =>
  `inline-flex min-h-9 items-center rounded-[10px] px-3.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 ${
    active
      ? tone === "navy"
        ? "bg-[#071d2b] text-white shadow-sm dark:bg-white dark:text-[#071d2b]"
        : "bg-[#ff5100] text-white shadow-sm"
      : "text-fg-muted hover:text-fg"
  }`;
const dateInput =
  "min-h-9 rounded-[10px] border border-line bg-card px-2.5 text-sm text-fg outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500";

export default function ReportControls({ latestKey, firstKey, rangeText, compareText }) {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const p = parseReportParams(Object.fromEntries(sp), { latestKey, firstKey });

  const go = (patch) => startTransition(() => router.push(`${pathname}${reportQuery(p, patch)}`, { scroll: false }));

  const applyCustom = (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const from = String(fd.get("from") || "");
    const to = String(fd.get("to") || "");
    if (from && to) go({ period: "custom", from, to });
  };

  return (
    <section aria-label="ตัวกรองรายงาน" className="flex flex-col gap-3 rounded-[18px] border border-line bg-card p-2.5">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <div role="group" aria-label="ช่วงเวลา" className={track}>
          {PERIODS.map((x) => (
            <button
              key={x.key}
              type="button"
              aria-pressed={p.period === x.key}
              onClick={() => go(x.key === "custom" ? { period: "custom", from: p.start, to: p.end } : { period: x.key })}
              className={seg(p.period === x.key, "orange")}
            >
              {x.label}
            </button>
          ))}
        </div>

        <p className="flex items-center gap-2 text-sm font-bold text-fg" aria-live="polite">
          <CalendarDays className="size-4 text-fg-muted" aria-hidden="true" />
          {rangeText}
          {pending && <Loader2 className="size-4 animate-spin text-fg-muted" aria-label="กำลังโหลด" />}
        </p>

        <button
          type="button"
          role="switch"
          aria-checked={p.compare}
          onClick={() => go({ compare: !p.compare })}
          className="group inline-flex items-center gap-2 rounded-full text-sm text-fg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
        >
          <span
            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${p.compare ? "bg-[#ff5100]" : "bg-track"}`}
            aria-hidden="true"
          >
            <span className={`size-4 rounded-full bg-white shadow transition-transform ${p.compare ? "translate-x-4.5" : "translate-x-0.5"}`} />
          </span>
          <span className={p.compare ? "text-fg-muted" : "text-fg-muted/70"}>เทียบกับ {compareText}</span>
        </button>

        <div role="group" aria-label="ประเภทคลิป" className={`${track} xl:ml-auto`}>
          {REPORT_TYPES.map((x) => (
            <button key={x.key} type="button" aria-pressed={p.type === x.key} onClick={() => go({ type: x.key })} className={seg(p.type === x.key, "navy")}>
              {x.label}
            </button>
          ))}
        </div>
      </div>

      {p.period === "custom" && (
        <form key={`${p.start}|${p.end}`} onSubmit={applyCustom} className="flex flex-wrap items-center gap-2 px-1.5 pb-1 text-sm">
          <label className="flex items-center gap-2 text-fg-muted">
            ตั้งแต่
            <input type="date" name="from" defaultValue={p.start} min={firstKey ?? undefined} max={latestKey} className={dateInput} required />
          </label>
          <label className="flex items-center gap-2 text-fg-muted">
            ถึง
            <input type="date" name="to" defaultValue={p.end} min={firstKey ?? undefined} max={latestKey} className={dateInput} required />
          </label>
          <button type="submit" className={buttonClass("secondary")}>
            ใช้ช่วงนี้
          </button>
        </form>
      )}
    </section>
  );
}
