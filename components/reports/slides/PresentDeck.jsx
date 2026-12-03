"use client";

// Present mode shell (rounds 72 / 74). Every slide is laid out at 1920×1080 and the
// canvas is scaled to fit the window keeping 16:9 (letterbox) — projector, TV,
// laptop and ultrawide show the same thing. Always dark.
//
// Round 74 fixes:
// - No flash: ALL slides (and both Top 10 modes) are rendered once and stay
//   mounted, stacked; switching is a 150 ms cross-fade. The slide index and the Top
//   10 mode live in component state and are mirrored to the URL with
//   history.replaceState (lib/reports/presentControl.js slideUrl) — no router
//   navigation, no server round-trip, no re-fetch. The top bar never re-mounts.
// - Exit always works: button, Esc, F-then-Esc and the browser leaving full screen
//   all go through ONE exit (createExit): leave full screen (awaited), then a single
//   navigation to the report with the same filters (guarded by an `exiting` flag).
// Keys: ← → / PageUp PageDown / Space · Home / End · 1–9 · F full screen · Esc exit.
// The top bar and the cursor fade after 3 s without mouse movement.

import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import StudioLogo from "@/components/brand/StudioLogo";
import { clampSlide, createExit, slideUrl } from "@/lib/reports/presentControl";
import { TOP_MODES } from "@/lib/reports/range";

const W = 1920;
const H = 1080;
const IDLE_MS = 3000;
// Same gradient as components/reports/slides/Slides.jsx SLIDE_BG (kept here so the client bundle doesn't pull the slides in).
const SLIDE_BG = "linear-gradient(135deg, #061826 0%, #0b1d33 50%, #1a1240 100%)";

const DeckCtx = createContext({ top: "gained", setTop: () => {} });

/** The Top 10 mode pills (inside the server-rendered slide) — switch the mode client-side. */
export function TopModePills() {
  const { top, setTop } = useContext(DeckCtx);
  return (
    <div style={{ display: "flex", gap: 8, background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.12)", borderRadius: 999, padding: 6 }}>
      {TOP_MODES.map((m) => {
        const on = top === m.key;
        return (
          <button
            key={m.key}
            type="button"
            onClick={() => setTop(m.key)}
            aria-pressed={on}
            style={{ fontSize: 18, fontWeight: 700, padding: "8px 20px", borderRadius: 999, background: on ? "#ff5100" : "transparent", color: on ? "#fff" : "rgba(255,255,255,0.64)" }}
          >
            {m.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * @param {{ slides: { key: string, label: string }[],
 *   nodes: (React.ReactNode | Record<string, React.ReactNode>)[],  // a record = one node per Top 10 mode
 *   initial?: number, initialTop?: string, exitHref: string, title: string, subtitle: string }} props
 */
export default function PresentDeck({ slides, nodes, initial = 0, initialTop = "gained", exitHref, title, subtitle }) {
  const n = slides.length;
  const [index, setIndex] = useState(() => clampSlide(initial, n));
  const [top, setTop] = useState(initialTop === "published" ? "published" : "gained");
  const [scale, setScale] = useState(0);
  const [idle, setIdle] = useState(false);
  const timer = useRef(null);
  const byKey = useRef(false);
  const exitRef = useRef(null);
  if (exitRef.current == null) {
    exitRef.current = createExit({
      isFullscreen: () => !!document.fullscreenElement,
      exitFullscreen: () => document.exitFullscreen(),
      // A full navigation: always leaves present mode, exactly once.
      navigate: (url) => window.location.assign(url),
      url: () => exitHref,
    });
  }
  const exit = () => exitRef.current.exit();
  const go = (i) => setIndex(clampSlide(i, n));
  const ctx = useMemo(() => ({ top, setTop }), [top]);

  // Fit 1920×1080 into the window.
  useEffect(() => {
    const fit = () => setScale(Math.min(window.innerWidth / W, window.innerHeight / H));
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  // Mirror ?s= / ?top= without navigating.
  useEffect(() => {
    if (exitRef.current.exiting()) return;
    window.history.replaceState(window.history.state, "", slideUrl(window.location.href, { s: index, top }));
  }, [index, top]);

  // Idle fade.
  useEffect(() => {
    const wake = () => {
      setIdle(false);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setIdle(true), IDLE_MS);
    };
    wake();
    window.addEventListener("mousemove", wake);
    window.addEventListener("mousedown", wake);
    return () => {
      clearTimeout(timer.current);
      window.removeEventListener("mousemove", wake);
      window.removeEventListener("mousedown", wake);
    };
  }, []);

  // Esc in full screen is taken by the browser (the key never arrives): leaving full
  // screen that wasn't our own F toggle is treated as Esc — same single exit.
  useEffect(() => {
    const onFs = () => {
      if (!document.fullscreenElement && !byKey.current) exitRef.current.exit();
      byKey.current = false;
    };
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key;
      if (["ArrowRight", "PageDown", " ", "Spacebar"].includes(k)) setIndex((i) => clampSlide(i + 1, n));
      else if (["ArrowLeft", "PageUp"].includes(k)) setIndex((i) => clampSlide(i - 1, n));
      else if (k === "Home") setIndex(0);
      else if (k === "End") setIndex(n - 1);
      else if (/^[1-9]$/.test(k)) setIndex(clampSlide(Number(k) - 1, n));
      else if (k === "Escape") exitRef.current.exit();
      else if (k === "f" || k === "F") {
        byKey.current = true;
        if (document.fullscreenElement) document.exitFullscreen?.().catch(() => (byKey.current = false));
        else document.documentElement.requestFullscreen?.().catch(() => (byKey.current = false));
      } else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [n]);

  const fade = `transition-opacity duration-500 ${idle ? "pointer-events-none opacity-0" : "opacity-100"}`;
  const btn = "flex size-12 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white hover:bg-white/20 disabled:opacity-30";
  const layer = (on) => `absolute inset-0 transition-opacity duration-150 ${on ? "opacity-100" : "pointer-events-none opacity-0"}`;

  return (
    <DeckCtx.Provider value={ctx}>
      <div className={`fixed inset-0 z-[200] flex items-center justify-center overflow-hidden bg-black ${idle ? "cursor-none" : ""}`}>
        {scale > 0 && (
          <div
            role="region"
            aria-roledescription="สไลด์"
            aria-label={`${slides[index].label} (${index + 1} / ${n})`}
            className="relative grid shrink-0 overflow-hidden text-white"
            style={{ width: W, height: H, transform: `scale(${scale})`, transformOrigin: "center", background: SLIDE_BG, gridTemplateRows: "120px minmax(0, 1fr) 6px" }}
          >
            <span className="pointer-events-none absolute -top-64 -left-48 size-[900px] rounded-full bg-[#ff5100]/25 blur-[160px]" aria-hidden="true" />
            <span className="pointer-events-none absolute -right-48 -bottom-72 size-[1000px] rounded-full bg-[#7c3aed]/25 blur-[180px]" aria-hidden="true" />

            {/* Row 1 — top bar (never re-mounts) */}
            <header className={`relative z-10 flex items-center justify-between gap-8 px-[72px] ${fade}`}>
              <div className="flex min-w-0 items-center gap-6">
                <StudioLogo size="md" />
                <span className="h-12 w-px bg-white/25" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="truncate text-[22px] font-bold">{title}</p>
                  <p className="truncate text-[17px] text-white/65">{subtitle}</p>
                </div>
              </div>
              <nav aria-label="สไลด์" className="flex gap-2 rounded-full border border-white/15 bg-white/5 p-1.5">
                {slides.map((s, i) => (
                  <button
                    key={s.key}
                    type="button"
                    onClick={() => go(i)}
                    aria-current={i === index ? "true" : undefined}
                    className={`rounded-full px-5 py-2 text-[17px] font-semibold ${i === index ? "bg-[#ff5100] text-white" : "text-white/70 hover:text-white"}`}
                  >
                    {s.label}
                  </button>
                ))}
              </nav>
              <div className="flex items-center gap-3">
                <span className="w-16 text-right text-[18px] font-semibold text-white/80 tabular-nums">
                  {index + 1} / {n}
                </span>
                <button type="button" onClick={() => go(index - 1)} disabled={index === 0} aria-label="สไลด์ก่อนหน้า" className={btn}>
                  <ChevronLeft className="size-6" aria-hidden="true" />
                </button>
                <button type="button" onClick={() => go(index + 1)} disabled={index === n - 1} aria-label="สไลด์ถัดไป" className={btn}>
                  <ChevronRight className="size-6" aria-hidden="true" />
                </button>
                <button type="button" onClick={exit} className="ml-2 inline-flex h-12 items-center gap-2 rounded-full border border-white/20 bg-white/10 px-5 text-[17px] font-semibold hover:bg-white/20">
                  <X className="size-5" aria-hidden="true" />
                  ออก (Esc)
                </button>
              </div>
            </header>

            {/* Row 2 — slides: all mounted, stacked, cross-faded; each fits by construction */}
            <main className="relative min-h-0 px-[96px] pt-[30px] pb-[52px]">
              <div className="relative h-full min-h-0">
                {nodes.map((node, i) => {
                  const variants = node && typeof node === "object" && !("$$typeof" in node) && !Array.isArray(node) ? node : null;
                  return variants ? (
                    Object.entries(variants).map(([mode, v]) => (
                      <section key={`${slides[i].key}:${mode}`} aria-hidden={!(i === index && mode === top)} className={layer(i === index && mode === top)}>
                        {v}
                      </section>
                    ))
                  ) : (
                    <section key={slides[i].key} aria-hidden={i !== index} className={layer(i === index)}>
                      {node}
                    </section>
                  );
                })}
              </div>
            </main>

            {/* Row 3 — progress */}
            <div className="relative bg-white/10" aria-hidden="true">
              <div className="h-full bg-[#ff5100] transition-[width] duration-300" style={{ width: `${((index + 1) / n) * 100}%` }} />
            </div>
          </div>
        )}
      </div>
    </DeckCtx.Provider>
  );
}
