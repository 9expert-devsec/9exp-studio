"use client";

// All Tasks toolbar (round 56): search · ตัวกรอง (modal) · จัดกลุ่ม (menu).
// State is DERIVED from the URL on every render (useSearchParams → parseAllTasks).
// The ONLY local copies: the search box's in-progress text (debounced 300ms into
// ?q=, then dropped) and the open flags of the modal / menu. Every change resets
// the page to 1 (allTasksQuery). router.replace runs in a transition, so the
// current table stays on screen until the new one is ready.

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpDown, Check, ChevronDown, Filter, Search, X } from "lucide-react";
import Modal from "@/components/ui/Modal";
import { activeFilterCount, defaultSort, groupsFor, sortOptionsFor, tasksHref } from "@/lib/tasks/allTasksFilters";
import { useAllTasksState } from "./useAllTasksState";
import AllTasksFilterModal from "./AllTasksFilterModal";
import { TOOLBAR_H } from "./allTasksStyles";

const SEARCH_DEBOUNCE_MS = 300;
const control = `${TOOLBAR_H} inline-flex shrink-0 items-center gap-2 rounded-[10px] border px-3.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-brand-500`;
/** Round 87: below lg the filter / sort buttons are 40px squares (icon only). */
const square = "relative max-lg:w-10 max-lg:justify-center max-lg:px-0";
const idle = "border-line bg-card text-fg hover:bg-card-inset";
const on = "border-brand-500 bg-accent-soft text-accent-fg";

/** @param {{ projects: {id:string,label:string,icon?:string}[], people: {id:string,label:string,avatarUrl:string|null}[] }} props */
export default function AllTasksToolbar({ projects, people, relLabel = "" }) {
  const router = useRouter();
  const f = useAllTasksState();
  const [, startTransition] = useTransition();
  const go = (changes) =>
    startTransition(() => router.replace(tasksHref(f, changes), { scroll: false }));

  // ── Search: local text while typing, debounced into ?q= ──
  const [draft, setDraft] = useState(null); // null = show the URL's q
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const onSearch = (text) => {
    setDraft(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      startTransition(() => {
        router.replace(tasksHref(f, { q: text.trim() }), { scroll: false });
        setDraft((d) => (d === text ? null : d)); // kept if the user typed on meanwhile
      });
    }, SEARCH_DEBOUNCE_MS);
  };
  const search = draft ?? f.q;

  const [filterOpen, setFilterOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const nFilters = activeFilterCount(f);
  const sortOn = f.sort !== defaultSort(f) || !!f.group;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className={`relative flex ${TOOLBAR_H} min-w-0 flex-1 items-center max-lg:basis-0 lg:min-w-[220px]`}>
        <span className="sr-only">ค้นหา</span>
        <Search className="pointer-events-none absolute left-3.5 size-4 text-fg-muted" aria-hidden="true" />
        <input
          type="search"
          value={search}
          onChange={(e) => onSearch(e.target.value)}
          placeholder={f.scope !== "mine" ? "ค้นหาชื่อ Task, รหัส หรือโปรเจกต์" : f.ws === "done" ? "ค้นหาในงานที่เสร็จแล้ว" : "ค้นหาชื่อ Task, รหัส หรือโปรเจกต์ ในงานของฉัน"}
          maxLength={100}
          className="h-full w-full rounded-[10px] border border-line bg-card pl-10 pr-10 text-input text-fg outline-none placeholder:text-fg-muted focus:border-brand-500 focus:ring-1 focus:ring-brand-500 [&::-webkit-search-cancel-button]:hidden"
        />
        {search && (
          <button
            type="button"
            aria-label="ล้างคำค้นหา"
            onClick={() => {
              clearTimeout(timer.current);
              setDraft(null);
              go({ q: "" });
            }}
            className="absolute right-1.5 flex size-7 items-center justify-center rounded-[8px] text-fg-muted hover:bg-card-inset hover:text-fg focus-visible:outline-2 focus-visible:outline-brand-500"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        )}
      </label>

      <button
        type="button"
        onClick={() => setFilterOpen(true)}
        aria-haspopup="dialog"
        className={`${control} ${square} ${nFilters ? on : idle}`}
      >
        <Filter className="size-4" aria-hidden="true" />
        <span className="max-lg:sr-only">ตัวกรอง</span>
        {nFilters > 0 && (
          <span className="inline-flex min-w-5 justify-center rounded-full bg-brand-500 px-1.5 text-[11px] font-semibold text-navy max-lg:absolute max-lg:-right-1.5 max-lg:-top-1.5">
            {nFilters}
            <span className="sr-only"> ตัวกรองที่ใช้อยู่</span>
          </span>
        )}
      </button>

      {/* Round 82: Related course / program / skill from Global Search (?rel=) — removable. */}
      {f.rel && (
        <span className={`${TOOLBAR_H} inline-flex max-w-[22rem] items-center gap-1.5 rounded-[10px] border border-[#ff7a33] bg-[#fff1e8] pl-3 pr-1 text-sm font-medium text-[#c2410c] dark:bg-brand-500/15 dark:text-brand-300`}>
          <span className="truncate">Related: {relLabel || f.rel}</span>
          <button
            type="button"
            aria-label={`ล้างตัวกรอง Related ${relLabel || f.rel}`}
            onClick={() => go({ rel: "" })}
            className="flex size-7 shrink-0 items-center justify-center rounded-[8px] hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-brand-500 dark:hover:bg-white/10"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </span>
      )}

      {/* Round 57: no grouping in the calendar (the param stays for the way back). */}
      {f.view !== "calendar" && (
        <span className="max-lg:hidden">
          <GroupMenu options={groupsFor(f)} value={f.group} onPick={(group) => go({ group })} />
        </span>
      )}
      {/* Round 87: below lg sort + grouping live in one bottom sheet. */}
      {f.view !== "calendar" && (
        <button type="button" onClick={() => setSortOpen(true)} aria-haspopup="dialog" aria-label="เรียงลำดับและจัดกลุ่ม" className={`${control} ${square} lg:hidden ${sortOn ? on : idle}`}>
          <ArrowUpDown className="size-4" aria-hidden="true" />
        </button>
      )}
      <Modal open={sortOpen} onClose={() => setSortOpen(false)} title="เรียงลำดับ" closeOnBackdrop>
        {sortOpen && (
          <div className="flex flex-col gap-5">
            <SheetOptions
              label="เรียงตาม"
              options={sortOptionsFor(f)}
              value={f.sort}
              onPick={(sort) => {
                setSortOpen(false);
                go({ sort });
              }}
            />
            <SheetOptions
              label="จัดกลุ่ม"
              options={groupsFor(f)}
              value={f.group}
              onPick={(group) => {
                setSortOpen(false);
                go({ group });
              }}
            />
          </div>
        )}
      </Modal>

      <AllTasksFilterModal
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        f={f}
        projects={projects}
        people={people}
        onApply={(changes) => {
          setFilterOpen(false);
          go(changes);
        }}
      />
    </div>
  );
}

/** "จัดกลุ่ม: …" — a menu of radio items; orange once a grouping is on. */
function GroupMenu({ options, value, onPick }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const buttonRef = useRef(null);
  const menuId = useId();
  const current = options.find((g) => g.key === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const onDown = (e) => !rootRef.current?.contains(e.target) && setOpen(false);
    const onKey = (e) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    rootRef.current?.querySelector('[aria-checked="true"]')?.focus();
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const onMenuKey = (e) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = [...rootRef.current.querySelectorAll('[role="menuitemradio"]')];
    const i = items.indexOf(document.activeElement);
    items[(i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length]?.focus();
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((v) => !v)}
        className={`${control} ${value ? on : idle}`}
      >
        จัดกลุ่ม: {current.label}
        <ChevronDown className="size-4" aria-hidden="true" />
      </button>
      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label="จัดกลุ่ม"
          onKeyDown={onMenuKey}
          className="absolute right-0 top-full z-40 mt-2 w-48 rounded-[14px] border border-line bg-card p-1.5 shadow-xl"
        >
          {options.map((g) => {
            const checked = g.key === value;
            return (
              <button
                key={g.key || "none"}
                type="button"
                role="menuitemradio"
                aria-checked={checked}
                onClick={() => {
                  setOpen(false);
                  buttonRef.current?.focus();
                  if (!checked) onPick(g.key);
                }}
                className={`flex min-h-9 w-full items-center gap-2 rounded-[10px] px-2.5 text-left text-sm outline-none hover:bg-card-inset focus-visible:bg-card-inset ${
                  checked ? "font-semibold text-accent-fg" : "text-fg"
                }`}
              >
                <Check className={`size-4 shrink-0 ${checked ? "" : "invisible"}`} aria-hidden="true" />
                {g.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Round 87: one radio list inside the mobile sort sheet. */
function SheetOptions({ label, options, value, onPick }) {
  return (
    <fieldset>
      <legend className="mb-2 text-meta font-semibold text-fg-muted">{label}</legend>
      <div className="flex flex-col gap-1">
        {options.map((o) => {
          const checked = (o.key || "") === (value || "");
          return (
            <button
              key={o.key || "none"}
              type="button"
              role="radio"
              aria-checked={checked}
              onClick={() => onPick(o.key)}
              className={`flex min-h-11 items-center gap-2.5 rounded-[12px] px-3 text-left text-sm transition-colors hover:bg-card-inset focus-visible:outline-2 focus-visible:outline-brand-500 ${
                checked ? "bg-accent-soft font-semibold text-accent-fg" : "text-fg"
              }`}
            >
              <Check className={`size-4 shrink-0 ${checked ? "" : "invisible"}`} aria-hidden="true" />
              {o.label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
