"use client";

// Global Search — command palette (round 82, Figma 553:427 empty · 553:719 results).
// Replaces the header's disabled Search icon button.
//
//   trigger     header pill "ค้นหา..." + "Ctrl K" / "⌘K" chip; Ctrl+K / ⌘K anywhere
//   palette     native <dialog> (showModal: focus trap, Esc, overlay; focus returns to
//               the trigger) near the top, ~680 px, body scrolls inside
//   empty       เปิดล่าสุด (server-side, per user: /api/search?mode=recents) + คำสั่งลัด
//   results     one debounced request per typing burst (/api/search, stale ones
//               aborted): tabs with counts, groups of ≤ 3 on ทั้งหมด, "ดูทั้งหมด n →"
//   tokens      @person · #type · status:<name> → chips in the input (Backspace on an
//               empty input removes the last one); suggestions while typing them
//   keys        ↑/↓ move the ONE active row across groups · Enter opens · Tab /
//               Shift+Tab cycle tabs · Esc closes
//   shortcuts   N (new task → เลือก Content) · P (new project) · G then R (Review
//               Queue) — only while the palette is closed, no dialog is open and focus
//               is not in a field
// Months / years come from the server (lib/projects/format.js: English, ค.ศ.).

import { ArchiveBadge } from "@/components/archive/ArchiveBits";
import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { Archive, ArrowLeft, BookOpen, CornerDownLeft, Eye, FileText, Folder, Loader2, Moon, Plus, Search, SquareCheck, Sun, X } from "lucide-react";
import TypeCapsule from "@/components/tasks/TypeCapsule";
import { toggleTheme } from "@/components/shell/ThemeToggle";
import { typeCapsule } from "@/lib/tasks/typeStyles";
import { DEBOUNCE_MS, GROUPS, STATUS_NAMES, TAB_ORDER, TYPE_TOKENS, highlightParts, pendingToken, tabLabel } from "@/lib/search/rules";

// ── platform / theme (client-only facts; the server render shows "Ctrl K" / dark) ──
const noSub = () => () => {};
const isMac = () => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
const useIsMac = () => useSyncExternalStore(noSub, isMac, () => false);
const themeSub = (cb) => {
  window.addEventListener("themechange", cb);
  return () => window.removeEventListener("themechange", cb);
};
const useIsDark = () => useSyncExternalStore(themeSub, () => document.documentElement.classList.contains("dark"), () => true);

const inField = (el) => !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
const anyDialogOpen = () => !!document.querySelector("dialog[open]");

const Key = ({ children, className = "" }) => (
  <kbd className={`inline-flex min-w-6 items-center justify-center gap-0.5 rounded-[6px] border border-line bg-card px-1.5 py-0.5 font-sans text-[11px] font-medium text-fg-muted ${className}`}>{children}</kbd>
);

function Highlight({ text, q }) {
  return highlightParts(text, q).map((p, i) => (p.hit ? <strong key={i} className="font-bold">{p.text}</strong> : <span key={i}>{p.text}</span>));
}

/** The row's icon tile. */
function Tile({ row }) {
  const base = "flex size-9 shrink-0 items-center justify-center rounded-[10px]";
  if (row.kind === "task") return <span className={`${base} ${typeCapsule(row.type)}`}><SquareCheck className="size-[18px]" aria-hidden="true" /></span>;
  if (row.kind === "library") return <span className={`${base} bg-[var(--tt-graphic-bg)] text-[var(--tt-graphic-fg)]`}><Archive className="size-[18px]" aria-hidden="true" /></span>;
  if (row.kind === "course") return <span className={`${base} bg-info/12 text-info`}><BookOpen className="size-[18px]" aria-hidden="true" /></span>;
  if (row.kind === "command") {
    const Icon = row.icon;
    return <span className={`${base} ${row.tint ?? "bg-card-inset text-fg-muted"}`}><Icon className="size-[18px]" aria-hidden="true" /></span>;
  }
  if (row.kind === "suggest") return <span className={`${base} bg-card-inset text-fg-muted text-sm font-semibold`}>{row.mark}</span>;
  const Icon = row.kind === "project" ? Folder : FileText;
  return <span className={`${base} border border-line bg-card-inset text-fg-muted`}><Icon className="size-[18px]" aria-hidden="true" /></span>;
}

export default function GlobalSearch() {
  const router = useRouter();
  const mac = useIsMac();
  const dark = useIsDark();
  const uid = useId();
  const listId = `${uid}-list`;
  const dialogRef = useRef(null);
  const inputRef = useRef(null);
  const triggerRef = useRef(null);
  const iconTriggerRef = useRef(null);

  const [open, setOpen] = useState(false);
  const [step, setStep] = useState("search"); // search | content
  const [text, setText] = useState("");
  const [chips, setChips] = useState([]); // [{ kind: person|type|status, value, label }]
  const [tab, setTab] = useState("all");
  const [results, setResults] = useState(null); // { key, counts, groups }
  const [recents, setRecents] = useState([]);
  const [contentRows, setContentRows] = useState([]);
  const [people, setPeople] = useState([]);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);

  const pending = step === "search" ? pendingToken(text) : null;
  const query = (pending ? text.slice(0, pending.start) : text).trim();
  const searching = step === "search" && !pending && (query.length > 0 || chips.length > 0);

  // ── open / close ──
  const openPalette = useCallback((nextStep = "search") => {
    setStep(nextStep);
    setText("");
    setChips([]);
    setTab("all");
    setResults(null);
    setActive(0);
    setOpen(true);
  }, []);
  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      inputRef.current?.focus();
    } else if (!open && d.open) d.close();
  }, [open]);

  // ── global keys: Ctrl/⌘+K always; N · P · G R only when nothing else is going on ──
  useEffect(() => {
    let gAt = 0;
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (open) close();
        else openPalette();
        return;
      }
      if (open || e.ctrlKey || e.metaKey || e.altKey || e.repeat || anyDialogOpen() || inField(document.activeElement)) return;
      const k = e.key.toLowerCase();
      if (k === "g") {
        gAt = Date.now();
        return;
      }
      if (k === "r" && Date.now() - gAt < 1000) {
        gAt = 0;
        e.preventDefault();
        router.push("/review-queue");
      } else if (k === "n") {
        e.preventDefault();
        openPalette("content");
      } else if (k === "p") {
        e.preventDefault();
        router.push("/projects/new");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, close, openPalette, router]);

  // ── data: recents on open; search / content / people while typing (debounced, abortable) ──
  useEffect(() => {
    if (!open) return;
    const ctl = new AbortController();
    fetch("/api/search?mode=recents", { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => j?.ok && setRecents(j.recents))
      .catch(() => {});
    return () => ctl.abort();
  }, [open]);

  const chipKey = chips.map((c) => `${c.kind}:${c.value}`).join("|");
  useEffect(() => {
    if (!open) return;
    const ctl = new AbortController();
    let url = null;
    if (step === "content") url = `/api/search?mode=content&q=${encodeURIComponent(text.trim())}`;
    else if (pending?.kind === "person") url = `/api/search?mode=people&q=${encodeURIComponent(pending.text)}`;
    else if (searching) {
      const sp = new URLSearchParams({ q: query, tab });
      for (const c of chips) sp.set(c.kind, c.value);
      url = `/api/search?${sp}`;
    }
    if (!url) return;
    const t = setTimeout(() => {
      setLoading(true);
      fetch(url, { signal: ctl.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          if (!j?.ok) return;
          if (step === "content") setContentRows(j.rows);
          else if (j.people) setPeople(j.people);
          else setResults({ key: `${query}|${chipKey}|${tab}`, counts: j.counts, groups: j.groups });
        })
        .catch(() => {})
        .finally(() => !ctl.signal.aborted && setLoading(false));
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chips are covered by chipKey
  }, [open, step, text, query, tab, chipKey, searching, pending?.kind, pending?.text]);

  // ── tokens ──
  const addChip = (chip) => {
    setChips((cur) => [...cur.filter((c) => c.kind !== chip.kind), chip]);
    setText((t) => (pending ? t.slice(0, pending.start) : t));
    setActive(0);
    inputRef.current?.focus();
  };

  // ── the rows (flat, in display order) ──
  const commands = useMemo(
    () => [
      { kind: "command", id: "new-task", title: "สร้าง Task ใหม่", icon: Plus, tint: "bg-brand-500/12 text-brand-500", keys: ["N"], run: () => (setStep("content"), setText(""), setActive(0)) },
      { kind: "command", id: "new-project", title: "สร้างโปรเจกต์", icon: Plus, tint: "bg-brand-500/12 text-brand-500", keys: ["P"], href: "/projects/new" },
      { kind: "command", id: "review", title: "ไปที่ Review Queue", icon: Eye, keys: ["G", "R"], href: "/review-queue" },
      { kind: "command", id: "theme", title: "สลับธีม สว่าง / มืด", icon: dark ? Sun : Moon, run: () => toggleTheme() },
    ],
    [dark]
  );

  let sections = [];
  if (step === "content") {
    sections = [{ key: "content", label: "เลือก Content ที่จะเพิ่ม Task", rows: contentRows }];
  } else if (pending) {
    const t = pending.text.toLowerCase();
    const rows =
      pending.kind === "person"
        ? people.map((p) => ({ kind: "suggest", id: `p-${p.id}`, mark: "@", title: p.name, subtitle: "คน · งานที่เป็นผู้รับผิดชอบ", chip: { kind: "person", value: p.id, label: `@${p.name}` } }))
        : pending.kind === "type"
          ? TYPE_TOKENS.filter((x) => x.label.toLowerCase().startsWith(t) || x.key.startsWith(t)).map((x) => ({ kind: "suggest", id: `t-${x.key}`, mark: "#", title: x.label, subtitle: "ประเภทงาน", chip: { kind: "type", value: x.key, label: `#${x.label}` } }))
          : STATUS_NAMES.filter((x) => x.toLowerCase().includes(t)).map((x) => ({ kind: "suggest", id: `s-${x}`, mark: "S", title: x, subtitle: "สถานะ", chip: { kind: "status", value: x, label: `status:${x}` } }));
    sections = [{ key: "suggest", label: pending.kind === "person" ? "เลือกคน" : pending.kind === "type" ? "ประเภทงาน" : "สถานะ", rows }];
  } else if (searching) {
    const g = results?.groups ?? {};
    sections =
      tab === "all"
        ? GROUPS.filter((x) => (g[x.key] ?? []).length).map((x) => ({ key: x.key, label: x.label, rows: g[x.key], more: (results?.counts?.[x.key] ?? 0) > g[x.key].length ? results.counts[x.key] : 0 }))
        : [{ key: tab, label: GROUPS.find((x) => x.key === tab)?.label, rows: g[tab] ?? [] }];
  } else {
    sections = [...(recents.length ? [{ key: "recents", label: "เปิดล่าสุด", rows: recents }] : []), { key: "commands", label: "คำสั่งลัด", rows: commands }];
  }
  const flat = sections.flatMap((s) => s.rows);
  const activeIndex = Math.min(active, Math.max(0, flat.length - 1));
  const optionId = (i) => `${uid}-opt-${i}`;

  // Keep the active row in view.
  useEffect(() => {
    if (!open) return;
    document.getElementById(optionId(activeIndex))?.scrollIntoView({ block: "nearest" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex, open]);

  const runRow = (row) => {
    if (!row) return;
    if (row.kind === "suggest") return addChip(row.chip);
    if (row.run) {
      row.run();
      if (row.id === "theme") close();
      return;
    }
    if (row.href) {
      close();
      router.push(row.href);
    }
  };

  const counts = results?.counts ?? {};
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const tabs = TAB_ORDER.filter((k) => k === "all" || (counts[k] ?? 0) > 0);

  const onKeyDown = (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => (flat.length ? (Math.min(i, flat.length - 1) + 1) % flat.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => (flat.length ? (Math.min(i, flat.length - 1) - 1 + flat.length) % flat.length : 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      runRow(flat[activeIndex]);
    } else if (e.key === "Tab") {
      e.preventDefault();
      if (searching && tabs.length > 1) {
        const i = tabs.indexOf(tab);
        setTab(tabs[(i + (e.shiftKey ? -1 : 1) + tabs.length) % tabs.length]);
        setActive(0);
      }
    } else if (e.key === "Backspace" && !text) {
      if (step === "content") {
        e.preventDefault();
        setStep("search");
        setActive(0);
      } else if (chips.length) {
        e.preventDefault();
        setChips((c) => c.slice(0, -1));
        setActive(0);
      }
    }
  };

  const showEmptyResult = searching && results && results.key === `${query}|${chipKey}|${tab}` && total === 0;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => openPalette()}
        aria-haspopup="dialog"
        aria-keyshortcuts={mac ? "Meta+K" : "Control+K"}
        className={`hidden h-10 w-64 items-center gap-2 rounded-full border bg-card px-3.5 text-left text-sm text-fg-muted transition-colors hover:border-brand-500/60 focus-visible:outline-2 focus-visible:outline-brand-500 lg:flex ${
          open ? "border-brand-500 ring-1 ring-brand-500" : "border-line"
        }`}
      >
        <Search className="size-4 shrink-0" aria-hidden="true" />
        <span className="flex-1 truncate">ค้นหา...</span>
        <Key>{mac ? "⌘K" : "Ctrl K"}</Key>
      </button>
      {/* Round 86: the 40px circle of the mobile top bar (< lg). */}
      <button
        ref={iconTriggerRef}
        type="button"
        onClick={() => openPalette()}
        aria-label="ค้นหา"
        className="flex size-10 items-center justify-center rounded-full border border-line bg-card text-fg hover:bg-control focus-visible:outline-2 focus-visible:outline-brand-500 lg:hidden"
      >
        <Search className="size-[18px]" aria-hidden="true" />
      </button>

      <dialog
        ref={dialogRef}
        aria-label="ค้นหา"
        onClose={() => {
          setOpen(false);
          // Focus goes back to the header trigger (also after Ctrl+K from elsewhere).
          requestAnimationFrame(() => {
            const t = [triggerRef.current, iconTriggerRef.current].find((x) => x && x.offsetParent !== null);
            if (t && !document.querySelector("dialog[open]")) t.focus();
          });
        }}
        onClick={(e) => e.target === e.currentTarget && close()}
        // Round 86: full screen below md; the centred palette from md up.
        className="m-0 h-dvh max-h-none w-full max-w-none overflow-hidden bg-card p-0 text-fg shadow-2xl backdrop:bg-black/50 md:mx-auto md:mt-[8vh] md:h-auto md:max-h-[calc(100dvh-2rem)] md:w-[calc(100%-2rem)] md:max-w-[680px] md:rounded-[20px] md:border md:border-line"
      >
        {open && (
          <div className="flex h-full flex-col md:h-auto md:max-h-[80vh]">
            {/* input row */}
            <div className="flex items-center gap-2.5 border-b border-line px-4 py-3">
              {step === "content" ? (
                <button type="button" onClick={() => setStep("search")} aria-label="ย้อนกลับ" className="flex size-7 shrink-0 items-center justify-center rounded-[8px] text-fg-muted hover:bg-card-inset">
                  <ArrowLeft className="size-4" aria-hidden="true" />
                </button>
              ) : (
                <Search className={`size-5 shrink-0 ${text || chips.length ? "text-brand-500" : "text-fg-muted"}`} aria-hidden="true" />
              )}
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                {step === "content" && <span className="shrink-0 rounded-full bg-brand-500/12 px-2.5 py-0.5 text-xs font-semibold text-brand-500">สร้าง Task ใหม่ ›</span>}
                {step === "search" &&
                  chips.map((c) => (
                    <span key={`${c.kind}:${c.value}`} className="inline-flex shrink-0 items-center gap-1 rounded-full bg-brand-500/12 py-0.5 pl-2.5 pr-1 text-xs font-semibold text-brand-500">
                      {c.label}
                      <button type="button" aria-label={`ลบตัวกรอง ${c.label}`} onClick={() => setChips((cur) => cur.filter((x) => x !== c))} className="flex size-4 items-center justify-center rounded-full hover:bg-brand-500/20">
                        <X className="size-3" aria-hidden="true" />
                      </button>
                    </span>
                  ))}
                <label htmlFor={`${uid}-input`} className="sr-only">
                  ค้นหาโปรเจกต์ งาน หรือ Folder ID
                </label>
                <input
                  ref={inputRef}
                  id={`${uid}-input`}
                  type="text"
                  role="combobox"
                  aria-expanded="true"
                  aria-controls={listId}
                  aria-autocomplete="list"
                  aria-activedescendant={flat.length ? optionId(activeIndex) : undefined}
                  autoComplete="off"
                  spellCheck={false}
                  value={text}
                  maxLength={100}
                  onChange={(e) => {
                    setText(e.target.value);
                    setActive(0);
                  }}
                  onKeyDown={onKeyDown}
                  placeholder={step === "content" ? "ค้นหา Content ที่จะเพิ่ม Task" : chips.length ? "" : "ค้นหาโปรเจกต์ งาน Folder ID หรือพิมพ์ @ # เพื่อกรอง"}
                  className="min-w-[8rem] flex-1 bg-transparent py-1 text-input text-fg outline-none placeholder:text-fg-muted md:text-[15px]"
                />
              </div>
              {loading && <Loader2 className="size-4 shrink-0 animate-spin text-fg-muted" aria-hidden="true" />}
              <Key className="max-md:hidden">Esc</Key>
              <button type="button" onClick={() => close()} aria-label="ปิดการค้นหา" className="flex size-10 shrink-0 items-center justify-center rounded-[12px] border border-line text-fg hover:bg-card-inset md:hidden">
                <X className="size-5" aria-hidden="true" />
              </button>
            </div>

            {/* tabs (results) */}
            {searching && results && (
              <div role="tablist" aria-label="กลุ่มผลลัพธ์" className="flex flex-wrap gap-1.5 border-b border-line px-4 py-2.5">
                {tabs.map((k) => (
                  <button
                    key={k}
                    type="button"
                    role="tab"
                    aria-selected={tab === k}
                    tabIndex={-1}
                    onClick={() => {
                      setTab(k);
                      setActive(0);
                      inputRef.current?.focus();
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${tab === k ? "bg-fg text-page" : "bg-card-inset text-fg hover:bg-track"}`}
                  >
                    {tabLabel(k)}
                    <span className={tab === k ? "opacity-70" : "text-fg-muted"}>{k === "all" ? total : counts[k]}</span>
                  </button>
                ))}
              </div>
            )}

            {/* body */}
            <div id={listId} role="listbox" aria-label="ผลการค้นหา" className={`app-scrollbar min-h-0 flex-1 overflow-y-auto px-2 py-2 ${loading && searching ? "opacity-70" : ""}`}>
              {showEmptyResult && <p className="px-3 py-10 text-center text-sm text-fg-muted">ไม่พบผลลัพธ์สำหรับ “{[query, ...chips.map((c) => c.label)].filter(Boolean).join(" ")}”</p>}
              {step === "content" && contentRows.length === 0 && !loading && <p className="px-3 py-10 text-center text-sm text-fg-muted">ไม่พบ Content ที่คุณเพิ่ม Task ได้</p>}
              {sections.map((sec) => {
                if (!sec.rows.length && sec.key !== "content") return null;
                const offset = flat.indexOf(sec.rows[0]);
                return (
                  <div key={sec.key} role="group" aria-label={sec.label} className="mb-1">
                    <div className="flex items-center justify-between px-3 pb-1 pt-2">
                      <span className="text-xs font-semibold text-fg-muted">{sec.label}</span>
                      {sec.more > 0 && (
                        <button
                          type="button"
                          tabIndex={-1}
                          onClick={() => {
                            setTab(sec.key);
                            setActive(0);
                            inputRef.current?.focus();
                          }}
                          className="text-xs font-semibold text-brand-500 hover:underline"
                        >
                          ดูทั้งหมด {sec.more} →
                        </button>
                      )}
                    </div>
                    {sec.rows.map((row, j) => {
                      const i = offset + j;
                      const on = i === activeIndex;
                      return (
                        <div
                          key={`${row.kind}-${row.id}`}
                          id={optionId(i)}
                          role="option"
                          aria-selected={on}
                          onMouseMove={() => active !== i && setActive(i)}
                          onMouseDown={(e) => e.preventDefault() /* keep focus in the input */}
                          onClick={() => runRow(row)}
                          className={`flex cursor-pointer items-center gap-3 rounded-[12px] px-3 py-2.5 ${on ? "bg-brand-500/10" : ""}`}
                        >
                          <Tile row={row} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm text-fg">{searching ? <Highlight text={row.title} q={query} /> : row.title}</span>
                            {(row.subtitle || row.archive) && (
                              <span className="flex min-w-0 items-center gap-1.5 text-xs text-fg-muted">
                                {/* Round 97: archive results (ranked after live ones by the server). */}
                                {row.archive && <ArchiveBadge />}
                                {row.subtitle && <span className="min-w-0 truncate">{row.subtitle}</span>}
                              </span>
                            )}
                          </span>
                          {row.kind === "task" && searching && (
                            <span className="flex shrink-0 items-center gap-1.5">
                              <TypeCapsule type={row.type} size="xs" icon={false} />
                              <span className="rounded-full bg-track px-2 py-0.5 text-[11px] font-medium text-fg">{row.statusLabel}</span>
                            </span>
                          )}
                          {row.keys && !on && (
                            <span className="flex shrink-0 gap-1">
                              <Key>{row.keys.join(" ")}</Key>
                            </span>
                          )}
                          {on && (
                            <Key className="shrink-0">
                              Enter <CornerDownLeft className="size-3" aria-hidden="true" />
                            </Key>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>

            {/* footer */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-line bg-card-inset px-4 py-2.5 text-xs text-fg-muted">
              <span className="flex items-center gap-1.5">
                <Key>↑ ↓</Key> เลื่อน
              </span>
              <span className="flex items-center gap-1.5">
                <Key>Enter</Key> เปิด
              </span>
              {searching ? (
                <>
                  <span className="flex items-center gap-1.5">
                    <Key>Tab</Key> สลับกลุ่ม
                  </span>
                  <span className="ml-auto">แสดงเฉพาะงานในโปรเจกต์ที่คุณมีสิทธิ์</span>
                </>
              ) : step === "content" ? (
                <span className="flex items-center gap-1.5">
                  <Key>⌫</Key> ย้อนกลับ
                </span>
              ) : (
                <>
                  <span className="flex items-center gap-1.5">
                    <Key>@</Key> คน
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Key>#</Key> ประเภทงาน
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Key>status:</Key> สถานะ
                  </span>
                </>
              )}
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
