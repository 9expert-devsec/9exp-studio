"use client";

// Report period chips (round 78 shell): 7 วัน · 30 วัน · 3 เดือน · เดือนนี้ · ปีนี้ ·
// กำหนดเอง (two date fields + ใช้). The period lives in the URL (lib/reports/
// period.js): a change pushes a new query and keeps every filter; an open Task
// Detail (?task=) closes. The label shows the range and what it is compared with.

import { useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { DEFAULT_REPORT_PERIOD, PERIODS } from "@/lib/reports/period";

export default function PeriodBar({ period, start, end, label }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [custom, setCustom] = useState(period === "custom");
  const [from, setFrom] = useState(start);
  const [to, setTo] = useState(end);

  const go = (patch) => {
    const qs = new URLSearchParams(sp.toString());
    for (const k of ["period", "from", "to", "task"]) qs.delete(k);
    for (const [k, v] of Object.entries(patch)) if (v) qs.set(k, v);
    const s = qs.toString();
    startTransition(() => router.push(s ? `${pathname}?${s}` : pathname, { scroll: false }));
  };

  const pick = (key) => {
    if (key === "custom") {
      setCustom(true);
      return;
    }
    setCustom(false);
    go(key === DEFAULT_REPORT_PERIOD ? {} : { period: key });
  };

  const on = (key) => (custom ? key === "custom" : key === period);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div role="group" aria-label="ช่วงเวลา" className="flex flex-wrap gap-1 rounded-[14px] bg-card-inset p-1">
        {PERIODS.map((x) => (
          <button
            key={x.key}
            type="button"
            aria-pressed={on(x.key)}
            onClick={() => pick(x.key)}
            className={`min-h-9 rounded-[10px] px-3 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-brand-500 ${
              on(x.key) ? "bg-card font-semibold text-fg shadow-sm" : "text-fg-muted hover:text-fg"
            }`}
          >
            {x.label}
          </button>
        ))}
      </div>
      {custom && (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (from && to) go({ period: "custom", from, to });
          }}
        >
          <label className="sr-only" htmlFor="report-from">
            ตั้งแต่
          </label>
          <input id="report-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="min-h-9 rounded-[10px] border border-line bg-card px-2 text-sm text-fg" />
          <span className="text-fg-muted">–</span>
          <label className="sr-only" htmlFor="report-to">
            ถึง
          </label>
          <input id="report-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} className="min-h-9 rounded-[10px] border border-line bg-card px-2 text-sm text-fg" />
          <button type="submit" className="min-h-9 rounded-[10px] bg-fg px-3 text-sm font-semibold text-page hover:opacity-90 focus-visible:outline-2 focus-visible:outline-brand-500">
            ใช้
          </button>
        </form>
      )}
      <p className="flex items-center gap-1.5 text-xs text-fg-muted" aria-live="polite">
        {pending && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}
        {label}
      </p>
    </div>
  );
}
