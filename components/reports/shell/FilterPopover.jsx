"use client";

// "ตัวกรอง" (round 79, Work Plan Report v3): ONE button that opens every filter of
// the report — the same menus the shell's dropdowns take (lib/reports/common.js
// filterMenus), shown as groups of links. The badge counts the active filters.

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check, SlidersHorizontal } from "lucide-react";

export default function FilterPopover({ menus, titles }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const active = menus.filter((m) => m.active).length;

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
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex min-h-9 items-center gap-2 rounded-full border px-3.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-brand-500 ${
          active ? "border-[#ff7a33] bg-[#fff1e8] text-[#c2410c] dark:bg-brand-500/15 dark:text-brand-300" : "border-line bg-card text-fg hover:bg-card-inset"
        }`}
      >
        <SlidersHorizontal className="size-4" aria-hidden="true" />
        ตัวกรอง
        {active > 0 && <span className="rounded-full bg-[#ff5100] px-1.5 text-[11px] font-semibold text-white">{active}</span>}
      </button>
      {open && (
        <div className="absolute right-0 z-30 mt-1.5 flex w-[min(40rem,calc(100vw-2rem))] flex-wrap gap-4 rounded-[16px] border border-line bg-card p-3 shadow-xl">
          {menus.map((m, i) => (
            <section key={m.key} className="min-w-40 flex-1">
              <h3 className="mb-1 px-2 text-xs font-semibold text-fg-muted">{titles?.[i] ?? m.key}</h3>
              <ul className="max-h-64 overflow-y-auto">
                {m.options.map((o) => (
                  <li key={o.href}>
                    <Link
                      href={o.href}
                      scroll={false}
                      onClick={() => setOpen(false)}
                      aria-current={o.on ? "true" : undefined}
                      className={`flex items-center justify-between gap-2 rounded-[10px] px-2 py-1.5 text-sm hover:bg-card-inset ${o.on ? "font-semibold text-fg" : "text-fg-muted"}`}
                    >
                      <span className="truncate">{o.label}</span>
                      {o.on && <Check className="size-4 shrink-0 text-[#ff5100]" aria-hidden="true" />}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
