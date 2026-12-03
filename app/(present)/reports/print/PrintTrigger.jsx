"use client";

// Print trigger (round 72): sets the document title (= the suggested PDF file name),
// waits for fonts, every image and the charts to be ready, then opens the browser's
// print dialog — the user picks "บันทึกเป็น PDF". The toolbar is screen-only.

import { useEffect, useState } from "react";
import Link from "next/link";
import { Loader2, Printer } from "lucide-react";

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function ready() {
  await document.fonts?.ready;
  const imgs = [...document.images];
  await Promise.all(imgs.map((img) => (img.complete ? null : new Promise((r) => { img.addEventListener("load", r, { once: true }); img.addEventListener("error", r, { once: true }); }))));
  // Charts (recharts) measure their container after mount: give them two frames and a beat.
  await nextFrame();
  await nextFrame();
  await sleep(500);
}

export default function PrintTrigger({ title, backHref, pages }) {
  const [state, setState] = useState("loading");
  useEffect(() => {
    document.title = title;
    let cancelled = false;
    ready().then(() => {
      if (cancelled) return;
      setState("ready");
      window.print();
    });
    return () => {
      cancelled = true;
    };
  }, [title]);

  return (
    <div data-print-toolbar className="sticky top-0 z-50 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3 text-sm text-slate-700 print:hidden">
      <span className="flex items-center gap-2">
        {state === "loading" ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Printer className="size-4" aria-hidden="true" />}
        {state === "loading" ? "กำลังเตรียมเอกสาร… (รอรูปและกราฟโหลดครบ)" : `พร้อมพิมพ์ · ${pages} หน้า — เลือก “บันทึกเป็น PDF” ในหน้าต่างพิมพ์ และเปิด “กราฟิกพื้นหลัง”`}
      </span>
      <span className="flex gap-2">
        <button type="button" onClick={() => window.print()} disabled={state === "loading"} className="rounded-lg bg-[#ff5100] px-3 py-1.5 font-semibold text-white disabled:opacity-50">
          พิมพ์ / บันทึก PDF
        </button>
        <Link href={backHref} className="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold">
          กลับไปที่รายงาน
        </Link>
      </span>
    </div>
  );
}
