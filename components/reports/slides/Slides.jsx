// Report slides (round 72) — designed at 1920×1080, used by present mode (always
// dark, scaled to fit) and the PDF print route (dark, or light on paper). Server
// components with an explicit palette, so they never depend on the app theme.
// Sections that exist today only: ภาพรวม · กราฟรายวัน · Top 10 · หมวดหมู่.

import Image from "next/image";
import SlideChart from "@/components/reports/slides/SlideChart";
import { TYPE_COLORS, deltaView } from "@/lib/reports/insights";
import { TOP_MODES, TYPE_LABEL } from "@/lib/reports/range";

export const PALETTES = {
  dark: {
    dark: true,
    fg: "#ffffff",
    muted: "rgba(255,255,255,0.64)",
    line: "rgba(255,255,255,0.12)",
    glass: "rgba(255,255,255,0.06)",
    glassBorder: "rgba(255,255,255,0.12)",
    accent: "#ffb27a",
    up: { bg: "rgba(52,211,153,0.16)", fg: "#6ee7b7" },
    down: { bg: "rgba(251,113,133,0.16)", fg: "#fda4af" },
    flat: { bg: "rgba(255,255,255,0.10)", fg: "rgba(255,255,255,0.7)" },
  },
  light: {
    dark: false,
    fg: "#0b1d33",
    muted: "#64748b",
    line: "#e2e8f0",
    glass: "#f7f8fc",
    glassBorder: "#e5e7eb",
    accent: "#e04800",
    up: { bg: "#dcfce7", fg: "#047857" },
    down: { bg: "#ffe4e6", fg: "#be123c" },
    flat: { bg: "#f1f5f9", fg: "#64748b" },
  },
};
export const SLIDE_BG = "linear-gradient(135deg, #061826 0%, #0b1d33 50%, #1a1240 100%)";

const int = (n) => Math.round(Number(n) || 0).toLocaleString("en-US");
const signed = (n) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(Math.round(n)).toLocaleString("en-US")}`;
const dur = (sec) => {
  const t = Math.max(0, Math.round(sec || 0));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = String(t % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
};
const MEDALS = ["#f5b301", "#a8b3c7", "#d08a4e"];

function Delta({ d, pal, size = 18 }) {
  if (!d) return null;
  const t = pal[d.tone];
  return (
    <span style={{ background: t.bg, color: t.fg, fontSize: size, padding: "4px 12px", borderRadius: 999, fontWeight: 700 }}>
      {d.tone === "up" ? "▲ " : d.tone === "down" ? "▼ " : ""}
      {d.text}
    </span>
  );
}

const Glass = ({ pal, style, children }) => (
  <div style={{ background: pal.glass, border: `1px solid ${pal.glassBorder}`, borderRadius: 24, padding: 28, ...(pal.dark ? { backdropFilter: "blur(12px)" } : {}), ...style }}>{children}</div>
);

function Thumb({ src, w, h, badge, duration, radius = 14 }) {
  return (
    <div style={{ position: "relative", width: w, height: h, borderRadius: radius, overflow: "hidden", background: "rgba(127,127,127,0.25)", flexShrink: 0 }}>
      {src && <Image src={src} alt="" fill sizes={`${w}px`} loading="eager" style={{ objectFit: "cover" }} />}
      {badge}
      {duration > 0 && (
        <span style={{ position: "absolute", right: 8, bottom: 8, background: "rgba(0,0,0,0.75)", color: "#fff", fontSize: w > 300 ? 18 : 13, fontWeight: 700, padding: "2px 7px", borderRadius: 6 }}>
          {dur(duration)}
        </span>
      )}
    </div>
  );
}

const TypeChip = ({ type, size = 15 }) => {
  const c = TYPE_COLORS[type] ?? TYPE_COLORS.unknown;
  return <span style={{ background: `${c}33`, color: c, fontSize: size, fontWeight: 700, padding: "3px 10px", borderRadius: 8 }}>{TYPE_LABEL[type] ?? type}</span>;
};

const BAR = { orange: "#ff6b00", violet: "#8b5cf6", teal: "#14b8a6" };

/** Slide 1 — ภาพรวม. `withChart`: the daily chart on the right (present mode); without it (PDF "ภาพรวม" page) the highlights take the right column. */
export function OverviewSlide({ p, kpis, chart, top, highlights, pal, withChart = true }) {
  const views = deltaView(p.compare, kpis.views.cur, kpis.views.prev);
  const tiles = [
    { label: "เวลารับชม", value: int(kpis.hours.cur), unit: "ชม.", d: deltaView(p.compare, kpis.hours.cur, kpis.hours.prev) },
    { label: "ผู้ติดตามเพิ่มสุทธิ", value: signed(kpis.subs.cur), unit: "คน", d: deltaView(p.compare, kpis.subs.cur, kpis.subs.prev) },
    { label: "คลิปใหม่", value: int(kpis.published.cur), unit: "คลิป", d: deltaView(p.compare, kpis.published.cur, kpis.published.prev) },
  ];
  const top3 = (top?.rows ?? []).slice(0, 3);
  // Round 74: fits by construction — the panel takes the rest of the column
  // (flex 1, min-height 0) and its rows are sized so all three top clips show.
  const highlightPanel = (
    <Glass pal={pal} style={{ display: "flex", flexDirection: "column", gap: 14, flex: "1 1 0", minHeight: 0, overflow: "hidden", padding: 24 }}>
      <p style={{ fontSize: 21, fontWeight: 700, color: pal.fg }}>ไฮไลต์ของช่วงนี้</p>
      {highlights.length ? (
        highlights.map((h, i) => (
          <p key={i} style={{ borderLeft: `5px solid ${BAR[h.tone]}`, paddingLeft: 14, fontSize: 18, lineHeight: 1.4, color: pal.fg, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
            {h.text}
          </p>
        ))
      ) : (
        <p style={{ fontSize: 18, color: pal.muted }}>ยังไม่มีข้อมูลพอสำหรับไฮไลต์</p>
      )}
      {top3.length > 0 && (
        <>
          <div style={{ height: 1, background: pal.line, margin: "2px 0", flexShrink: 0 }} />
          <p style={{ fontSize: 17, fontWeight: 700, color: pal.muted }}>คลิปเด่น 3 อันดับแรก</p>
          {top3.map((r, i) => (
            <div key={r.videoId} style={{ display: "flex", alignItems: "center", gap: 12, flexShrink: 0 }}>
              <span style={{ width: 20, fontSize: 18, fontWeight: 800, color: pal.muted }}>{i + 1}</span>
              <Thumb src={r.thumb} w={80} h={45} radius={8} />
              <span style={{ flex: 1, minWidth: 0, fontSize: 17, color: pal.fg, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{r.title}</span>
              <span style={{ fontSize: 17, fontWeight: 700, color: pal.fg }}>{r.views == null ? "–" : int(r.views)}</span>
            </div>
          ))}
        </>
      )}
    </Glass>
  );

  const left = (
    <div style={{ display: "flex", flexDirection: "column", gap: 20, minWidth: 0, minHeight: 0, height: "100%" }}>
      <div style={{ flexShrink: 0 }}>
        <p style={{ fontSize: 24, fontWeight: 600, color: pal.accent }}>ยอดวิวทั้งหมด{p.type !== "all" ? ` · ${TYPE_LABEL[p.type]}` : ""}</p>
        <p style={{ fontSize: 124, lineHeight: 1, fontWeight: 800, color: pal.fg, letterSpacing: -2, marginTop: 6 }}>{int(kpis.views.cur)}</p>
        {views && (
          <p style={{ display: "flex", alignItems: "center", gap: 14, marginTop: 14, fontSize: 19, color: pal.muted }}>
            <Delta d={views} pal={pal} size={20} />
            จาก {int(kpis.views.prev)} ในช่วงก่อนหน้า
          </p>
        )}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 14, flexShrink: 0 }}>
        {tiles.map((t) => (
          <Glass key={t.label} pal={pal} style={{ padding: 18 }}>
            <p style={{ fontSize: 16, color: pal.muted }}>{t.label}</p>
            <p style={{ fontSize: 32, fontWeight: 800, color: pal.fg, marginTop: 4 }}>
              {t.value} <span style={{ fontSize: 16, fontWeight: 500, color: pal.muted }}>{t.unit}</span>
            </p>
            {t.d && (
              <div style={{ marginTop: 8 }}>
                <Delta d={t.d} pal={pal} size={15} />
              </div>
            )}
          </Glass>
        ))}
      </div>
      {withChart && highlightPanel}
    </div>
  );

  return (
    <div style={{ display: "grid", gridTemplateColumns: "640px minmax(0, 1fr)", gap: 40, height: "100%", minHeight: 0 }}>
      {left}
      {withChart ? (
        <Glass pal={pal} style={{ display: "flex", flexDirection: "column", gap: 16, minHeight: 0, overflow: "hidden" }}>
          <ChartHeader p={p} pal={pal} split={chart?.split} />
          <div style={{ flex: "1 1 0", minHeight: 0 }}>
            {chart && !chart.failed ? <SlideChart points={chart.points} split={chart.split} type={p.type} compare={p.compare} peak={chart.peak} dark={pal.dark} height="100%" /> : <Missing pal={pal} />}
          </div>
        </Glass>
      ) : (
        highlightPanel
      )}
    </div>
  );
}

function ChartHeader({ p, pal, split }) {
  const legend = p.type !== "all" ? [p.type] : split ? ["video", "short", "live"] : [];
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 20 }}>
      <p style={{ fontSize: 26, fontWeight: 700, color: pal.fg }}>ยอดวิวรายวัน</p>
      <div style={{ display: "flex", gap: 22, fontSize: 17, color: pal.muted }}>
        {legend.map((k) => (
          <span key={k} style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ width: 14, height: 14, borderRadius: 4, background: TYPE_COLORS[k] }} />
            {TYPE_LABEL[k]}
          </span>
        ))}
        {p.compare && (
          <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ width: 22, borderTop: `3px dashed ${pal.muted}` }} />
            ช่วงก่อนหน้า
          </span>
        )}
      </div>
    </div>
  );
}

const Missing = ({ pal, text = "โหลดข้อมูลส่วนนี้ไม่สำเร็จ" }) => <p style={{ fontSize: 20, color: pal.muted, padding: 40 }}>{text}</p>;

/** กราฟรายวัน on its own page (PDF). */
export function ChartSlide({ p, chart, pal }) {
  return (
    <Glass pal={pal} style={{ height: "100%", minHeight: 0, overflow: "hidden", display: "flex", flexDirection: "column", gap: 16 }}>
      <ChartHeader p={p} pal={pal} split={chart?.split} />
      <div style={{ flex: "1 1 0", minHeight: 0 }}>
        {chart && !chart.failed ? <SlideChart points={chart.points} split={chart.split} type={p.type} compare={p.compare} peak={chart.peak} dark={pal.dark} height="100%" /> : <Missing pal={pal} />}
      </div>
    </Glass>
  );
}

/**
 * Slide 2 — Top 10 for `mode`. `modePills`: present mode passes the client pills
 * (switch without a navigation); on paper the current mode is shown as a label.
 */
export function Top10Slide({ p, top, pal, mode = p.top, modePills = null }) {
  const rows = top?.rows ?? [];
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24, height: "100%", minHeight: 0, overflow: "hidden" }}>
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 20 }}>
        <div>
          <p style={{ fontSize: 40, fontWeight: 800, color: pal.fg }}>Top 10 คลิปของช่วงนี้</p>
          <p style={{ fontSize: 20, color: pal.muted, marginTop: 4 }}>
            {mode === "gained" ? "คลิปที่ได้ยอดวิวมากที่สุดในช่วงนี้ (รวมคลิปเก่า)" : "คลิปที่เผยแพร่ในช่วงนี้ เรียงตามยอดวิวในช่วง"}
            {p.type !== "all" && ` · ${TYPE_LABEL[p.type]}`}
          </p>
        </div>
        {modePills ?? (
          <span style={{ fontSize: 18, fontWeight: 700, padding: "8px 20px", borderRadius: 999, background: "#ff5100", color: "#fff" }}>
            {TOP_MODES.find((m) => m.key === mode)?.label}
          </span>
        )}
      </div>
      {top?.error || top?.failed ? (
        <Missing pal={pal} text={top.error ?? "โหลด Top 10 ไม่สำเร็จ"} />
      ) : !rows.length ? (
        <Missing pal={pal} text="ไม่มีคลิปในช่วงนี้" />
      ) : (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 552px)", gap: 36 }}>
            {rows.slice(0, 3).map((r, i) => (
              <div key={r.videoId} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <Thumb
                  src={r.thumb}
                  w={552}
                  h={310}
                  duration={r.durationSec}
                  radius={20}
                  badge={
                    <span style={{ position: "absolute", top: 14, left: 14, background: "#fff", color: "#0b1d33", fontWeight: 800, fontSize: 20, padding: "4px 14px", borderRadius: 999, display: "flex", alignItems: "center", gap: 8 }}>
                      <span style={{ width: 12, height: 12, borderRadius: 999, background: MEDALS[i] }} />#{i + 1}
                    </span>
                  }
                />
                <p style={{ fontSize: 22, fontWeight: 700, color: pal.fg, lineHeight: 1.35, height: 60, overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>{r.title}</p>
                <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 12 }}>
                  <div>
                    <p style={{ fontSize: 44, fontWeight: 800, color: i === 0 ? "#ff6b00" : pal.fg, lineHeight: 1 }}>{r.views == null ? "–" : int(r.views)}</p>
                    <p style={{ fontSize: 16, color: pal.muted, marginTop: 6 }}>วิวในช่วงนี้ · สะสม {int(r.lifetime)}</p>
                  </div>
                  <TypeChip type={r.type} />
                </div>
              </div>
            ))}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: 22 }}>
            {rows.slice(3, 10).map((r, i) => (
              <div key={r.videoId} style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }}>
                <Thumb
                  src={r.thumb}
                  w={226}
                  h={127}
                  duration={r.durationSec}
                  radius={12}
                  badge={<span style={{ position: "absolute", top: 8, left: 8, background: "rgba(0,0,0,0.7)", color: "#fff", fontWeight: 800, fontSize: 14, padding: "2px 8px", borderRadius: 999 }}>#{i + 4}</span>}
                />
                <p style={{ fontSize: 15, fontWeight: 600, color: pal.fg, lineHeight: 1.35, height: 40, overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>{r.title}</p>
                <p style={{ fontSize: 18, fontWeight: 800, color: pal.fg }}>{r.views == null ? "–" : int(r.views)}</p>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/** Slide 3 — หมวดหมู่: top 8 playlists + "ไม่อยู่ใน playlist ใด", movers on the right (compare on). */
export function CategoriesSlide({ p, cats, pal }) {
  if (!cats || cats.failed || cats.error || cats.empty) {
    return (
      <div>
        <p style={{ fontSize: 40, fontWeight: 800, color: pal.fg }}>ยอดวิวตามหมวดหมู่</p>
        <Missing pal={pal} text={cats?.empty ? "ยังไม่มีข้อมูล Playlist" : cats?.error ?? "โหลดข้อมูลหมวดหมู่ไม่สำเร็จ"} />
      </div>
    );
  }
  const rows = cats.rows.slice(0, 8);
  const rest = cats.rows.length - rows.length + (cats.more?.count ?? 0);
  const max = Math.max(rows[0]?.views ?? 0, cats.unassigned.views);
  const all = [...rows, { playlistId: "_none", title: "ไม่อยู่ใน playlist ใด", views: cats.unassigned.views, pct: cats.unassigned.pct, deltaPct: cats.unassigned.deltaPct, color: "#a3acc2", muted: true }];
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24, height: "100%", minHeight: 0, overflow: "hidden" }}>
      <div>
        <p style={{ fontSize: 40, fontWeight: 800, color: pal.fg }}>ยอดวิวตามหมวดหมู่</p>
        <p style={{ fontSize: 20, color: pal.muted, marginTop: 4 }}>ตาม Playlist ของช่อง · 1 คลิปนับใน 1 playlist หลัก{p.type !== "all" ? ` · ${TYPE_LABEL[p.type]}` : ""}</p>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: p.compare ? "minmax(0,1fr) 520px" : "minmax(0,1fr)", gap: 40 }}>
        <Glass pal={pal} style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          {all.map((r) => {
            const d = p.compare ? r.deltaPct : null;
            return (
              <div key={r.playlistId} style={{ display: "grid", gridTemplateColumns: "360px minmax(0,1fr) 150px 90px 100px", alignItems: "center", gap: 18 }}>
                <span style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
                  <span style={{ width: 16, height: 16, borderRadius: 4, background: r.color, flexShrink: 0 }} />
                  <span style={{ fontSize: 21, fontWeight: 700, color: r.muted ? pal.muted : pal.fg, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{r.title}</span>
                </span>
                <span style={{ height: 14, borderRadius: 999, background: pal.line, overflow: "hidden" }}>
                  <span style={{ display: "block", height: "100%", width: `${max ? Math.max(1, (r.views / max) * 100) : 0}%`, background: r.color, borderRadius: 999 }} />
                </span>
                <span style={{ fontSize: 22, fontWeight: 800, color: pal.fg, textAlign: "right" }}>{int(r.views)}</span>
                <span style={{ fontSize: 18, color: pal.muted, textAlign: "right" }}>{(r.pct ?? 0).toFixed(1)}%</span>
                <span style={{ fontSize: 18, fontWeight: 700, textAlign: "right", color: d == null ? pal.muted : d >= 0 ? pal.up.fg : pal.down.fg }}>
                  {p.compare ? (d == null ? "–" : `${d >= 0 ? "+" : "−"}${Math.abs(d).toFixed(0)}%`) : ""}
                </span>
              </div>
            );
          })}
          {rest > 0 && <p style={{ fontSize: 17, color: pal.muted }}>+{rest} playlist อื่น ๆ</p>}
        </Glass>
        {p.compare && (
          <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
            <Mover pal={pal} label="หมวดที่โตที่สุด" m={cats.up} up />
            <Mover pal={pal} label="ลดลงมากที่สุด" m={cats.down} />
          </div>
        )}
      </div>
    </div>
  );
}

function Mover({ pal, label, m, up = false }) {
  return (
    <Glass pal={pal} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <p style={{ fontSize: 18, color: pal.muted }}>{label}</p>
      {m ? (
        <>
          <p style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 28, fontWeight: 800, color: pal.fg }}>
            <span style={{ width: 16, height: 16, borderRadius: 4, background: m.color }} />
            {m.title}
          </p>
          <p style={{ fontSize: 52, fontWeight: 800, color: up ? pal.up.fg : pal.down.fg, lineHeight: 1 }}>
            {m.deltaPct >= 0 ? "+" : "−"}
            {Math.abs(m.deltaPct).toFixed(0)}%
          </p>
          <p style={{ fontSize: 19, lineHeight: 1.5, color: pal.muted }}>{m.sentence}</p>
        </>
      ) : (
        <p style={{ fontSize: 19, color: pal.muted }}>{up ? "ไม่มีหมวดที่ยอดเพิ่มขึ้นในช่วงนี้" : "ไม่มีหมวดที่ยอดลดลงในช่วงนี้"}</p>
      )}
    </Glass>
  );
}

/** The slide header strip on paper (present mode has its own interactive bar). */
export function SlideHeader({ title, range, pal }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 20, marginBottom: 32 }}>
      <span style={{ fontSize: 40, fontWeight: 900, color: "#ff5100" }}>9</span>
      <span style={{ fontSize: 22, fontWeight: 800, color: pal.fg }}>9Expert studio</span>
      <span style={{ width: 2, height: 36, background: pal.line }} />
      <span>
        <span style={{ display: "block", fontSize: 20, fontWeight: 700, color: pal.fg }}>{title}</span>
        <span style={{ display: "block", fontSize: 16, color: pal.muted }}>{range}</span>
      </span>
    </div>
  );
}
