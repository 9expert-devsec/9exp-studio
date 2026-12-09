"use client";

// Shared pieces of the management pages (round 64, generalised from round 63's
// Article Management): URL-driven filter controls, the grouped table card and its
// cells, and the table skeleton. Used by components/tasks/ArticleManagement.jsx
// (/articles) and components/tasks/PostManagement.jsx (/posts).
//
// Filters live in the URL only: read with useSearchParams on every render,
// written with router.replace in a transition (the current view stays until the
// new one is ready); every other param (?task=, drawer params) is kept. The one
// local copy is a search box's in-progress text, debounced (same as All Tasks).

import Fab from "@/components/ui/Fab";
import { useIsMobile } from "@/components/ui/useMediaQuery";
import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronDown, ChevronRight, Plus, Search, SearchX, UserRound, X } from "lucide-react";
import TaskOpenLink from "@/components/tasks/TaskOpenLink";
import { StatusChip } from "@/components/projects/ProjectBits";
import Avatar from "@/components/ui/Avatar";
import { buttonClass } from "@/components/ui/Button";
import { cardClass } from "@/components/ui/Card";
import { articleFiltersSearch as paramsSearch } from "@/lib/tasks/articleFilters";
import { withSearchParams } from "@/lib/tasks/panelUrl";
import { BODY, CARD_FILL, SCROLLER, STICKY_HEAD, TABLE_HEAD, TOOLBAR_H } from "./allTasksStyles";

const SEARCH_DEBOUNCE_MS = 300;
export const ROW_H = "h-[64px]";
const th = `${STICKY_HEAD} px-4 text-left text-xs font-semibold text-fg-muted`;
export const td = "px-4 py-2.5 align-middle";
export const pill = `${TOOLBAR_H} relative inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand-500`;
export const pillIdle = "border-line bg-card text-fg hover:bg-card-inset";
export const pillOn = "border-brand-500 bg-accent-soft text-accent-fg";
/** Params that belong to the panel / drawer, not to a filter. */
const PANEL_PARAMS = { task: null, taskTab: null, newTask: null, editTask: null, focus: null };

/**
 * The URL + a writer that applies `changes` (empty / false → removed) and keeps
 * every other param. `filterKey` = the query without panel / drawer params (to
 * reset scroll when a filter changes, not when the panel opens).
 */
export function useUrlParams() {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const query = sp.toString();
  const go = (changes) => startTransition(() => router.replace(`${pathname}${paramsSearch(query, changes)}`, { scroll: false }));
  const hrefWith = (changes) => `${pathname}${paramsSearch(query, changes)}`;
  return { sp, query, pathname, go, hrefWith, pending, filterKey: paramsSearch(query, PANEL_PARAMS) };
}

/** "+ สร้าง…" — opens this page's Create drawer (?newTask=1, every other param kept). */
export function NewTaskButton({ id, label }) {
  const sp = useSearchParams();
  const pathname = usePathname();
  const href = `${pathname}${withSearchParams(sp.toString(), { newTask: "1", editTask: null })}`;
  return (
    <>
      {/* Round 90: below lg the same action is the FAB. */}
      <Link id={id} href={href} scroll={false} className={buttonClass("primary", "max-lg:hidden")}>
        <Plus className="size-4" aria-hidden="true" />
        {label}
      </Link>
      <Fab href={href} scroll={false} label={label} />
    </>
  );
}

/** Search box: local text while typing, debounced into the URL via `onCommit`. */
export function SearchBox({ value, placeholder, label, onCommit }) {
  const [draft, setDraft] = useState(null); // null = show the URL's value
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const onChange = (text) => {
    setDraft(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      onCommit(text.trim());
      setDraft((d) => (d === text ? null : d));
    }, SEARCH_DEBOUNCE_MS);
  };
  const shown = draft ?? value;
  return (
    <label className={`relative flex ${TOOLBAR_H} min-w-[220px] flex-1 items-center max-lg:basis-full lg:max-w-[360px]`}>
      <span className="sr-only">{label}</span>
      <Search className="pointer-events-none absolute left-3.5 size-4 text-fg-muted" aria-hidden="true" />
      <input
        type="search"
        value={shown}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        maxLength={100}
        className="h-full w-full rounded-[10px] border border-line bg-card pl-10 pr-10 text-input text-fg outline-none placeholder:text-fg-muted focus:border-brand-500 focus:ring-1 focus:ring-brand-500 [&::-webkit-search-cancel-button]:hidden"
      />
      {shown && (
        <button
          type="button"
          aria-label="ล้างคำค้นหา"
          onClick={() => {
            clearTimeout(timer.current);
            setDraft(null);
            onCommit("");
          }}
          className="absolute right-1.5 flex size-7 items-center justify-center rounded-[8px] text-fg-muted hover:bg-card-inset hover:text-fg focus-visible:outline-2 focus-visible:outline-brand-500"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      )}
    </label>
  );
}

/** A filter pill: "ผู้เขียน: ทั้งหมด ▾" over a transparent native select. */
export function FilterPill({ label, value, options, onChange, allLabel = "ทั้งหมด" }) {
  const current = options.find((o) => o.id === value);
  return (
    <label className={`${pill} ${current ? pillOn : pillIdle}`}>
      <span className="pointer-events-none whitespace-nowrap">
        {label}: <span className={current ? "font-semibold" : ""}>{current?.label ?? allLabel}</span>
      </span>
      <ChevronDown className="pointer-events-none size-4 shrink-0 opacity-70" aria-hidden="true" />
      <select
        value={current ? value : ""}
        onChange={(e) => onChange(e.target.value)}
        aria-label={label}
        className="absolute inset-0 cursor-pointer appearance-none rounded-full opacity-0"
      >
        <option value="">{allLabel}</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/** "เฉพาะของฉัน" toggle (aria-pressed). */
export function MineToggle({ on, onToggle }) {
  return (
    <button type="button" aria-pressed={on} onClick={onToggle} className={`${pill} ${on ? pillOn : pillIdle} focus-visible:outline-2 focus-visible:outline-brand-500`}>
      <UserRound className="size-4" aria-hidden="true" />
      เฉพาะของฉัน
    </button>
  );
}

// ── Table cells ─────────────────────────────────────────────────────────────

/** Title (stretched link → Task Detail) + a type chip + the project or the grey "ไม่สังกัดโปรเจกต์" chip. */
export function TitleCell({ row, href, chip, chipClass }) {
  return (
    <td className={`${td} max-w-0`}>
      <TaskOpenLink
        taskId={row.id}
        href={href}
        title={row.title}
        className="block min-w-0 truncate rounded text-sm font-semibold text-fg outline-none after:absolute after:inset-0 after:content-[''] hover:text-accent-fg focus-visible:outline-2 focus-visible:outline-brand-500"
      >
        {row.title}
      </TaskOpenLink>
      <p className="mt-1 flex min-w-0 items-center gap-2 text-xs text-fg-muted">
        {chip && <span className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${chipClass}`}>{chip}</span>}
        {row.standalone ? (
          <span className="inline-flex shrink-0 items-center rounded-full bg-track px-2 py-0.5 text-[11px] font-semibold text-fg-muted">ไม่สังกัดโปรเจกต์</span>
        ) : (
          <span className="truncate">{row.projectName}</span>
        )}
      </p>
    </td>
  );
}

export function PersonCell({ person }) {
  return (
    <td className={`${td} max-w-0`}>
      {person ? (
        <span className="flex min-w-0 items-center gap-2">
          <Avatar name={person.name} url={person.avatarUrl} size={24} />
          <span className="truncate text-sm text-fg">{person.name}</span>
        </span>
      ) : (
        <span className="text-sm text-fg-muted">—</span>
      )}
    </td>
  );
}

/** ชิ้นงาน "x/y พร้อม" (lib/tasks/articleFilters.js assetsCell): orange partial, green ready, "—" none. */
export function AssetsCell({ assets }) {
  return (
    <td className={td}>
      {assets ? (
        <span className={`text-sm font-semibold tabular-nums ${assets.tone === "ready" ? "text-success" : "text-accent-fg"}`}>{assets.text}</span>
      ) : (
        <span className="text-sm text-fg-muted">—</span>
      )}
    </td>
  );
}

export const TextCell = ({ text, title }) => (
  <td className={`${td} max-w-0`}>
    <span className={`block truncate text-sm ${text ? "text-fg" : "text-fg-muted"}`} title={title}>
      {text || "—"}
    </span>
  </td>
);

export const StatusCell = ({ row }) => (
  <td className={td}>
    <StatusChip status={row.group} label={row.statusLabel} />
  </td>
);

/** A table row (the title cell's link stretches over it). */
export function RowShell({ children }) {
  return <tr className={`relative border-t border-line-subtle transition-colors hover:bg-card-inset/60 ${ROW_H}`}>{children}</tr>;
}

// ── The grouped table card ───────────────────────────────────────────────────

function GroupHeader({ group, dot, open, onToggle, span }) {
  return (
    <tr className="bg-card-inset/70">
      <th colSpan={span} scope="colgroup" className="p-0 text-left">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="flex h-10 w-full items-center gap-2 px-4 text-sm font-semibold text-fg hover:bg-card-inset focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-500"
        >
          {open ? <ChevronDown className="size-4 text-fg-muted" aria-hidden="true" /> : <ChevronRight className="size-4 text-fg-muted" aria-hidden="true" />}
          <span aria-hidden="true" className={`size-2 rounded-full ${dot}`} />
          {group.label}
          <span className="font-normal text-fg-muted">{group.rows.length}</span>
        </button>
      </th>
    </tr>
  );
}

/**
 * The card: sticky column header, collapsible status groups, the empty state, a
 * cap note; and the footnote under it. `groups`: [{ key, label, collapsed, rows }]
 * (collapsed = the default); `columns`: [{ label, width }]; `renderRow(row, href)`.
 * Which groups are open is local UI state (not URL).
 */
export function GroupedTable({ label, data, groupDefaults, columns, dotFor, renderRow, renderCard, empty, onClear, footnote, minWidth = "min-w-[920px]" }) {
  const { query, pathname, filterKey } = useUrlParams();
  // Round 90: below lg, one card per row (renderCard) under the same collapsible groups.
  const mobile = useIsMobile() && !!renderCard;
  const [open, setOpen] = useState(() => Object.fromEntries(groupDefaults.map((g) => [g.key, !g.collapsed])));
  const scroller = useRef(null);
  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 });
  }, [filterKey]);
  const rowHref = (id) => `${pathname}${withSearchParams(query, { task: id, taskTab: null })}`;

  if (mobile) {
    return (
      <div className="flex flex-col gap-3">
        {data.total === 0 ? (
          <div className={`${cardClass({ size: "sm" })} flex flex-col items-center gap-3 py-12 text-center`}>
            <SearchX className="size-8 text-fg-muted" aria-hidden="true" />
            <p className="text-base font-semibold text-fg">{empty.text}</p>
            {empty.filtered && (
              <button type="button" onClick={onClear} className={buttonClass("outline")}>
                ล้างตัวกรอง
              </button>
            )}
          </div>
        ) : (
          data.groups.map((g) => (
            <section key={g.key} aria-label={g.label} className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => setOpen((o) => ({ ...o, [g.key]: !o[g.key] }))}
                aria-expanded={!!open[g.key]}
                className="flex min-h-10 items-center gap-2 rounded-[10px] px-1 text-sm font-semibold text-fg focus-visible:outline-2 focus-visible:outline-brand-500"
              >
                {open[g.key] ? <ChevronDown className="size-4 text-fg-muted" aria-hidden="true" /> : <ChevronRight className="size-4 text-fg-muted" aria-hidden="true" />}
                <span aria-hidden="true" className={`size-2 rounded-full ${dotFor(g.key)}`} />
                {g.label}
                <span className="font-normal text-fg-muted">{g.rows.length}</span>
              </button>
              {open[g.key] && <ul className="flex flex-col gap-2">{g.rows.map((r) => renderCard(r, rowHref(r.id)))}</ul>}
            </section>
          ))
        )}
        {data.truncated && <p className="text-xs text-fg-muted">แสดง {data.total} รายการแรก — ใช้ตัวกรองเพื่อดูส่วนที่เหลือ</p>}
        <p className="text-xs text-fg-muted">{footnote}</p>
      </div>
    );
  }

  return (
    <div className={BODY}>
      <section aria-label={label} className={`${cardClass({ size: "sm", padded: false })} ${CARD_FILL}`}>
        <div ref={scroller} className={SCROLLER}>
          {data.total === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
              <SearchX className="size-8 text-fg-muted" aria-hidden="true" />
              <p className="text-base font-semibold text-fg">{empty.text}</p>
              {empty.filtered && (
                <button type="button" onClick={onClear} className={buttonClass("outline")}>
                  ล้างตัวกรอง
                </button>
              )}
            </div>
          ) : (
            <table className={`w-full ${minWidth} table-fixed border-collapse`}>
              <colgroup>
                {columns.map((c, i) => (
                  <col key={i} className={c.width} />
                ))}
              </colgroup>
              <thead>
                <tr className={TABLE_HEAD}>
                  {columns.map((c) => (
                    <th key={c.label} scope="col" className={th}>
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              {data.groups.map((g) => (
                <tbody key={g.key}>
                  <GroupHeader group={g} dot={dotFor(g.key)} span={columns.length} open={!!open[g.key]} onToggle={() => setOpen((o) => ({ ...o, [g.key]: !o[g.key] }))} />
                  {open[g.key] && g.rows.map((r) => renderRow(r, rowHref(r.id)))}
                </tbody>
              ))}
            </table>
          )}
        </div>
        {data.truncated && (
          <p className="shrink-0 border-t border-line px-4 py-2 text-xs text-fg-muted">แสดง {data.total} รายการแรก — ใช้ตัวกรองเพื่อดูส่วนที่เหลือ</p>
        )}
      </section>
      <p className="shrink-0 text-xs text-fg-muted">{footnote}</p>
    </div>
  );
}

/** Table-view fallback: the toolbar + the table card with the same row heights. */
export function TableSkeleton({ label, pills = [110, 100, 120, 150, 120], cols = [160, 80, 120, 60, 90, 70] }) {
  const bar = "animate-pulse rounded-full bg-track";
  return (
    <div aria-busy="true" aria-label={label} className="flex flex-col gap-4 lg:min-h-0 lg:flex-1">
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <span className={`${TOOLBAR_H} w-[300px] animate-pulse rounded-[10px] bg-card-inset`} />
        {pills.map((w, i) => (
          <span key={i} className={`${TOOLBAR_H} animate-pulse rounded-full bg-card-inset`} style={{ width: w }} />
        ))}
      </div>
      <div className={BODY}>
        <div className={`${cardClass({ size: "sm", padded: false })} ${CARD_FILL}`}>
          <div className={`${TABLE_HEAD} flex shrink-0 items-center gap-6 border-b border-line px-4`}>
            {cols.map((w, i) => (
              <span key={i} className={`h-3 ${bar}`} style={{ width: w }} />
            ))}
          </div>
          <div className="min-h-0 flex-1 overflow-hidden">
            {[0, 1].map((g) => (
              <div key={g}>
                <div className="flex h-10 items-center gap-2 bg-card-inset/70 px-4">
                  <span className={`h-3 w-28 ${bar}`} />
                </div>
                {[0, 1, 2].map((i) => (
                  <div key={i} className={`flex ${ROW_H} items-center gap-6 border-t border-line-subtle px-4`}>
                    <span className="flex flex-1 flex-col gap-2">
                      <span className={`h-3.5 w-2/3 ${bar}`} />
                      <span className={`h-3 w-1/3 ${bar}`} />
                    </span>
                    <span className={`h-3 w-24 ${bar}`} />
                    <span className={`h-3 w-32 ${bar}`} />
                    <span className={`h-3 w-14 ${bar}`} />
                    <span className={`h-3 w-16 ${bar}`} />
                    <span className="h-6 w-24 animate-pulse rounded-full bg-card-inset" />
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
        <span className={`h-3 w-2/3 shrink-0 ${bar}`} />
      </div>
    </div>
  );
}
