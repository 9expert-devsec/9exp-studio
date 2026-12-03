"use client";

// YouTube › ภาพรวม header actions (round 72; the page renders them for Manager /
// superadmin only, and every route they open re-checks on the server):
//   โหมดนำเสนอ  requests browser full screen (user gesture), then opens
//               /reports/present with the same filters.
//   Export ▾     PDF (dialog → /reports/print, the browser's "บันทึกเป็น PDF") ·
//               PNG (html-to-image, the report area at 2×, loaded on click) ·
//               CSV (/api/reports/export, UTF-8 with BOM) · copy the report link.
// All of them carry the page's filters (lib/reports/exportRules.js).

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronDown, Download, FileImage, FileSpreadsheet, FileText, Link2, Loader2, Maximize } from "lucide-react";
import { useCopy } from "@/components/ui/CopyButton";
import Modal from "@/components/ui/Modal";
import { toast } from "@/components/ui/Toast";
import { SECTIONS, csvHref, exportFileBase, pageCount, presentHref, printHref } from "@/lib/reports/exportRules";

export default function ReportActions({ p, rangeText, compareText, typeLabel }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pdf, setPdf] = useState(false);
  const [busy, setBusy] = useState("");
  const ref = useRef(null);
  const { state: copyState, copy } = useCopy();

  useEffect(() => {
    if (!open) return;
    const close = (e) => {
      if (e.type === "keydown" ? e.key === "Escape" : !ref.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const present = () => {
    document.documentElement.requestFullscreen?.().catch(() => {}); // refused → the layout still fills the window
    router.push(presentHref(p));
  };

  const png = async () => {
    setOpen(false);
    const el = document.getElementById("report-content");
    if (!el) return;
    setBusy("png");
    try {
      const { toPng } = await import("html-to-image");
      const bg = getComputedStyle(document.body).backgroundColor;
      const url = await toPng(el, { pixelRatio: 2, backgroundColor: bg, cacheBust: true, filter: (node) => !node.dataset?.exportSkip });
      const a = document.createElement("a");
      a.href = url;
      a.download = `${exportFileBase(p)}.png`;
      a.click();
      toast("บันทึกรูป PNG แล้ว");
    } catch {
      toast("บันทึกรูปไม่สำเร็จ ลองใหม่อีกครั้ง", { tone: "error" });
    } finally {
      setBusy("");
    }
  };

  const csv = () => {
    setOpen(false);
    const a = document.createElement("a");
    a.href = csvHref(p);
    a.download = `${exportFileBase(p)}.csv`;
    a.click();
  };

  const rows = [
    { key: "pdf", icon: FileText, tint: "bg-rose-500/12 text-rose-600 dark:text-rose-300", label: "PDF สำหรับส่งหัวหน้า", hint: "A4 หรือสไลด์ · เลือกส่วนที่ต้องการได้", run: () => (setOpen(false), setPdf(true)) },
    { key: "png", icon: FileImage, tint: "bg-sky-500/12 text-sky-600 dark:text-sky-300", label: "รูปภาพ PNG", hint: "บันทึกหน้านี้ตามที่เห็นบนจอ", run: png },
    { key: "csv", icon: FileSpreadsheet, tint: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300", label: "ข้อมูลดิบ (CSV)", hint: "ยอดรายวัน + รายคลิป ของช่วงนี้", run: csv },
    {
      key: "link",
      icon: copyState === "copied" ? Check : Link2,
      tint: "bg-indigo-500/12 text-indigo-600 dark:text-indigo-300",
      label: copyState === "copied" ? "คัดลอกแล้ว" : "คัดลอกลิงก์รายงาน",
      hint: "เปิดด้วยตัวกรองเดียวกัน (Manager เท่านั้น)",
      run: () => copy(window.location.href),
    },
  ];

  return (
    <>
      <button
        type="button"
        onClick={present}
        data-export-skip="1"
        className="inline-flex min-h-11 items-center gap-2 rounded-[14px] border border-line bg-card px-4 text-sm font-semibold text-fg hover:bg-card-inset focus-visible:outline-2 focus-visible:outline-brand-500"
      >
        <Maximize className="size-4" aria-hidden="true" />
        โหมดนำเสนอ
      </button>
      <div ref={ref} className="relative" data-export-skip="1">
        <button
          type="button"
          aria-expanded={open}
          aria-haspopup="menu"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex min-h-11 items-center gap-2 rounded-[14px] bg-[#ff5100] px-4 text-sm font-semibold text-white hover:bg-[#e64900] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
        >
          {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Download className="size-4" aria-hidden="true" />}
          Export
          <ChevronDown className="size-4" aria-hidden="true" />
        </button>
        {open && (
          <ul role="menu" className="absolute right-0 z-40 mt-2 w-80 rounded-[16px] border border-line bg-card p-1.5 shadow-xl">
            {rows.map((r) => (
              <li key={r.key} role="none">
                <button type="button" role="menuitem" onClick={r.run} className="flex w-full items-center gap-3 rounded-[12px] px-2.5 py-2.5 text-left hover:bg-card-inset">
                  <span className={`flex size-9 shrink-0 items-center justify-center rounded-[10px] ${r.tint}`}>
                    <r.icon className="size-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-fg">{r.label}</span>
                    <span className="block text-xs text-fg-muted">{r.hint}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <Modal
        open={pdf}
        onClose={() => setPdf(false)}
        title="Export รายงานเป็น PDF"
        description={`${rangeText}${p.compare ? ` · เทียบกับ ${compareText}` : " · ไม่เทียบช่วงก่อนหน้า"} · ${typeLabel}`}
        size="md"
        closeOnBackdrop
      >
        {pdf && <PdfForm p={p} onDone={() => setPdf(false)} />}
      </Modal>
    </>
  );
}

function PdfForm({ p, onDone }) {
  const [format, setFormat] = useState("a4");
  const [sections, setSections] = useState(SECTIONS.map((s) => s.key));
  const [light, setLight] = useState(true);
  const pages = pageCount(format, sections);
  const toggle = (k) => setSections((cur) => (cur.includes(k) ? cur.filter((x) => x !== k) : SECTIONS.map((s) => s.key).filter((x) => x === k || cur.includes(x))));

  const card = (on) => `flex flex-1 flex-col gap-2 rounded-[14px] border-2 p-3 text-left ${on ? "border-[#ff5100] bg-[#fff4ec] dark:bg-brand-500/10" : "border-line hover:bg-card-inset"}`;
  return (
    <div className="flex flex-col gap-5">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-xs font-semibold text-fg-muted">รูปแบบเอกสาร</legend>
        <div className="flex gap-3">
          <button type="button" aria-pressed={format === "a4"} onClick={() => setFormat("a4")} className={card(format === "a4")}>
            <span className="flex h-16 items-center justify-center rounded-[8px] bg-card-inset" aria-hidden="true">
              <span className="flex h-14 w-10 flex-col gap-1 rounded-[3px] border border-line bg-card p-1">
                <span className="h-1 rounded bg-fg-muted/40" />
                <span className="h-3 rounded bg-[#ff5100]/40" />
                <span className="h-1 rounded bg-fg-muted/30" />
                <span className="h-3 rounded bg-fg-muted/20" />
              </span>
            </span>
            <span className="text-sm font-semibold text-fg">รายงานเต็ม</span>
            <span className="text-xs text-fg-muted">A4 แนวตั้ง · หลายหน้า</span>
          </button>
          <button type="button" aria-pressed={format === "slides"} onClick={() => setFormat("slides")} className={card(format === "slides")}>
            <span className="flex h-16 items-center justify-center rounded-[8px] bg-card-inset" aria-hidden="true">
              <span className="flex h-9 w-16 items-end gap-0.5 rounded-[3px] bg-[#0b1d33] p-1">
                <span className="h-2 w-2 rounded-sm bg-[#ff6b00]" />
                <span className="h-4 w-2 rounded-sm bg-[#ff6b00]" />
                <span className="h-3 w-2 rounded-sm bg-[#8b5cf6]" />
                <span className="h-5 w-2 rounded-sm bg-[#ff6b00]" />
              </span>
            </span>
            <span className="text-sm font-semibold text-fg">สไลด์นำเสนอ</span>
            <span className="text-xs text-fg-muted">16:9 · 1 ส่วนต่อหน้า</span>
          </button>
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-xs font-semibold text-fg-muted">เลือกส่วนที่จะใส่</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {SECTIONS.map((s) => (
            <label key={s.key} className="flex items-start gap-2.5 rounded-[12px] border border-line p-2.5">
              <input type="checkbox" checked={sections.includes(s.key)} onChange={() => toggle(s.key)} className="mt-0.5 size-4 accent-[#ff5100]" />
              <span>
                <span className="block text-sm font-semibold text-fg">{s.label}</span>
                <span className="block text-xs text-fg-muted">{s.hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <button type="button" role="switch" aria-checked={light} onClick={() => setLight((v) => !v)} className="flex items-center justify-between gap-3 rounded-[12px] border border-line px-3 py-2.5 text-sm text-fg">
        <span className="text-left">
          พิมพ์แบบพื้นสว่าง
          <span className="block text-xs text-fg-muted">{format === "slides" ? "ปิดไว้ = สไลด์พื้นมืดแบบโหมดนำเสนอ" : "ปิดไว้ = พื้นมืด (เปิด “กราฟิกพื้นหลัง” ตอนพิมพ์)"}</span>
        </span>
        <span className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full ${light ? "bg-[#ff5100]" : "bg-track"}`} aria-hidden="true">
          <span className={`size-4 rounded-full bg-white shadow transition-transform ${light ? "translate-x-4.5" : "translate-x-0.5"}`} />
        </span>
      </button>

      <div className="flex justify-end gap-2">
        <button type="button" onClick={onDone} className="min-h-10 rounded-[12px] border border-line px-4 text-sm font-semibold text-fg hover:bg-card-inset">
          ยกเลิก
        </button>
        <button
          type="button"
          disabled={!sections.length}
          onClick={() => {
            window.open(printHref(p, { format, sections, light }), "_blank", "noopener");
            onDone();
          }}
          className="inline-flex min-h-10 items-center gap-2 rounded-[12px] bg-[#ff5100] px-4 text-sm font-semibold text-white hover:bg-[#e64900] disabled:opacity-50"
        >
          <Download className="size-4" aria-hidden="true" />
          ดาวน์โหลด PDF · {pages} หน้า
        </button>
      </div>
    </div>
  );
}
