"use client";

// Daily views (round 66, recharts). The range as a solid line — or, for "ทั้งหมด"
// with the per-type split, stacked areas (คลิปยาว / Shorts / Live / อื่น ๆ) — and the
// previous period as a faint dashed line aligned by day index. The tooltip shows
// both dates in พ.ศ. with their values. Days are YouTube (Pacific) days.

import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { dayLabelBE, dayLabelShort } from "@/lib/reports/range";

const SERIES = [
  { key: "video", label: "คลิปยาว", color: "var(--color-brand-500)" },
  { key: "short", label: "Shorts", color: "#38bdf8" },
  { key: "live", label: "Live", color: "#a78bfa" },
  { key: "other", label: "อื่น ๆ", color: "#94a3b8" },
];
const CUR = "var(--color-brand-500)";
const PREV = "var(--color-fg-muted)";
const num = (v) => (v == null ? "—" : Math.round(v).toLocaleString());
const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

function Tip({ active, payload, split }) {
  const pt = active && payload?.[0]?.payload;
  if (!pt) return null;
  const total = split ? SERIES.reduce((s, x) => s + (pt[x.key] ?? 0), 0) : pt.cur;
  return (
    <div className="min-w-48 rounded-[12px] border border-line bg-card px-3 py-2 text-xs text-fg shadow-lg">
      <p className="font-semibold">{dayLabelBE(pt.date)}</p>
      <p className="mt-0.5">ยอดวิว {num(total)}</p>
      {split &&
        SERIES.filter((x) => pt[x.key]).map((x) => (
          <p key={x.key} className="flex items-center gap-1.5 text-fg-muted">
            <span className="size-2 rounded-full" style={{ background: x.color }} aria-hidden="true" />
            {x.label} {num(pt[x.key])}
          </p>
        ))}
      <p className="mt-1.5 border-t border-line pt-1.5 text-fg-muted">
        เทียบ {dayLabelBE(pt.prevDate)}: {num(pt.prev)}
      </p>
    </div>
  );
}

export default function ViewsChart({ points, split }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="h-[280px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--color-line)" />
            <XAxis
              dataKey="date"
              tickFormatter={dayLabelShort}
              tick={{ fill: "var(--color-fg-muted)", fontSize: 12 }}
              tickLine={false}
              axisLine={false}
              minTickGap={24}
            />
            <YAxis tickFormatter={(v) => compact.format(v)} tick={{ fill: "var(--color-fg-muted)", fontSize: 12 }} tickLine={false} axisLine={false} width={44} />
            <Tooltip content={<Tip split={split} />} cursor={{ stroke: "var(--color-line)" }} />
            {split ? (
              SERIES.map((x) => (
                <Area key={x.key} type="monotone" dataKey={x.key} stackId="views" stroke={x.color} fill={x.color} fillOpacity={0.25} strokeWidth={1.5} isAnimationActive={false} />
              ))
            ) : (
              <Line type="monotone" dataKey="cur" stroke={CUR} strokeWidth={2} dot={false} isAnimationActive={false} connectNulls />
            )}
            <Line type="monotone" dataKey="prev" stroke={PREV} strokeOpacity={0.6} strokeDasharray="4 4" strokeWidth={1.5} dot={false} isAnimationActive={false} connectNulls />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-muted">
        {(split ? SERIES : [{ key: "cur", label: "ช่วงที่เลือก", color: CUR }]).map((x) => (
          <li key={x.key} className="flex items-center gap-1.5">
            <span className="h-0.5 w-4 rounded" style={{ background: x.color }} aria-hidden="true" />
            {x.label}
          </li>
        ))}
        <li className="flex items-center gap-1.5">
          <span className="w-4 border-t-2 border-dashed" style={{ borderColor: PREV }} aria-hidden="true" />
          ช่วงก่อนหน้า
        </li>
      </ul>
    </div>
  );
}
