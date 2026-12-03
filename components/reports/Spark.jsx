// Small server-rendered SVG charts for the Reports page (round 67): a sparkline
// (line, optionally a soft gradient area) and the type-mix donut. Plain SVG — no
// client JS — and colours passed in, so they work in both themes.

import { formatCompact, sparkPaths } from "@/lib/reports/insights";

/** Sparkline stretched to its box. `id` must be unique on the page (gradient). */
export function Sparkline({ values, color, id, area = true, className = "", strokeWidth = 1.75, fillOpacity = 0.22 }) {
  const W = 100;
  const H = 40;
  const { line, area: areaPath } = sparkPaths(values, W, H);
  if (!line) return null;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className={className} aria-hidden="true">
      {area && (
        <>
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={fillOpacity} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <path d={areaPath} fill={`url(#${id})`} stroke="none" />
        </>
      )}
      <path d={line} fill="none" stroke={color} strokeWidth={strokeWidth} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Donut: thick ring, a small gap between segments, the total in the centre.
 * @param {{ segments: { key: string, value: number, color: string }[], total: number, label: string }} props
 */
export function Donut({ segments, total, label, size = 188 }) {
  const stroke = 30;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const live = segments.filter((s) => s.value > 0);
  const gap = live.length > 1 ? 3 : 0;
  let offset = 0;
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--color-track)" strokeWidth={stroke} />
        {total > 0 &&
          live.map((s) => {
            const len = (s.value / total) * c;
            const dash = Math.max(0, len - gap);
            const el = (
              <circle
                key={s.key}
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                stroke={s.color}
                strokeWidth={stroke}
                strokeDasharray={`${dash} ${c - dash}`}
                strokeDashoffset={-offset}
              />
            );
            offset += len;
            return el;
          })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-[28px] leading-none font-bold text-fg">{formatCompact(total)}</span>
        <span className="mt-1 text-xs text-fg-muted">{label}</span>
      </div>
    </div>
  );
}
