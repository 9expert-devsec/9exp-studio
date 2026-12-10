"use client";

// Article Management (round 63, Figma 456:2095): every Article, in and out of
// projects (lib/tasks/articles.js). Pinned shell (rounds 52 / 62.1): the page
// header and this toolbar stay put; the table card fills the rest and scrolls
// INSIDE its frame (thin themed scrollbar), the column header sticky.
//
// Filters live in the URL only (lib/tasks/articleFilters.js; the controls and
// the grouped table are shared with Post Management since round 64:
// components/tasks/ManagementTable.jsx). Rows are grouped by status
// (collapsible; round 92: every group starts expanded; ยกเลิก is never
// listed). A row opens the Task Detail panel here (?task=<id>, every other param kept).

import { ArchiveToggle } from "@/components/archive/ArchiveBits";
import { ARTICLE_GROUPS, hasArticleFilters, parseArticleFilters } from "@/lib/tasks/articleFilters";
import { TASK_STAGES, statusStage } from "@/lib/tasks/types";
import TaskOpenLink from "@/components/tasks/TaskOpenLink";
import { StatusChip } from "@/components/projects/ProjectBits";
import {
  AssetsCell,
  FilterPill,
  GroupedTable,
  MineToggle,
  pill,
  pillIdle,
  pillOn,
  NewTaskButton,
  PersonCell,
  RowShell,
  SearchBox,
  StatusCell,
  TableSkeleton,
  TextCell,
  TitleCell,
  td,
  useUrlParams,
} from "./ManagementTable";

export { NewTaskButton } from "./ManagementTable";
export const NEW_ARTICLE_ID = "new-article-button";

/** "+ สร้างบทความ". */
export const NewArticleButton = () => <NewTaskButton id={NEW_ARTICLE_ID} label="สร้างบทความ" />;

/** Search + ผู้เขียน · ประเภท · โปรเจกต์ · เดือนที่เผยแพร่ · เฉพาะของฉัน. */
export function ArticleToolbar({ options }) {
  const { sp, go } = useUrlParams();
  const f = parseArticleFilters(sp);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <SearchBox value={f.q} label="ค้นหาบทความ" placeholder="ค้นหาชื่อบทความ, ผู้เขียน, หลักสูตร" onCommit={(q) => go({ q })} />
      {/* Round 90: below lg the filter pills scroll sideways (lg: contents = the desktop row). */}
      <div className="flex items-center gap-2 max-lg:swipe-row swipe-pad-page lg:contents">
        <FilterPill label="ผู้เขียน" value={f.writer} options={options.writers} onChange={(writer) => go({ writer })} />
        <FilterPill label="ประเภท" value={f.atype} options={options.types} onChange={(atype) => go({ atype })} />
        <FilterPill label="โปรเจกต์" value={f.project} options={options.projects} onChange={(project) => go({ project })} />
        <FilterPill label="เดือนที่เผยแพร่" value={f.month} options={options.months} onChange={(month) => go({ month })} />
        <MineToggle on={f.mine} onToggle={() => go({ mine: !f.mine })} />
        <ArchiveToggle on={f.archive} onToggle={() => go({ archive: !f.archive, project: "" })} pillClass={pill} onClass={pillOn} idleClass={pillIdle} />
      </div>
    </div>
  );
}

const stageDot = (status) => TASK_STAGES.find((s) => s.key === statusStage("article", status))?.dot ?? "bg-fg-muted";

const COLUMNS = [
  { label: "บทความ", width: "" },
  { label: "ผู้เขียน", width: "w-[170px]" },
  { label: "หลักสูตรที่เกี่ยวข้อง", width: "w-[200px]" },
  { label: "ชิ้นงาน", width: "w-[110px]" },
  { label: "กำหนดเผยแพร่", width: "w-[130px]" },
  { label: "สถานะ", width: "w-[150px]" },
];

const FOOTNOTE = "\"ชิ้นงาน\" = Related Assets ที่ถึงสถานะสุดท้ายแล้ว / ทั้งหมด (ขับสถานะ รอชิ้นงาน) · คลิกแถว = เปิด Task Detail · กลุ่ม ยกเลิก ซ่อนไว้";

/** The grouped table card + the footnote. */
export function ArticleTable({ data }) {
  const { sp, go } = useUrlParams();
  const f = parseArticleFilters(sp);
  const filtered = hasArticleFilters(f);
  return (
    <GroupedTable
      label="บทความ"
      data={data}
      groupDefaults={ARTICLE_GROUPS}
      columns={COLUMNS}
      dotFor={stageDot}
      empty={{ text: filtered ? "ไม่พบบทความที่ตรงกับตัวกรอง" : "ยังไม่มีบทความ", filtered }}
      onClear={() => go({ q: "", writer: "", atype: "", project: "", month: "", mine: false })}
      footnote={FOOTNOTE}
      renderCard={(row, href) => <ArticleCard key={row.id} row={row} href={href} />}
      renderRow={(row, href) => (
        <RowShell key={row.id}>
          <TitleCell row={row} href={href} chip={row.articleType} chipClass="bg-brand-500/15 text-accent-fg" />
          <PersonCell person={row.writer} />
          <TextCell text={row.related} title={row.related ?? undefined} />
          <AssetsCell assets={row.assets} />
          <td className={`${td} text-sm text-fg`}>{row.dueLabel || <span className="text-fg-muted">—</span>}</td>
          <StatusCell row={row} />
        </RowShell>
      )}
    />
  );
}

/** Round 90 (< lg, Figma 583:1935): title · status pill, then small key–value chips. */
function ArticleCard({ row, href }) {
  const kv = [
    ["ผู้เขียน", row.writer?.name],
    ["หลักสูตร", row.related],
    ["ชิ้นงาน", row.assets?.text],
    ["กำหนดเผยแพร่", row.dueLabel],
  ];
  return (
    <li className="relative flex flex-col gap-2 rounded-[16px] border border-line bg-card p-3.5">
      <span className="flex items-start justify-between gap-2">
        <TaskOpenLink
          taskId={row.id}
          href={href}
          className="min-w-0 text-sm font-semibold break-words text-fg outline-none after:absolute after:inset-0 after:rounded-[16px] after:content-[''] focus-visible:outline-2 focus-visible:outline-brand-500"
        >
          {row.title}
        </TaskOpenLink>
        <span className="shrink-0">
          <StatusChip status={row.group} label={row.statusLabel} />
        </span>
      </span>
      <span className="flex flex-wrap gap-1.5">
        {kv.map(([k, v]) => (
          <span key={k} className="inline-flex max-w-full items-center gap-1 rounded-full bg-card-inset px-2 py-0.5 text-caption">
            <span className="text-fg-muted">{k}</span>
            <span className="truncate font-medium text-fg">{v || "—"}</span>
          </span>
        ))}
      </span>
    </li>
  );
}

/** First-visit fallback: the toolbar + the table card with the same row heights. */
export const ArticleManagementSkeleton = () => <TableSkeleton label="กำลังโหลดบทความ" />;
