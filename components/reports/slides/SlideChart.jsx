"use client";

// The daily-views chart for present mode / print (round 72): the same stacked
// series as the page (คลิปยาว / Shorts / Live, or one type, previous period dashed)
// with explicit palette colours (slides are dark, or light on paper) and larger
// strokes. The peak callout is a white card.

import { Area, CartesianGrid, ComposedChart, Line, ReferenceDot, ResponsiveContainer, XAxis, YAxis } from "recharts";
import { TYPE_COLORS } from "@/lib/reports/insights";
import { dayLabelFull, dayLabelShort } from "@/lib/reports/range";

const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

function Peak({ cx, cy, peak, right, dark }) {
  if (cx == null || cy == null) return null;
  const title = peak.driver?.title ? `ดันโดย “${clip(peak.driver.title, 34)}”` : null;
  const w = 330;
  const h = title ? 92 : 66;
  const x = right ? cx - w + 30 : cx - 30;
  const y = cy - h - 18 < 4 ? cy + 18 : cy - h - 18;
  return (
    <g>
      <circle cx={cx} cy={cy} r={10} fill={dark ? "#0b1d33" : "#ffffff"} stroke="#ff5100" strokeWidth={4} />
      <g transform={`translate(${x} ${y})`}>
        <rect width={w} height={h} rx={14} fill="#ffffff" stroke={dark ? "none" : "#e2e8f0"} />
        <text x={16} y={26} fontSize={16} fill="#64748b">
          สูงสุด · {dayLabelFull(peak.date)}
        </text>
        <text x={16} y={54} fontSize={24} fontWeight={700} fill="#0b1d33">
          {Math.round(peak.views).toLocaleString("en-US")} วิว
        </text>
        {title && (
          <text x={16} y={80} fontSize={16} fill="#e04800">
            {title}
          </text>
        )}
      </g>
    </g>
  );
}

export default function SlideChart({ points, split, type, compare, peak, dark = true, height = 560 }) {
  const stacked = type === "all" && split;
  const keys = stacked ? ["video", "short", "live", ...(points.some((p) => p.other) ? ["other"] : [])] : [];
  const single = type !== "all" ? type : null;
  const axis = dark ? "rgba(255,255,255,0.72)" : "#64748b";
  const grid = dark ? "rgba(255,255,255,0.12)" : "#e2e8f0";
  return (
    <div style={{ height, width: "100%" }}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={points} margin={{ top: 24, right: 16, bottom: 4, left: 8 }}>
          <defs>
            {Object.entries(TYPE_COLORS).map(([k, c]) => (
              <linearGradient key={k} id={`sc-${k}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={c} stopOpacity={0.6} />
                <stop offset="100%" stopColor={c} stopOpacity={0.12} />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid vertical={false} stroke={grid} />
          <XAxis dataKey="date" tickFormatter={dayLabelShort} tick={{ fill: axis, fontSize: 18 }} tickLine={false} axisLine={false} minTickGap={36} />
          <YAxis tickFormatter={(v) => compact.format(v)} tick={{ fill: axis, fontSize: 18 }} tickLine={false} axisLine={false} width={64} />
          {stacked ? (
            keys.map((k) => (
              <Area key={k} type="monotone" dataKey={k} stackId="v" stroke={TYPE_COLORS[k]} strokeWidth={k === "video" ? 3 : 2} fill={`url(#sc-${k})`} fillOpacity={1} isAnimationActive={false} />
            ))
          ) : (
            <Area type="monotone" dataKey="cur" stroke={TYPE_COLORS[single ?? "video"]} strokeWidth={3} fill={`url(#sc-${single ?? "video"})`} fillOpacity={1} isAnimationActive={false} connectNulls />
          )}
          {compare && <Line type="monotone" dataKey="prev" stroke={dark ? "rgba(255,255,255,0.55)" : "#94a3b8"} strokeDasharray="6 6" strokeWidth={2.5} dot={false} isAnimationActive={false} connectNulls />}
          {peak && (
            <ReferenceDot
              x={peak.date}
              y={peak.views}
              ifOverflow="visible"
              shape={(props) => <Peak {...props} peak={peak} dark={dark} right={peak.i / Math.max(1, points.length - 1) > 0.55} />}
            />
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
