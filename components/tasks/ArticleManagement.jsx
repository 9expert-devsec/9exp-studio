"use client";

// Article Management (round 63, Figma 456:2095): every Article, in and out of
// projects (lib/tasks/articles.js). Pinned shell (rounds 52 / 62.1): the page
// header and this toolbar stay put; the table card fills the rest and scrolls
// INSIDE its frame (thin themed scrollbar), the column header sticky.
//
// Filters live in the URL only (lib/tasks/articleFilters.js; the controls and
// the grouped table are shared with Post Management since round 64:
// components/tasks/ManagementTable.jsx). Rows are grouped by status
// (collapsible; ยังไม่เริ่ม and เผยแพร่แล้ว start collapsed; ยกเลิก is never
// listed). A row opens the Task Detail panel here (?task=<id>, every other param kept).

import { ARTICLE_GROUPS, hasArticleFilters, parseArticleFilters } from "@/lib/tasks/articleFilters";
import { TASK_STAGES, statusStage } from "@/lib/tasks/types";
import {
  AssetsCell,
  FilterPill,
  GroupedTable,
  MineToggle,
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
      <FilterPill label="ผู้เขียน" value={f.writer} options={options.writers} onChange={(writer) => go({ writer })} />
      <FilterPill label="ประเภท" value={f.atype} options={options.types} onChange={(atype) => go({ atype })} />
      <FilterPill label="โปรเจกต์" value={f.project} options={options.projects} onChange={(project) => go({ project })} />
      <FilterPill label="เดือนที่เผยแพร่" value={f.month} options={options.months} onChange={(month) => go({ month })} />
      <MineToggle on={f.mine} onToggle={() => go({ mine: !f.mine })} />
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

/** First-visit fallback: the toolbar + the table card with the same row heights. */
export const ArticleManagementSkeleton = () => <TableSkeleton label="กำลังโหลดบทความ" />;
