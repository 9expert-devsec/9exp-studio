// Round 97 — Archive mode UI bits (lib/archive/scope.js): the "Archive" badge shown
// wherever archive items appear next to live ones (Content Library, Search,
// Related Assets picker, Folder ID tab), the "AppSheet <code>" legacy badge (D8),
// the read-only banner, and the "Archive" switch of Post / Article Management.
// No client hooks — usable from server and client components alike.

import { Archive, ArchiveArrowUp } from "lucide-react";
import { ARCHIVE_BANNER } from "@/lib/archive/scope";

/** Small neutral chip "Archive". */
export function ArchiveBadge({ className = "" }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full border border-line bg-card-inset px-2 py-0.5 text-caption font-semibold text-fg-muted ${className}`}>
      <Archive className="size-3" aria-hidden="true" />
      Archive
    </span>
  );
}

/** "AppSheet 2401-006Y" (D8) — the item's original AppSheet code. */
export function LegacyBadge({ text, className = "" }) {
  if (!text) return null;
  return (
    <span className={`inline-flex shrink-0 items-center rounded-full border border-line bg-card-inset px-2 py-0.5 font-mono text-caption font-semibold text-fg-muted ${className}`}>
      {text}
    </span>
  );
}

/** Slim read-only banner for archive Task Detail / project / content pages. */
export function ArchiveBanner({ className = "" }) {
  return (
    <p role="note" className={`flex items-center gap-2 rounded-[12px] border border-line bg-card-inset px-3 py-2 text-xs text-fg-muted ${className}`}>
      <Archive className="size-3.5 shrink-0" aria-hidden="true" />
      {ARCHIVE_BANNER}
    </p>
  );
}

/**
 * The "Archive" switch (Post / Article Management): off = live items only (the
 * default); on = ONLY archive items. `pillClass` / `onClass` / `idleClass` come from
 * the host toolbar so it matches its other pills.
 */
export function ArchiveToggle({ on, onToggle, pillClass, onClass, idleClass }) {
  const Icon = on ? ArchiveArrowUp : Archive;
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onToggle}
      title={on ? "กำลังแสดงเฉพาะข้อมูล Archive — กดเพื่อกลับไปงานปัจจุบัน" : "แสดงเฉพาะข้อมูล Archive จาก AppSheet"}
      className={`${pillClass} ${on ? onClass : idleClass} focus-visible:outline-2 focus-visible:outline-brand-500`}
    >
      <Icon className="size-4" aria-hidden="true" />
      Archive
    </button>
  );
}
