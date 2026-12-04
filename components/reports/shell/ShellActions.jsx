"use client";

// Report shell actions (round 78), the round-72 pattern for every Studio report:
//   โหมดนำเสนอ  full screen (user gesture) on #report-content — the report itself,
//               without the sidebar; Esc (the browser's) returns.
//   Export ▾     รูปภาพ PNG (lib/reports/capture.js, the same capture as YouTube) ·
//               ข้อมูลตาราง (CSV, UTF-8 with BOM — the report's own table rows,
//               toCsv from lib/reports/exportRules.js) · คัดลอกลิงก์รายงาน.
// exportData: { file, columns: string[], rows: object[] } (null → no CSV row).

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Download, FileImage, FileSpreadsheet, Link2, Loader2, Maximize } from "lucide-react";
import { useCopy } from "@/components/ui/CopyButton";
import { toast } from "@/components/ui/Toast";
import { saveElementPng } from "@/lib/reports/capture";
import { toCsv } from "@/lib/reports/exportRules";

export default function ShellActions({ name, exportData }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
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

  const fileBase = exportData?.file ?? name.toLowerCase().replace(/\s+/g, "-");

  const present = () => {
    const el = document.getElementById("report-content");
    el?.requestFullscreen?.().catch(() => toast("เบราว์เซอร์ไม่อนุญาตโหมดเต็มจอ", { tone: "error" }));
  };

  const png = async () => {
    setOpen(false);
    setBusy(true);
    try {
      if (await saveElementPng(document.getElementById("report-content"), fileBase)) toast("บันทึกรูป PNG แล้ว");
    } catch {
      toast("บันทึกรูปไม่สำเร็จ ลองใหม่อีกครั้ง", { tone: "error" });
    } finally {
      setBusy(false);
    }
  };

  const csv = () => {
    setOpen(false);
    const blob = new Blob([toCsv(exportData.rows, exportData.columns)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${fileBase}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const rows = [
    { key: "png", icon: FileImage, tint: "bg-sky-500/12 text-sky-600 dark:text-sky-300", label: "รูปภาพ PNG", hint: "บันทึกรายงานนี้ตามที่เห็นบนจอ", run: png },
    ...(exportData
      ? [{ key: "csv", icon: FileSpreadsheet, tint: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300", label: "ข้อมูลตาราง (CSV)", hint: "แถวในตารางของช่วงและตัวกรองนี้", run: csv }]
      : []),
    {
      key: "link",
      icon: copyState === "copied" ? Check : Link2,
      tint: "bg-indigo-500/12 text-indigo-600 dark:text-indigo-300",
      label: copyState === "copied" ? "คัดลอกแล้ว" : "คัดลอกลิงก์รายงาน",
      hint: "เปิดด้วยช่วงเวลาและตัวกรองเดียวกัน",
      run: () => copy(window.location.href),
    },
  ];

  return (
    <>
      <button
        type="button"
        onClick={present}
        className="inline-flex min-h-11 items-center gap-2 rounded-[14px] border border-line bg-card px-4 text-sm font-semibold text-fg hover:bg-card-inset focus-visible:outline-2 focus-visible:outline-brand-500"
      >
        <Maximize className="size-4" aria-hidden="true" />
        โหมดนำเสนอ
      </button>
      <div ref={ref} className="relative">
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
          <ul role="menu" className="absolute right-0 z-40 mt-2 w-72 rounded-[16px] border border-line bg-card p-1.5 shadow-xl">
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
    </>
  );
}
