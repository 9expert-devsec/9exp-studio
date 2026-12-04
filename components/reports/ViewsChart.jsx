"use client";

// Daily views card body (rounds 66–67, recharts). "ซ้อนตามประเภท" = stacked areas
// คลิปยาว / Shorts / Live (+ อื่น ๆ) from the per-day split; "รวม" = one orange area.
// A type filter shows only that type. The previous period is a grey dashed line
// aligned by day index (hidden when the compare switch is off). The peak day gets
// a ringed dot and a small dark callout naming the video that drove it. Days are
// YouTube (Pacific) days; the tooltip shows dates in ค.ศ. (round 78)
// The stack / total toggle is view-only (not a filter), so it is local state.

import { useState } from "react";
import { Area, CartesianGrid, ComposedChart, Line, ReferenceDot, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { TYPE_COLORS } from "@/lib/reports/insights";
import { dayLabelFull, dayLabelShort } from "@/lib/reports/range";

const SERIES = [
  { key: "video", label: "คลิปยาว" },
  { key: "short", label: "Shorts" },
  { key: "live", label: "Live" },
  { key: "other", label: "อื่น ๆ" },
];
const PREV = "#94a3b8";
const num = (v) => (v == null ? "—" : Math.round(v).toLocaleString("en-US"));
const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

function Tip({ active, payload, stacked, compare }) {
  const pt = active && payload?.[0]?.payload;
  if (!pt) return null;
  return (
    <div className="min-w-48 rounded-[12px] border border-line bg-card px-3 py-2 text-xs text-fg shadow-lg">
      <p className="font-semibold">{dayLabelFull(pt.date)}</p>
      <p className="mt-0.5">ยอดวิว {num(pt.cur)}</p>
      {stacked &&
        SERIES.filter((x) => pt[x.key]).map((x) => (
          <p key={x.key} className="flex items-center gap-1.5 text-fg-muted">
            <span className="size-2 rounded-[3px]" style={{ background: TYPE_COLORS[x.key] }} aria-hidden="true" />
            {x.label} {num(pt[x.key])}
          </p>
        ))}
      {compare && (
        <p className="mt-1.5 border-t border-line pt-1.5 text-fg-muted">
          เทียบ {dayLabelFull(pt.prevDate)}: {num(pt.prev)}
        </p>
      )}
    </div>
  );
}

/** Ringed dot + dark callout (SVG, so it stays inside the chart). */
function PeakMark({ cx, cy, peak, right }) {
  if (cx == null || cy == null) return null;
  const title = peak.driver?.title ? `ดันโดย “${clip(peak.driver.title, 30)}”` : null;
  const w = 228;
  const h = title ? 66 : 48;
  const x = right ? cx - w + 24 : cx - 24;
  const y = cy - h - 14 < 2 ? cy + 14 : cy - h - 14;
  return (
    <g>
      <circle cx={cx} cy={cy} r={7} fill="var(--color-card)" stroke="#ff5100" strokeWidth={2.5} />
      <g transform={`translate(${x} ${y})`}>
        <rect width={w} height={h} rx={10} fill="#0b2537" />
        <text x={12} y={18} fontSize={11} fill="#cbd5e1">
          สูงสุด · {dayLabelFull(peak.date)}
        </text>
        <text x={12} y={38} fontSize={15} fontWeight={700} fill="#ffffff">
          {num(peak.views)} วิว
        </text>
        {title && (
          <text x={12} y={56} fontSize={11} fill="#ff8a3d">
            {title}
          </text>
        )}
      </g>
    </g>
  );
}

export default function ViewsChart({ points, split, type, compare, peak }) {
  const [mode, setMode] = useState("stack");
  const canStack = type === "all" && split;
  const stacked = canStack && mode === "stack";
  const single = type !== "all" ? type : null;
  const keys = stacked ? SERIES.map((s) => s.key).filter((k) => k !== "other" || points.some((p) => p.other)) : [];
  const legend = stacked ? SERIES.filter((s) => keys.includes(s.key)) : [{ key: single ?? "total", label: single ? SERIES.find((s) => s.key === single).label : "ยอดวิวรวม" }];
  const singleColor = single ? TYPE_COLORS[single] : "#ff6b00";

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-fg">ยอดวิวรายวัน</h2>
          <p className="mt-0.5 text-sm text-fg-muted">
            {single ? `เฉพาะ${legend[0].label}` : "แยกตามประเภทคลิป"}
            {compare && " · เส้นประ = ช่วงก่อนหน้า"}
          </p>
        </div>
        {canStack && (
          <div role="group" aria-label="รูปแบบกราฟ" className="inline-flex gap-0.5 rounded-[12px] bg-card-inset p-1">
            {[
              ["stack", "ซ้อนตามประเภท"],
              ["total", "รวม"],
            ].map(([k, label]) => (
              <button
                key={k}
                type="button"
                aria-pressed={mode === k}
                onClick={() => setMode(k)}
                className={`min-h-8 rounded-[9px] px-3 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-brand-500 ${
                  mode === k ? "bg-card text-fg shadow-sm" : "text-fg-muted hover:text-fg"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-muted">
        {legend.map((x) => (
          <li key={x.key} className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-[3px]" style={{ background: TYPE_COLORS[x.key] ?? singleColor }} aria-hidden="true" />
            {x.label}
          </li>
        ))}
        {compare && (
          <li className="flex items-center gap-1.5">
            <span className="w-4 border-t-2 border-dashed" style={{ borderColor: PREV }} aria-hidden="true" />
            ช่วงก่อนหน้า
          </li>
        )}
      </ul>

      <div className="h-[300px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={points} margin={{ top: 12, right: 8, bottom: 0, left: 0 }}>
            <defs>
              {Object.entries(TYPE_COLORS).map(([k, c]) => (
                <linearGradient key={k} id={`vc-${k}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={c} stopOpacity={0.45} />
                  <stop offset="100%" stopColor={c} stopOpacity={0.08} />
                </linearGradient>
              ))}
            </defs>
            <CartesianGrid vertical={false} stroke="var(--color-line)" />
            <XAxis dataKey="date" tickFormatter={dayLabelShort} tick={{ fill: "var(--color-fg-muted)", fontSize: 12 }} tickLine={false} axisLine={false} minTickGap={24} />
            <YAxis tickFormatter={(v) => compact.format(v)} tick={{ fill: "var(--color-fg-muted)", fontSize: 12 }} tickLine={false} axisLine={false} width={44} />
            <Tooltip content={<Tip stacked={stacked} compare={compare} />} cursor={{ stroke: "var(--color-line)", strokeDasharray: "3 3" }} />
            {stacked ? (
              keys.map((k) => (
                <Area
                  key={k}
                  type="monotone"
                  dataKey={k}
                  stackId="views"
                  stroke={TYPE_COLORS[k]}
                  strokeWidth={k === "video" ? 2 : 1}
                  strokeOpacity={k === "video" ? 1 : 0.7}
                  fill={`url(#vc-${k})`}
                  fillOpacity={1}
                  isAnimationActive={false}
                />
              ))
            ) : (
              <Area
                type="monotone"
                dataKey="cur"
                stroke={singleColor}
                strokeWidth={2}
                fill={`url(#vc-${single ?? "video"})`}
                fillOpacity={1}
                isAnimationActive={false}
                connectNulls
              />
            )}
            {compare && (
              <Line type="monotone" dataKey="prev" stroke={PREV} strokeDasharray="4 4" strokeWidth={1.5} dot={false} isAnimationActive={false} connectNulls />
            )}
            {peak && (
              <ReferenceDot
                x={peak.date}
                y={peak.views}
                ifOverflow="visible"
                shape={(props) => <PeakMark {...props} peak={peak} right={peak.i / Math.max(1, points.length - 1) > 0.55} />}
              />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
