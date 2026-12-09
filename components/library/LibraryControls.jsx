"use client";

// Content Library client controls (round 69). The URL is the only state: these
// only WRITE it (router.push / replace of an href built on the server), never
// keep a useState copy of a filter.
//   LibrarySearch  debounced search input (uncontrolled, defaultValue from the URL)
//   FilterMenu     a dropdown chip whose options are hrefs
//   CopyPathButton the small outlined "คัดลอก" with visible "คัดลอกแล้ว" feedback

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Check, ChevronDown, LayoutGrid, Loader2, Rows3, Search } from "lucide-react";
import { COPIED_TEXT, CopyLive, useCopy } from "@/components/ui/CopyButton";

/** `hrefFor` can't cross the server boundary, so the server passes the base query without q. Round 70: reused by the Review Queue (`path`). */
export function LibrarySearch({ q, baseQuery, path = "/library", placeholder = "ค้นหาชื่องาน, Folder ID, หลักสูตร, คำสำคัญ…", label = "ค้นหาผลงาน" }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const onChange = (e) => {
    const v = e.target.value.trim();
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const sp = new URLSearchParams(baseQuery.replace(/^\?/, ""));
      if (v) sp.set("q", v);
      else sp.delete("q");
      const s = sp.toString();
      startTransition(() => router.replace(`${path}${s ? `?${s}` : ""}`, { scroll: false }));
    }, 300);
  };
  return (
    <label className="relative block min-w-0 flex-1">
      <span className="sr-only">{label}</span>
      <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-fg-muted" aria-hidden="true" />
      <input
        type="search"
        defaultValue={q}
        onChange={onChange}
        placeholder={placeholder}
        className="min-h-11 w-full rounded-[14px] border border-line bg-card pr-10 pl-10 text-input text-fg outline-none placeholder:text-fg-muted focus:border-brand-500 focus:ring-1 focus:ring-brand-500"
      />
      {pending && <Loader2 className="absolute top-1/2 right-3.5 size-4 -translate-y-1/2 animate-spin text-fg-muted" aria-label="กำลังค้นหา" />}
    </label>
  );
}

/**
 * @param {{ label: string, active: boolean, options: { label: string, href: string, on: boolean }[] }} props
 */
export function FilterMenu({ label, active, options }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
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

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen((o) => !o)}
        className={`inline-flex min-h-9 max-w-56 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-brand-500 ${
          active ? "border-[#ff7a33] bg-[#fff1e8] text-[#c2410c] dark:bg-brand-500/15 dark:text-brand-300" : "border-line bg-card text-fg hover:bg-card-inset"
        }`}
      >
        <span className="truncate">{label}</span>
        <ChevronDown className="size-3.5 shrink-0" aria-hidden="true" />
      </button>
      {/* Round 89: below md the options open as a bottom sheet over a dimmed page
          (fixed, so a scrolling chip row never clips it). */}
      {open && <span aria-hidden="true" onClick={() => setOpen(false)} className="fixed inset-0 z-40 bg-black/50 md:hidden" />}
      {open && (
        <ul
          aria-label={label}
          className="fixed inset-x-0 bottom-0 z-50 max-h-[70dvh] overflow-y-auto rounded-t-[24px] border-t border-line bg-card p-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] shadow-xl md:absolute md:inset-x-auto md:bottom-auto md:right-0 md:z-30 md:mt-1.5 md:max-h-72 md:w-64 md:rounded-[14px] md:border md:p-1"
        >
          {options.map((o) => (
            <li key={o.href}>
              <Link
                href={o.href}
                scroll={false}
                onClick={() => setOpen(false)}
                aria-current={o.on ? "true" : undefined}
                className={`flex min-h-11 items-center justify-between gap-2 rounded-[10px] px-3 py-2 text-sm hover:bg-card-inset md:min-h-0 ${o.on ? "font-semibold text-fg" : "text-fg-muted"}`}
              >
                <span className="truncate">{o.label}</span>
                {o.on && <Check className="size-4 shrink-0 text-[#ff5100]" aria-hidden="true" />}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function CopyPathButton({ value, className = "" }) {
  const { state, copy } = useCopy();
  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          copy(value);
        }}
        className={`relative z-10 inline-flex shrink-0 items-center gap-1 rounded-[8px] border px-2 py-0.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-brand-500 ${
          state === "copied" ? "border-success/50 text-success" : state === "failed" ? "border-danger/50 text-danger" : "border-line text-fg hover:bg-card-inset"
        } ${className}`}
      >
        {state === "copied" && <Check className="size-3" aria-hidden="true" />}
        {state === "copied" ? COPIED_TEXT : state === "failed" ? "คัดลอกไม่สำเร็จ" : "คัดลอก"}
      </button>
      <CopyLive state={state} />
    </>
  );
}

/** Round 89: the list / grid icon toggle beside the H1 below lg (the view lives in the URL). */
export function LibraryViewToggle() {
  const sp = useSearchParams();
  const view = sp.get("view") === "grid" ? "grid" : "table";
  const to = (v) => {
    const next = new URLSearchParams(sp.toString());
    if (v === "grid") next.set("view", "grid");
    else next.delete("view");
    const s = next.toString();
    return `/library${s ? `?${s}` : ""}`;
  };
  const seg = (on) =>
    `inline-flex size-9 items-center justify-center rounded-[9px] transition-colors focus-visible:outline-2 focus-visible:outline-brand-500 ${on ? "bg-card text-fg shadow-sm" : "text-fg-muted"}`;
  return (
    <nav aria-label="มุมมอง" className="inline-flex gap-0.5 rounded-[12px] bg-track p-1 lg:hidden">
      <Link href={to("table")} scroll={false} aria-label="ตาราง" aria-current={view === "table" ? "true" : undefined} className={seg(view === "table")}>
        <Rows3 className="size-4" aria-hidden="true" />
      </Link>
      <Link href={to("grid")} scroll={false} aria-label="กริด" aria-current={view === "grid" ? "true" : undefined} className={seg(view === "grid")}>
        <LayoutGrid className="size-4" aria-hidden="true" />
      </Link>
    </nav>
  );
}
