"use client";

// URL-driven list toolbar, shared by the Content tab (kind="content": search ·
// status · "+ Add content") and the content detail Tasks section (kind="tasks":
// search · status GROUP · order (Manual / Due date ↑/↓) · Cards|Table view · "+ Add task",
// which opens the Create Task drawer via ?newTask=1).
// `filters` come from the server page, parsed from searchParams on every render;
// nothing is mirrored into state. Typing replaces ?q= after ~300ms (the input is
// uncontrolled and re-synced when the URL changes from elsewhere, e.g. "Clear
// filters"); the status select shows the pending choice optimistically. Sort and
// view are plain links.

import { useEffect, useOptimistic, useRef, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, GripVertical, LayoutGrid, Plus, Search, Table2 } from "lucide-react";
import { buttonClass } from "@/components/ui/Button";
import { CONTENT_SEARCH_MAX, contentFiltersQuery, nextTaskSort, taskFiltersQuery } from "@/lib/projects/filters";
import { PROJECT_STATUS } from "@/lib/projects/status";
import { PROJECT_STATUSES } from "@/lib/projects/rules";

const DEBOUNCE_MS = 300;
const SORT_LABEL = { manual: "manual (drag order)", due_asc: "due date, ascending", due_desc: "due date, descending" };
const QUERY = { content: contentFiltersQuery, tasks: taskFiltersQuery };
const control =
  "min-h-10 rounded-full border border-control-line bg-control px-4 text-input text-fg outline-none transition-colors placeholder:text-fg-muted focus:border-brand-500 focus:ring-1 focus:ring-brand-500";
const chip =
  "inline-flex min-h-10 items-center gap-1.5 rounded-full border border-control-line bg-control px-4 text-sm font-medium text-fg transition-colors hover:bg-card-inset focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500";
const segBase =
  "inline-flex min-h-8 items-center gap-1.5 rounded-full px-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500";
const segOn = `${segBase} bg-accent-soft text-accent-fg`;
const segOff = `${segBase} text-fg-muted hover:text-fg`;

/**
 * @param {{ kind?: "content" | "tasks", basePath: string,
 *           filters: { q: string, status: string, sort?: string, view?: string },
 *           addHref?: string | null, addLabel?: string, addDisabled?: boolean, addId?: string }} props
 *   addDisabled: render the add button disabled ("Coming soon").
 *   addId: id on the add link (the Create Task drawer returns focus to it). In
 *   tasks mode the add link opens the drawer in place (no scroll to top).
 */
export default function ContentToolbar({ kind = "content", basePath, filters, addHref, addLabel, addDisabled = false, addId }) {
  const router = useRouter();
  const inputRef = useRef(null);
  const timer = useRef(null);
  const [shownStatus, setShownStatus] = useOptimistic(filters.status);
  const [, startTransition] = useTransition();
  const toQuery = QUERY[kind] ?? contentFiltersQuery;
  // The toolbar never carries the drawer flags (?newTask / ?editTask) into its own links.
  const hrefFor = (next) => `${basePath}${toQuery({ ...filters, newTask: false, editTask: "", ...next })}`;
  const replace = (next) => router.replace(hrefFor(next), { scroll: false });
  const isTasks = kind === "tasks";
  const q = filters.q;

  // URL changed from elsewhere (and the user isn't mid-debounce): show it.
  useEffect(() => {
    const el = inputRef.current;
    if (el && timer.current === null && el.value.trim() !== q) el.value = q;
  }, [q]);

  useEffect(() => () => clearTimeout(timer.current), []);

  const onSearch = (e) => {
    const value = e.target.value;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      startTransition(() => replace({ q: value }));
    }, DEBOUNCE_MS);
  };

  const onStatus = (e) => {
    const next = e.target.value;
    clearTimeout(timer.current);
    timer.current = null;
    startTransition(() => {
      setShownStatus(next);
      replace({ q: inputRef.current?.value ?? q, status: next });
    });
  };

  const label = addLabel ?? (isTasks ? "Add task" : "Add content");
  const noun = isTasks ? "tasks" : "content";

  return (
    <div className="flex flex-wrap items-center gap-2 max-lg:w-full">
      {/* Round 87 (< lg): content = search + status on one row; tasks = search on its own row. */}
      <div className={`relative ${isTasks ? "w-full" : "min-w-0 flex-1"} lg:w-[200px] lg:flex-none`}>
        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-fg-muted" aria-hidden="true" />
        <input
          ref={inputRef}
          type="search"
          defaultValue={q}
          onChange={onSearch}
          maxLength={CONTENT_SEARCH_MAX}
          placeholder={`Search ${noun}…`}
          aria-label={`Search ${noun}`}
          className={`${control} w-full pl-9`}
        />
      </div>
      {/* Round 87: on the tasks row below lg the select shrinks so status · order · view share one line. */}
      <select value={shownStatus} onChange={onStatus} aria-label="Filter by status" className={`${control} pr-8 ${isTasks ? "max-lg:w-0 max-lg:min-w-0 max-lg:flex-1 max-lg:pl-3 max-lg:pr-6" : ""}`}>
        <option value="">All statuses</option>
        {PROJECT_STATUSES.map((s) => (
          <option key={s} value={s}>
            {PROJECT_STATUS[s].label}
          </option>
        ))}
      </select>

      {isTasks && (
        <>
          {/* Order cycles Manual (drag order) → Due date ↑ → Due date ↓. */}
          <Link
            href={hrefFor({ sort: nextTaskSort(filters.sort) })}
            scroll={false}
            replace
            className={chip}
            aria-label={`Order: ${SORT_LABEL[filters.sort] ?? SORT_LABEL.manual} (change)`}
          >
            {filters.sort === "manual" ? (
              <>
                <GripVertical className="size-4" aria-hidden="true" />
                Manual<span className="max-lg:hidden"> order</span>
              </>
            ) : (
              <>
                Due date
                {filters.sort === "due_desc" ? (
                  <ArrowDown className="size-4" aria-hidden="true" />
                ) : (
                  <ArrowUp className="size-4" aria-hidden="true" />
                )}
              </>
            )}
          </Link>
          <div role="group" aria-label="View" className="inline-flex gap-0.5 rounded-full border border-control-line bg-control p-0.5 max-lg:ml-auto">
            <Link
              href={hrefFor({ view: "cards" })}
              scroll={false}
              replace
              aria-current={filters.view === "cards" ? "true" : undefined}
              className={filters.view === "cards" ? segOn : segOff}
            >
              <LayoutGrid className="size-4" aria-hidden="true" />
              <span className="max-lg:sr-only">Cards</span>
            </Link>
            <Link
              href={hrefFor({ view: "table" })}
              scroll={false}
              replace
              aria-current={filters.view === "table" ? "true" : undefined}
              className={filters.view === "table" ? segOn : segOff}
            >
              <Table2 className="size-4" aria-hidden="true" />
              <span className="max-lg:sr-only">Table</span>
            </Link>
          </div>
        </>
      )}

      {addDisabled ? (
        <button type="button" disabled title="Coming soon" className={buttonClass("primary", "max-lg:hidden")}>
          <Plus className="size-4" aria-hidden="true" />
          {label}
        </button>
      ) : (
        addHref && (
          // Round 87: below lg the page's FAB is the add button.
          <Link id={addId} href={addHref} scroll={!isTasks} className={buttonClass("primary", "max-lg:hidden")}>
            <Plus className="size-4" aria-hidden="true" />
            {label}
          </Link>
        )
      )}
    </div>
  );
}
