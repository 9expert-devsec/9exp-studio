"use client";

// Article Management (round 63, Figma 456:2095): every Article, in and out of
// projects (lib/tasks/articles.js). Pinned shell (rounds 52 / 62.1): the page
// header and this toolbar stay put; the table card fills the rest and scrolls
// INSIDE its frame (thin themed scrollbar), the column header sticky.
//
// Filters live in the URL only (lib/tasks/articleFilters.js): read with
// useSearchParams on every render, written with router.replace in a transition
// (the current table stays until the new one is ready). The one local copy is
// the search box's in-progress text, debounced into ?q= (same as All Tasks).
// Rows are grouped by status (collapsible; ยังไม่เริ่ม and เผยแพร่แล้ว start
// collapsed; ยกเลิก is never listed). A row opens the Task Detail panel here
// (?task=<id>, every other param kept).

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronDown, ChevronRight, Plus, Search, SearchX, UserRound, X } from "lucide-react";
import TaskOpenLink from "@/components/tasks/TaskOpenLink";
import { StatusChip } from "@/components/projects/ProjectBits";
import Avatar from "@/components/ui/Avatar";
import { buttonClass } from "@/components/ui/Button";
import { cardClass } from "@/components/ui/Card";
import { ARTICLE_GROUPS, articleFiltersSearch, hasArticleFilters, parseArticleFilters } from "@/lib/tasks/articleFilters";
import { withSearchParams } from "@/lib/tasks/panelUrl";
import { TASK_STAGES, statusStage } from "@/lib/tasks/types";
import { BODY, CARD_FILL, SCROLLER, STICKY_HEAD, TABLE_HEAD, TOOLBAR_H } from "./allTasksStyles";

const SEARCH_DEBOUNCE_MS = 300;
export const NEW_ARTICLE_ID = "new-article-button";
const ROW_H = "h-[64px]";
const th = `${STICKY_HEAD} px-4 text-left text-xs font-semibold text-fg-muted`;
const td = "px-4 py-2.5 align-middle";
const COLS = ["", "w-[170px]", "w-[200px]", "w-[110px]", "w-[130px]", "w-[150px]"];
const pill = `${TOOLBAR_H} relative inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand-500`;
const idle = "border-line bg-card text-fg hover:bg-card-inset";
const on = "border-brand-500 bg-accent-soft text-accent-fg";

/** The URL's filters + a writer that keeps every other param (?task=, drawer). */
function useArticleFilters() {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [, startTransition] = useTransition();
  const f = parseArticleFilters(sp);
  const go = (changes) =>
    startTransition(() => router.replace(`${pathname}${articleFiltersSearch(sp.toString(), changes)}`, { scroll: false }));
  return { f, go, sp, pathname };
}

/** "+ สร้าง…" — opens this page's Create drawer (?newTask=1, every other param kept). */
export function NewTaskButton({ id, label }) {
  const sp = useSearchParams();
  const pathname = usePathname();
  return (
    <Link
      id={id}
      href={`${pathname}${withSearchParams(sp.toString(), { newTask: "1", editTask: null })}`}
      scroll={false}
      className={buttonClass("primary")}
    >
      <Plus className="size-4" aria-hidden="true" />
      {label}
    </Link>
  );
}

/** "+ สร้างบทความ". */
export const NewArticleButton = () => <NewTaskButton id={NEW_ARTICLE_ID} label="สร้างบทความ" />;

/** A filter pill: "ผู้เขียน: ทั้งหมด ▾" over a transparent native select. */
function FilterPill({ label, value, options, onChange, allLabel = "ทั้งหมด" }) {
  const current = options.find((o) => o.id === value);
  return (
    <label className={`${pill} ${current ? on : idle}`}>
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

/** Search + ผู้เขียน · ประเภท · โปรเจกต์ · เดือนที่เผยแพร่ · เฉพาะของฉัน. */
export function ArticleToolbar({ options }) {
  const { f, go } = useArticleFilters();
  const [draft, setDraft] = useState(null); // null = show the URL's q
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const onSearch = (text) => {
    setDraft(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      go({ q: text.trim() });
      setDraft((d) => (d === text ? null : d));
    }, SEARCH_DEBOUNCE_MS);
  };
  const search = draft ?? f.q;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className={`relative flex ${TOOLBAR_H} min-w-[220px] flex-1 items-center sm:max-w-[360px]`}>
        <span className="sr-only">ค้นหาบทความ</span>
        <Search className="pointer-events-none absolute left-3.5 size-4 text-fg-muted" aria-hidden="true" />
        <input
          type="search"
          value={search}
          onChange={(e) => onSearch(e.target.value)}
          placeholder="ค้นหาชื่อบทความ, ผู้เขียน, หลักสูตร"
          maxLength={100}
          className="h-full w-full rounded-[10px] border border-line bg-card pl-10 pr-10 text-sm text-fg outline-none placeholder:text-fg-muted focus:border-brand-500 focus:ring-1 focus:ring-brand-500 [&::-webkit-search-cancel-button]:hidden"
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
      <FilterPill label="ผู้เขียน" value={f.writer} options={options.writers} onChange={(writer) => go({ writer })} />
      <FilterPill label="ประเภท" value={f.atype} options={options.types} onChange={(atype) => go({ atype })} />
      <FilterPill label="โปรเจกต์" value={f.project} options={options.projects} onChange={(project) => go({ project })} />
      <FilterPill label="เดือนที่เผยแพร่" value={f.month} options={options.months} onChange={(month) => go({ month })} />
      <button
        type="button"
        aria-pressed={f.mine}
        onClick={() => go({ mine: !f.mine })}
        className={`${pill} ${f.mine ? on : idle} focus-visible:outline-2 focus-visible:outline-brand-500`}
      >
        <UserRound className="size-4" aria-hidden="true" />
        เฉพาะของฉัน
      </button>
    </div>
  );
}

const stageDot = (status) => TASK_STAGES.find((s) => s.key === statusStage("article", status))?.dot ?? "bg-fg-muted";

function GroupHeader({ group, open, onToggle }) {
  return (
    <tr className="bg-card-inset/70">
      <th colSpan={6} scope="colgroup" className="p-0 text-left">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="flex h-10 w-full items-center gap-2 px-4 text-sm font-semibold text-fg hover:bg-card-inset focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-500"
        >
          {open ? <ChevronDown className="size-4 text-fg-muted" aria-hidden="true" /> : <ChevronRight className="size-4 text-fg-muted" aria-hidden="true" />}
          <span aria-hidden="true" className={`size-2 rounded-full ${stageDot(group.key)}`} />
          {group.label}
          <span className="font-normal text-fg-muted">{group.rows.length}</span>
        </button>
      </th>
    </tr>
  );
}

function ArticleRow({ row, href }) {
  return (
    <tr className={`relative border-t border-line-subtle transition-colors hover:bg-card-inset/60 ${ROW_H}`}>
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
          {row.articleType && (
            <span className="inline-flex shrink-0 items-center rounded-full bg-brand-500/15 px-2 py-0.5 text-[11px] font-semibold text-accent-fg">{row.articleType}</span>
          )}
          {row.standalone ? (
            <span className="inline-flex shrink-0 items-center rounded-full bg-track px-2 py-0.5 text-[11px] font-semibold text-fg-muted">ไม่สังกัดโปรเจกต์</span>
          ) : (
            <span className="truncate">{row.projectName}</span>
          )}
        </p>
      </td>
      <td className={`${td} max-w-0`}>
        {row.writer ? (
          <span className="flex min-w-0 items-center gap-2">
            <Avatar name={row.writer.name} url={row.writer.avatarUrl} size={24} />
            <span className="truncate text-sm text-fg">{row.writer.name}</span>
          </span>
        ) : (
          <span className="text-sm text-fg-muted">—</span>
        )}
      </td>
      <td className={`${td} max-w-0`}>
        <span className={`block truncate text-sm ${row.related ? "text-fg" : "text-fg-muted"}`} title={row.related ?? undefined}>
          {row.related ?? "—"}
        </span>
      </td>
      <td className={td}>
        {row.assets ? (
          <span className={`text-sm font-semibold tabular-nums ${row.assets.tone === "ready" ? "text-success" : "text-accent-fg"}`}>{row.assets.text}</span>
        ) : (
          <span className="text-sm text-fg-muted">—</span>
        )}
      </td>
      <td className={`${td} text-sm text-fg`}>{row.dueLabel || <span className="text-fg-muted">—</span>}</td>
      <td className={td}>
        <StatusChip status={row.group} label={row.statusLabel} />
      </td>
    </tr>
  );
}

function Head() {
  return (
    <>
      <colgroup>
        {COLS.map((w, i) => (
          <col key={i} className={w} />
        ))}
      </colgroup>
      <thead>
        <tr className={TABLE_HEAD}>
          <th scope="col" className={th}>บทความ</th>
          <th scope="col" className={th}>ผู้เขียน</th>
          <th scope="col" className={th}>หลักสูตรที่เกี่ยวข้อง</th>
          <th scope="col" className={th}>ชิ้นงาน</th>
          <th scope="col" className={th}>กำหนดเผยแพร่</th>
          <th scope="col" className={th}>สถานะ</th>
        </tr>
      </thead>
    </>
  );
}

const FOOTNOTE = "\"ชิ้นงาน\" = Related Assets ที่ถึงสถานะสุดท้ายแล้ว / ทั้งหมด (ขับสถานะ รอชิ้นงาน) · คลิกแถว = เปิด Task Detail · กลุ่ม ยกเลิก ซ่อนไว้";

/** The grouped table card + the footnote. */
export function ArticleTable({ data }) {
  const { f, go, sp, pathname } = useArticleFilters();
  // Pure UI state (not URL): which groups are open; defaults per ARTICLE_GROUPS.
  const [open, setOpen] = useState(() => Object.fromEntries(ARTICLE_GROUPS.map((g) => [g.key, !g.collapsed])));
  const scroller = useRef(null);
  const query = sp.toString();
  const filterKey = articleFiltersSearch(query, { task: null, taskTab: null, newTask: null, editTask: null, focus: null });
  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 });
  }, [filterKey]);
  const rowHref = (id) => `${pathname}${withSearchParams(query, { task: id, taskTab: null })}`;

  return (
    <div className={BODY}>
      <section aria-label="บทความ" className={`${cardClass} ${CARD_FILL}`}>
        <div ref={scroller} className={SCROLLER}>
          {data.total === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
              <SearchX className="size-8 text-fg-muted" aria-hidden="true" />
              <p className="text-base font-semibold text-fg">{hasArticleFilters(f) ? "ไม่พบบทความที่ตรงกับตัวกรอง" : "ยังไม่มีบทความ"}</p>
              {hasArticleFilters(f) && (
                <button
                  type="button"
                  onClick={() => go({ q: "", writer: "", atype: "", project: "", month: "", mine: false })}
                  className={buttonClass("outline")}
                >
                  ล้างตัวกรอง
                </button>
              )}
            </div>
          ) : (
            <table className="w-full min-w-[920px] table-fixed border-collapse">
              <Head />
              {data.groups.map((g) => (
                <tbody key={g.key}>
                  <GroupHeader group={g} open={!!open[g.key]} onToggle={() => setOpen((o) => ({ ...o, [g.key]: !o[g.key] }))} />
                  {open[g.key] && g.rows.map((r) => <ArticleRow key={r.id} row={r} href={rowHref(r.id)} />)}
                </tbody>
              ))}
            </table>
          )}
        </div>
        {data.truncated && (
          <p className="shrink-0 border-t border-line px-4 py-2 text-xs text-fg-muted">แสดง {data.total} รายการแรก — ใช้ตัวกรองเพื่อดูส่วนที่เหลือ</p>
        )}
      </section>
      <p className="shrink-0 text-xs text-fg-muted">{FOOTNOTE}</p>
    </div>
  );
}

/** First-visit fallback: the toolbar + the table card with the same row heights. */
export function ArticleManagementSkeleton() {
  const bar = "animate-pulse rounded-full bg-track";
  return (
    <div aria-busy="true" aria-label="กำลังโหลดบทความ" className="flex flex-col gap-4 lg:min-h-0 lg:flex-1">
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <span className={`${TOOLBAR_H} w-[300px] animate-pulse rounded-[10px] bg-card-inset`} />
        {[110, 100, 120, 150, 120].map((w) => (
          <span key={w} className={`${TOOLBAR_H} animate-pulse rounded-full bg-card-inset`} style={{ width: w }} />
        ))}
      </div>
      <div className={BODY}>
        <div className={`${cardClass} ${CARD_FILL}`}>
          <div className={`${TABLE_HEAD} flex shrink-0 items-center gap-6 border-b border-line px-4`}>
            {[160, 80, 120, 60, 90, 70].map((w, i) => (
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
