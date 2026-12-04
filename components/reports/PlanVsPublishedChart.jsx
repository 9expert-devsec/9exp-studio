"use client";

// Publishing Report "แผน vs เผยแพร่จริง" (round 78, Figma 537:427): weekly grouped
// bars — planned (Due in the week) vs actually published (publish time in the
// week). recharts, the YouTube report's chart library; theme tokens, so light and
// dark both read (planned = muted track, published = foreground).

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { dayLabelShort } from "@/lib/reports/range";

const PLANNED = "var(--color-fg-muted)";
const PLANNED_OPACITY = 0.35;
const PUBLISHED = "var(--color-fg)";

function Tip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const w = payload[0].payload;
  return (
    <div className="rounded-[12px] border border-line bg-card px-3 py-2 text-xs text-fg shadow-lg">
      <p className="font-semibold">
        {w.label} · {dayLabelShort(w.start)} – {dayLabelShort(w.end)}
      </p>
      <p className="mt-1 text-fg-muted">ตามแผน {w.planned} · เผยแพร่จริง {w.published}</p>
    </div>
  );
}

export default function PlanVsPublishedChart({ weeks }) {
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-muted">
        <li className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-[3px]" style={{ background: PLANNED, opacity: PLANNED_OPACITY }} aria-hidden="true" />
          ตามแผน
        </li>
        <li className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-[3px]" style={{ background: PUBLISHED }} aria-hidden="true" />
          เผยแพร่จริง
        </li>
      </ul>
      <div className="h-[240px] w-full" role="img" aria-label={weeks.map((w) => `${w.label}: ตามแผน ${w.planned}, เผยแพร่จริง ${w.published}`).join(" · ")}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={weeks} margin={{ top: 8, right: 4, bottom: 0, left: 0 }} barGap={4} barCategoryGap="28%">
            <CartesianGrid vertical={false} stroke="var(--color-line)" />
            <XAxis dataKey="label" tick={{ fill: "var(--color-fg-muted)", fontSize: 11 }} tickLine={false} axisLine={{ stroke: "var(--color-line)" }} interval="preserveStartEnd" minTickGap={8} />
            <YAxis allowDecimals={false} tick={{ fill: "var(--color-fg-muted)", fontSize: 11 }} tickLine={false} axisLine={false} width={28} />
            <Tooltip content={<Tip />} cursor={{ fill: "var(--color-card-inset)" }} />
            <Bar dataKey="planned" name="ตามแผน" fill={PLANNED} fillOpacity={PLANNED_OPACITY} radius={[3, 3, 0, 0]} maxBarSize={28} isAnimationActive={false} />
            <Bar dataKey="published" name="เผยแพร่จริง" fill={PUBLISHED} radius={[3, 3, 0, 0]} maxBarSize={28} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
