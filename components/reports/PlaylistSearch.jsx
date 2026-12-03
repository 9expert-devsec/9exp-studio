"use client";

// Playlist tab search + sort (round 68). The URL is the state (?q= &sort=), read by
// the server; this only writes it. The input is uncontrolled (defaultValue from the
// URL) and debounced, so typing never fights a re-render.

import { useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Search } from "lucide-react";
import { PLAYLIST_SORTS, queryString } from "@/lib/reports/playlistView";

export default function PlaylistSearch({ base, keep, q, sort, count }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  const go = (patch, replace = false) =>
    startTransition(() => {
      const url = `${base}${queryString({ ...keep, q, sort: sort === "views" ? "" : sort, ...patch })}`;
      if (replace) router.replace(url, { scroll: false });
      else router.push(url, { scroll: false });
    });

  const onInput = (e) => {
    const value = e.target.value;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => go({ q: value.trim() }, true), 300);
  };

  return (
    <div className="flex flex-col gap-3">
      <label className="relative block">
        <span className="sr-only">ค้นหา playlist หรือชื่อคลิป</span>
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-muted" aria-hidden="true" />
        <input
          type="search"
          defaultValue={q}
          onChange={onInput}
          placeholder="ค้นหา playlist หรือชื่อคลิป…"
          className="min-h-10 w-full rounded-[12px] border border-line bg-card-inset pr-9 pl-9 text-sm text-fg outline-none placeholder:text-fg-muted focus:border-brand-500 focus:ring-1 focus:ring-brand-500"
        />
        {pending && <Loader2 className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-fg-muted" aria-label="กำลังค้นหา" />}
      </label>
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="text-fg-muted" aria-live="polite">
          {count.toLocaleString("en-US")} playlist
        </span>
        <label className="flex items-center gap-1.5 text-fg-muted">
          <span className="sr-only">เรียงตาม</span>
          <select
            value={sort}
            onChange={(e) => go({ sort: e.target.value === "views" ? "" : e.target.value })}
            className="min-h-8 rounded-[10px] border border-line bg-card px-2 text-sm text-fg outline-none focus:border-brand-500"
          >
            {PLAYLIST_SORTS.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
      </div>
    </div>
  );
}
