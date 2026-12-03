"use client";

// Daily Data API units, last 30 quota days, stacked by request method (round 71).

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { METHOD_COLORS, METHOD_LABELS } from "@/lib/integrations/quota";

const KEYS = Object.keys(METHOD_LABELS);

function Tip({ active, payload }) {
  const pt = active && payload?.[0]?.payload;
  if (!pt) return null;
  return (
    <div className="min-w-44 rounded-[12px] border border-line bg-card px-3 py-2 text-xs text-fg shadow-lg">
      <p className="font-semibold">{pt.full}</p>
      <p className="mt-0.5">{pt.total.toLocaleString("en-US")} units</p>
      {KEYS.filter((k) => pt[k]).map((k) => (
        <p key={k} className="flex items-center gap-1.5 text-fg-muted">
          <span className="size-2 rounded-[3px]" style={{ background: METHOD_COLORS[k] }} aria-hidden="true" />
          {METHOD_LABELS[k]} {pt[k].toLocaleString("en-US")}
        </p>
      ))}
      {pt.other > 0 && <p className="text-fg-muted">อื่น ๆ {pt.other}</p>}
    </div>
  );
}

export default function UsageChart({ data }) {
  return (
    <div className="h-[240px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--color-line)" />
          <XAxis dataKey="label" tick={{ fill: "var(--color-fg-muted)", fontSize: 11 }} tickLine={false} axisLine={false} minTickGap={18} />
          <YAxis tick={{ fill: "var(--color-fg-muted)", fontSize: 11 }} tickLine={false} axisLine={false} width={36} allowDecimals={false} />
          <Tooltip content={<Tip />} cursor={{ fill: "var(--color-track)" }} />
          {KEYS.map((k, i) => (
            <Bar key={k} dataKey={k} stackId="u" fill={METHOD_COLORS[k]} radius={i === KEYS.length - 1 ? [3, 3, 0, 0] : 0} isAnimationActive={false} />
          ))}
          <Bar dataKey="other" stackId="u" fill="#94a3b8" isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
