"use client";

// Weekly chart of the Studio reports (round 79; recharts, the YouTube report's
// library). One component, three looks:
//   line      one line per series (Task Report "งานสร้าง vs งานเสร็จ")
//   grouped   paired bars per week; `over` (series key pair) labels the second bar
//             "92 (+6)" when it exceeds the first (Work Plan "Planned vs Actual")
//   stacked   stacked bars (Review Report "ผลรีวิวรายสัปดาห์")
// data: [{ label, range, [series.key]: number }] · series: [{ key, label, color, opacity? }]
// Colours are CSS colours (theme variables), so both themes read.

import { Bar, BarChart, CartesianGrid, LabelList, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

function Tip({ active, payload, series, unit }) {
  if (!active || !payload?.length) return null;
  const w = payload[0].payload;
  return (
    <div className="rounded-[12px] border border-line bg-card px-3 py-2 text-xs text-fg shadow-lg">
      <p className="font-semibold">
        {w.label}
        {w.range ? ` · ${w.range}` : ""}
      </p>
      {series.map((s) => (
        <p key={s.key} className="mt-0.5 text-fg-muted">
          {s.label} {Number(w[s.key] ?? 0).toLocaleString("en-US")}
          {unit}
        </p>
      ))}
    </div>
  );
}

const axis = { tick: { fill: "var(--color-fg-muted)", fontSize: 11 }, tickLine: false };

export default function WeeklyChart({ data, series, mode = "grouped", over = null, unit = "", height = 240 }) {
  const label = data.map((w) => `${w.label}: ${series.map((s) => `${s.label} ${w[s.key] ?? 0}`).join(", ")}`).join(" · ");
  const common = { data, margin: { top: 18, right: 6, bottom: 0, left: 0 } };
  const grid = <CartesianGrid vertical={false} stroke="var(--color-line)" />;
  const x = <XAxis dataKey="label" {...axis} axisLine={{ stroke: "var(--color-line)" }} interval="preserveStartEnd" minTickGap={6} />;
  const y = <YAxis allowDecimals={false} {...axis} axisLine={false} width={32} />;
  const tip = <Tooltip content={<Tip series={series} unit={unit} />} cursor={mode === "line" ? { stroke: "var(--color-line)" } : { fill: "var(--color-card-inset)" }} />;

  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-muted">
        {series.map((s) => (
          <li key={s.key} className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-[3px]" style={{ background: s.color, opacity: s.opacity ?? 1 }} aria-hidden="true" />
            {s.label}
          </li>
        ))}
      </ul>
      <div className="w-full" style={{ height }} role="img" aria-label={label}>
        <ResponsiveContainer width="100%" height="100%">
          {mode === "line" ? (
            <LineChart {...common}>
              {grid}
              {x}
              {y}
              {tip}
              {series.map((s) => (
                <Line
                  key={s.key}
                  type="linear"
                  dataKey={s.key}
                  stroke={s.color}
                  strokeOpacity={s.opacity ?? 1}
                  strokeWidth={2}
                  dot={{ r: 3, fill: "var(--color-card)", stroke: s.color, strokeWidth: 1.5 }}
                  isAnimationActive={false}
                />
              ))}
            </LineChart>
          ) : (
            <BarChart {...common} barGap={4} barCategoryGap="28%">
              {grid}
              {x}
              {y}
              {tip}
              {series.map((s, i) => (
                <Bar
                  key={s.key}
                  dataKey={s.key}
                  stackId={mode === "stacked" ? "a" : undefined}
                  fill={s.color}
                  fillOpacity={s.opacity ?? 1}
                  radius={mode === "stacked" ? (i === series.length - 1 ? [3, 3, 0, 0] : 0) : [3, 3, 0, 0]}
                  maxBarSize={32}
                  isAnimationActive={false}
                >
                  {mode === "grouped" && (
                    <LabelList
                      dataKey={s.key}
                      position="top"
                      fontSize={10}
                      content={(props) => {
                        const { x: lx, y: ly, width, index } = props;
                        const w = data[index];
                        const v = w?.[s.key] ?? 0;
                        if (!v) return null;
                        const extra = over && s.key === over[1] ? (w[over[1]] ?? 0) - (w[over[0]] ?? 0) : 0;
                        const text = extra > 0 ? `${v} (+${Math.round(extra * 10) / 10})` : String(v);
                        return (
                          <text x={lx + width / 2} y={ly - 4} textAnchor="middle" fontSize={10} fontWeight={extra > 0 ? 700 : 500} fill={extra > 0 ? "#ea580c" : "var(--color-fg-muted)"}>
                            {text}
                          </text>
                        );
                      }}
                    />
                  )}
                </Bar>
              ))}
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  );
}
