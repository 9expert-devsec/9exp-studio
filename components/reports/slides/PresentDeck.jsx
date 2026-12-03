"use client";

// Present mode shell (round 72). The slides (server-rendered, passed in as nodes)
// are laid out at 1920×1080 and scaled to fit the window keeping 16:9 (letterbox),
// so a projector, a TV and a laptop show the same thing. Always dark.
// Keys: ← → / PageUp PageDown / Space navigate · Home / End · 1–9 jump ·
// F full screen · Esc exits to the report with the same filters. The top bar and
// the cursor fade after 3 s without mouse movement. The slide index is mirrored to
// ?s= (history.replaceState — no refetch) so switching the Top 10 mode keeps it.

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import StudioLogo from "@/components/brand/StudioLogo";

const W = 1920;
const H = 1080;
const IDLE_MS = 3000;
// Same gradient as components/reports/slides/Slides.jsx SLIDE_BG (kept here so the client bundle doesn't pull the slides in).
const SLIDE_BG = "linear-gradient(135deg, #061826 0%, #0b1d33 50%, #1a1240 100%)";

export default function PresentDeck({ slides, nodes, initial = 0, exitHref, title, subtitle }) {
  const router = useRouter();
  const n = slides.length;
  const [index, setIndex] = useState(() => Math.min(Math.max(0, initial), n - 1));
  const [scale, setScale] = useState(0);
  const [idle, setIdle] = useState(false);
  const timer = useRef(null);
  const leaving = useRef(false);
  const byKey = useRef(false);

  const exit = useCallback(() => {
    if (leaving.current) return;
    leaving.current = true;
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    router.push(exitHref);
  }, [exitHref, router]);

  const go = useCallback((i) => setIndex(() => Math.min(Math.max(0, i), n - 1)), [n]);

  // Fit 1920×1080 into the window.
  useEffect(() => {
    const fit = () => setScale(Math.min(window.innerWidth / W, window.innerHeight / H));
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  // ?s= mirrors the slide (no navigation).
  useEffect(() => {
    const url = new URL(window.location.href);
    if (index) url.searchParams.set("s", String(index));
    else url.searchParams.delete("s");
    window.history.replaceState(window.history.state, "", url);
  }, [index]);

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

  // Esc while in full screen is taken by the browser (it leaves full screen and the
  // key never arrives): treat leaving full screen that WASN'T our F toggle as Esc.
  useEffect(() => {
    const onFs = () => {
      if (!document.fullscreenElement && !byKey.current) exit();
      byKey.current = false;
    };
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, [exit]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key;
      if (["ArrowRight", "PageDown", " ", "Spacebar"].includes(k)) go(index + 1);
      else if (["ArrowLeft", "PageUp"].includes(k)) go(index - 1);
      else if (k === "Home") go(0);
      else if (k === "End") go(n - 1);
      else if (/^[1-9]$/.test(k)) go(Number(k) - 1);
      else if (k === "Escape") exit();
      else if (k === "f" || k === "F") {
        byKey.current = true;
        if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
        else document.documentElement.requestFullscreen?.().catch(() => (byKey.current = false));
      } else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, n, go, exit]);

  const fade = `transition-opacity duration-500 ${idle ? "pointer-events-none opacity-0" : "opacity-100"}`;
  const btn = "flex size-12 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white hover:bg-white/20 disabled:opacity-30";

  return (
    <div className={`fixed inset-0 z-[200] flex items-center justify-center overflow-hidden bg-black ${idle ? "cursor-none" : ""}`}>
      {scale > 0 && (
        <div
          role="region"
          aria-roledescription="สไลด์"
          aria-label={`${slides[index].label} (${index + 1} / ${n})`}
          className="relative shrink-0 overflow-hidden text-white"
          style={{ width: W, height: H, transform: `scale(${scale})`, transformOrigin: "center", background: SLIDE_BG }}
        >
          <span className="pointer-events-none absolute -top-64 -left-48 size-[900px] rounded-full bg-[#ff5100]/25 blur-[160px]" aria-hidden="true" />
          <span className="pointer-events-none absolute -right-48 -bottom-72 size-[1000px] rounded-full bg-[#7c3aed]/25 blur-[180px]" aria-hidden="true" />

          {/* Top bar */}
          <header className={`absolute inset-x-0 top-0 z-10 flex h-[120px] items-center justify-between gap-8 px-[72px] ${fade}`}>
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

          {/* Slide */}
          <main className="absolute inset-x-[96px] top-[150px] bottom-[64px]">{nodes[index]}</main>

          {/* Progress */}
          <div className="absolute inset-x-0 bottom-0 h-1.5 bg-white/10" aria-hidden="true">
            <div className="h-full bg-[#ff5100] transition-[width] duration-300" style={{ width: `${((index + 1) / n) * 100}%` }} />
          </div>
        </div>
      )}
    </div>
  );
}
