"use client";

// Reports period + content-type controls (round 66). The URL is the only state:
// everything is read from useSearchParams (through lib/reports/range.js, the same
// parser the server uses) and changes are router.push()es of a new query — no
// useState copy. The custom range inputs are uncontrolled (defaultValue from the
// URL, keyed so they reset when it changes) and read on "ใช้ช่วงนี้".

import { useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { buttonClass } from "@/components/ui/Button";
import { PERIODS, REPORT_TYPES, parseReportParams, reportQuery } from "@/lib/reports/range";

const track = "inline-flex flex-wrap gap-1 rounded-[18px] border border-control-line bg-control p-1";
const item = (active) =>
  `inline-flex min-h-9 items-center rounded-full px-3.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 ${
    active ? "bg-brand-500 text-navy" : "text-fg-muted hover:text-fg"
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
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div role="group" aria-label="ช่วงเวลา" className={track}>
          {PERIODS.map((x) => (
            <button
              key={x.key}
              type="button"
              aria-pressed={p.period === x.key}
              onClick={() => go(x.key === "custom" ? { period: "custom", from: p.start, to: p.end } : { period: x.key })}
              className={item(p.period === x.key)}
            >
              {x.label}
            </button>
          ))}
        </div>
        <div role="group" aria-label="ประเภทคลิป" className={`${track} sm:ml-auto`}>
          {REPORT_TYPES.map((x) => (
            <button key={x.key} type="button" aria-pressed={p.type === x.key} onClick={() => go({ type: x.key })} className={item(p.type === x.key)}>
              {x.label}
            </button>
          ))}
        </div>
      </div>

      {p.period === "custom" && (
        <form key={`${p.start}|${p.end}`} onSubmit={applyCustom} className="flex flex-wrap items-center gap-2 text-sm">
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

      <p className="flex flex-wrap items-center gap-x-2 text-sm text-fg-muted" aria-live="polite">
        <span className="font-medium text-fg">{rangeText}</span>
        <span>· เทียบกับ {compareText}</span>
        {pending && <Loader2 className="size-4 animate-spin" aria-label="กำลังโหลด" />}
      </p>
    </div>
  );
}
