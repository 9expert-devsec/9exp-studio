// Content Library views (round 69), server-rendered: the table (default), the grid
// and the detail panel. Every link is built from the URL state
// (lib/library/rules.js libraryQuery). A row / card opens the panel (?item=);
// "เปิด Task" opens Task Detail (?task=, components/tasks/TaskDetailPanel).

import { ArchiveBadge, LegacyBadge } from "@/components/archive/ArchiveBits";
import Link from "next/link";
import { ArrowDown, ArrowUp, ChevronLeft, ExternalLink, FileText, X } from "lucide-react";
import PlatformIcon from "@/components/tasks/PlatformIcon";
import { StatusChip } from "@/components/projects/ProjectBits";
import Cover from "@/components/library/Cover";
import LightboxImage from "@/components/ui/LightboxImage";
import { CopyPathButton } from "@/components/library/LibraryControls";
import UseAsAssetButton from "@/components/library/UseAsAssetButton";
import { COLUMN_SORTS, PAGE_SIZE, TYPE_LABEL, libraryQuery } from "@/lib/library/rules";
import TypeCapsule from "@/components/tasks/TypeCapsule";
import { withSearchParams } from "@/lib/tasks/panelUrl";

const href = (p, patch) => `/library${libraryQuery(p, patch)}`;
/** Opens Task Detail (?task=) over the library, every other param kept. */
const taskHref = (p, id) => `/library${withSearchParams(libraryQuery(p, {}), { task: id })}`;

/** Round 74: the task-type capsule (lib/tasks/typeStyles.js). */
export function TypeChip({ type }) {
  return <TypeCapsule type={type} label={TYPE_LABEL[type]} size="xs" />;
}

/** Round 93: "ใช้แล้ว N" — on every row / card that is used (nothing at 0). */
function UsedChip({ n, className = "" }) {
  if (!n) return null;
  return (
    <span className={`inline-flex shrink-0 items-center rounded-full bg-success/15 px-2 py-0.5 text-caption font-semibold text-success ${className}`}>
      ใช้แล้ว {n}
    </span>
  );
}

/** One Post / Article that uses the item: platform (Article: document) · title → Task Detail · status · date · project. */
function UsageRow({ p, u }) {
  return (
    <li>
      <Link href={taskHref(p, u.id)} scroll={false} className="flex items-start gap-2.5 rounded-[10px] px-2 py-2 hover:bg-card-inset focus-visible:outline-2 focus-visible:outline-brand-500">
        <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center" aria-hidden="true">
          {u.type === "article" ? <FileText className="size-4 text-fg-muted" /> : <PlatformIcon icon={u.platform?.icon ?? "other"} size={16} />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-sm font-medium text-fg">{u.title}</span>
            <StatusChip status={u.group} label={u.statusLabel} />
          </span>
          <span className="mt-0.5 block truncate text-meta text-fg-muted">
            {[u.whenLabel, u.projectName].filter(Boolean).join(" · ")}
          </span>
        </span>
      </Link>
    </li>
  );
}

const relatedText = (r) => (r ? `${r.typeLabel} · ${r.name || r.code}` : "—");

function LocationCell({ item, compact = false }) {
  if (item.type === "article") {
    return item.articleUrl ? (
      <a
        href={item.articleUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="relative z-10 inline-flex items-center gap-1 text-sm font-semibold text-[#ff5100] hover:underline"
      >
        ลิงก์บทความ <ExternalLink className="size-3.5" aria-hidden="true" />
      </a>
    ) : (
      <span className="text-fg-muted">—</span>
    );
  }
  if (!item.fileLocation) return <span className="text-fg-muted">—</span>;
  return (
    <span className={`flex min-w-0 items-center gap-2 ${compact ? "" : "max-w-64"}`}>
      <span className="min-w-0 truncate font-mono text-xs text-fg-muted" title={item.fileLocation}>
        {item.fileLocation}
      </span>
      <CopyPathButton value={item.fileLocation} />
    </span>
  );
}

function SortHeader({ p, col, label, className = "" }) {
  const [asc, desc] = COLUMN_SORTS[col];
  const on = p.sort === asc || p.sort === desc;
  const next = p.sort === asc ? desc : asc;
  const Arrow = p.sort === asc ? ArrowUp : ArrowDown;
  return (
    <th scope="col" aria-sort={on ? (p.sort === asc ? "ascending" : "descending") : "none"} className={`px-3 py-2.5 text-left text-xs font-semibold text-fg-muted ${className}`}>
      <Link href={href(p, { sort: next })} scroll={false} className="inline-flex items-center gap-1 hover:text-fg">
        {label}
        {on && <Arrow className="size-3" aria-hidden="true" />}
      </Link>
    </th>
  );
}

function Footer({ p, data }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-fg-muted">
      <span>
        แสดง {data.rows.length.toLocaleString("en-US")} จาก {data.total.toLocaleString("en-US")} ·{" "}
        {/* Round 89: below lg every item is a card. */}
        <span className="lg:hidden">แตะการ์ด = เปิดผลงานรายละเอียด</span>
        <span className="max-lg:hidden">
          คลิก{p.view === "grid" ? "การ์ด" : "แถว"} = เปิดแผงรายละเอียด
          {p.view === "table" && " · เรียงตามคอลัมน์ได้"}
        </span>
      </span>
      {data.total > data.rows.length && (
        <Link href={href(p, { show: p.show + PAGE_SIZE })} scroll={false} className="rounded-full border border-line px-3 py-1 font-semibold text-fg hover:bg-card-inset">
          แสดงเพิ่ม ({Math.min(PAGE_SIZE, data.total - data.rows.length)})
        </Link>
      )}
    </div>
  );
}

/** Round 89 (< lg, Figma 583:1187): one card per item — thumb · title · type, then a tinted key–value block. */
function MobileLibraryCard({ p, i }) {
  const thumb = i.cover?.url ? "card" : "thumb";
  return (
    <li className="relative flex flex-col gap-3 rounded-[16px] border border-line bg-card p-3">
      <div className="flex gap-3">
        <Cover item={i} variant={thumb} className="h-16 w-24 shrink-0 rounded-[10px]" />
        <div className="min-w-0 flex-1">
          <Link
            href={href(p, { item: i.id })}
            scroll={false}
            className="line-clamp-2 text-sm font-semibold leading-snug text-fg after:absolute after:inset-0 after:rounded-[16px] after:content-[''] focus-visible:outline-2 focus-visible:outline-brand-500"
          >
            {i.title}
          </Link>
          <span className="mt-1 flex flex-wrap items-center gap-1.5 text-meta text-fg-muted">
            <TypeChip type={i.type} />
            {i.folderId && <span className="font-mono">{i.folderId}</span>}
            {i.archive && <ArchiveBadge />}
            <UsedChip n={i.usedCount} />
          </span>
        </div>
      </div>
      <dl className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 rounded-[12px] bg-card-inset px-3 py-2.5 text-meta">
        <dt className="text-fg-muted">โปรเจกต์</dt>
        <dd className="truncate text-fg">
          {i.projectName}
          {i.related ? ` · ${relatedText(i.related)}` : ""}
        </dd>
        <dt className="text-fg-muted">Platform</dt>
        <dd className="truncate text-fg">{i.platformText || "—"}</dd>
        <dt className="text-fg-muted">ทำโดย</dt>
        <dd className="truncate text-fg">{i.assigneeName}</dd>
        <dt className="text-fg-muted">เสร็จเมื่อ</dt>
        <dd className="text-fg">{i.doneLabel}</dd>
        <dt className="text-fg-muted">File</dt>
        <dd className="min-w-0">
          <LocationCell item={i} compact />
        </dd>
      </dl>
    </li>
  );
}

export function LibraryTable({ p, data }) {
  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-col gap-2.5 lg:hidden">
        {data.rows.map((i) => (
          <MobileLibraryCard key={i.id} p={p} i={i} />
        ))}
      </ul>
      <div className="overflow-x-auto rounded-[20px] border border-line bg-card max-lg:hidden">
        <table className="w-full min-w-[960px] text-sm">
          <thead className="bg-card-inset">
            <tr>
              <SortHeader p={p} col="name" label="ผลงาน" className="w-[300px]" />
              <SortHeader p={p} col="project" label="โปรเจกต์ · เกี่ยวข้อง" />
              <SortHeader p={p} col="platform" label="Platform" />
              <SortHeader p={p} col="assignee" label="ทำโดย" />
              <SortHeader p={p} col="done" label="เสร็จเมื่อ" />
              <th scope="col" className="px-3 py-2.5 text-left text-xs font-semibold text-fg-muted">File Location</th>
            </tr>
          </thead>
          <tbody>
            {data.rows.map((i) => {
              const on = p.item === i.id;
              return (
                <tr key={i.id} className={`relative border-t border-line-subtle transition-colors ${on ? "bg-[#fff4ec] dark:bg-brand-500/10" : "hover:bg-card-inset"}`}>
                  <td className="px-3 py-2.5">
                    <div className="flex min-w-0 items-center gap-3">
                      <Cover item={i} variant="thumb" className="h-10 w-16 shrink-0 rounded-[8px]" />
                      <div className="min-w-0">
                        <Link
                          href={href(p, { item: i.id })}
                          scroll={false}
                          aria-current={on ? "true" : undefined}
                          className="block truncate font-semibold text-fg after:absolute after:inset-0 after:content-[''] focus-visible:outline-2 focus-visible:outline-brand-500"
                          title={i.title}
                        >
                          {i.title}
                        </Link>
                        <span className="mt-0.5 flex items-center gap-1.5 text-xs text-fg-muted">
                          <TypeChip type={i.type} />
                          {i.folderId && <span className="font-mono">{i.folderId}</span>}
                          {i.archive && <ArchiveBadge />}
                          <UsedChip n={i.usedCount} />
                        </span>
                      </div>
                    </div>
                  </td>
                  <td className="max-w-56 px-3 py-2.5">
                    <span className="block truncate text-fg">{i.projectName}</span>
                    <span className="block truncate text-xs text-fg-muted">{relatedText(i.related)}</span>
                  </td>
                  <td className="max-w-40 px-3 py-2.5 text-fg-muted">
                    <span className="line-clamp-2">{i.platformText || "—"}</span>
                  </td>
                  <td className="px-3 py-2.5 text-fg">{i.assigneeName}</td>
                  <td className="px-3 py-2.5 whitespace-nowrap text-fg-muted">{i.doneLabel}</td>
                  <td className="px-3 py-2.5">
                    <LocationCell item={i} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Footer p={p} data={data} />
    </div>
  );
}

export function LibraryGrid({ p, data }) {
  return (
    <div className="flex flex-col gap-3">
      {/* Round 89: two columns on a phone too (Figma 583:1425). */}
      <ul className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {data.rows.map((i) => {
          const on = p.item === i.id;
          return (
            <li
              key={i.id}
              className={`relative flex min-w-0 flex-col overflow-hidden rounded-[18px] border-2 bg-card transition-colors ${on ? "border-[#ff5100]" : "border-line hover:border-fg-muted/40"}`}
            >
              <Cover item={i} variant="card" className="aspect-video w-full" />
              <div className="flex flex-col gap-1.5 p-2.5 sm:p-3">
                <span className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-fg-muted">
                  <TypeChip type={i.type} />
                  {i.folderId && <span className="font-mono">{i.folderId}</span>}
                  <UsedChip n={i.usedCount} />
                </span>
                <Link
                  href={href(p, { item: i.id })}
                  scroll={false}
                  aria-current={on ? "true" : undefined}
                  className="line-clamp-3 text-sm leading-snug font-semibold text-fg lg:line-clamp-2 after:absolute after:inset-0 after:content-[''] focus-visible:outline-2 focus-visible:outline-brand-500"
                >
                  {i.title}
                </Link>
                <span className="line-clamp-2 text-xs text-fg-muted lg:line-clamp-none lg:truncate">
                  {i.archive && <ArchiveBadge className="mr-1.5 align-middle" />}
                  {i.projectName} · {relatedText(i.related)}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
      <Footer p={p} data={data} />
    </div>
  );
}

function Row({ label, children }) {
  return (
    <div className="flex items-start justify-between gap-3 py-2 text-sm">
      <dt className="shrink-0 text-fg-muted">{label}</dt>
      <dd className="min-w-0 text-right text-fg">{children}</dd>
    </div>
  );
}

export function LibraryDetail({ p, item }) {
  const closeHref = href(p, { item: "" });
  return (
    // Round 89: below lg the same panel is a full-screen view (fixed over the page)
    // with a sub-page header and the two actions pinned at the bottom.
    <aside
      aria-label="รายละเอียดผลงาน"
      className="flex w-full flex-col gap-4 rounded-[20px] border border-line bg-card p-4 max-lg:fixed max-lg:inset-0 max-lg:z-40 max-lg:overflow-y-auto max-lg:overscroll-contain max-lg:rounded-none max-lg:border-0 max-lg:pt-0 max-lg:pb-0 lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)] lg:w-[340px] lg:shrink-0 lg:overflow-y-auto"
    >
      <div className="sticky top-0 z-10 -mx-4 flex h-14 shrink-0 items-center gap-2.5 border-b border-line bg-card px-4 lg:hidden">
        <Link
          href={closeHref}
          scroll={false}
          aria-label="Back"
          className="flex size-10 shrink-0 items-center justify-center rounded-[12px] border border-line text-fg hover:bg-card-inset focus-visible:outline-2 focus-visible:outline-brand-500"
        >
          <ChevronLeft className="size-5" aria-hidden="true" />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="truncate text-meta text-fg-muted">Content Library</p>
          <p className="truncate text-h3 text-fg">{item.title}</p>
        </div>
      </div>
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs text-fg-muted">
          <TypeChip type={item.type} />
          {item.folderId && <span className="font-mono">{item.folderId}</span>}
        </span>
        <Link href={closeHref} scroll={false} aria-label="ปิดแผงรายละเอียด" className="flex size-8 items-center justify-center rounded-full text-fg-muted hover:bg-card-inset hover:text-fg max-lg:hidden">
          <X className="size-4" aria-hidden="true" />
        </Link>
      </div>
      {/* Round 85: the whole image; click → full-size lightbox (the grid card only opens this panel). */}
      {item.images?.length ? (
        <LightboxImage images={item.images} caption={item.title} className="aspect-video w-full shrink-0 rounded-[14px]">
          {item.cover?.fromGraphic && (
            <span className="absolute bottom-2 left-2 rounded-[6px] bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold text-white">
              ภาพจาก Graphic {item.cover.fromGraphic}
            </span>
          )}
        </LightboxImage>
      ) : (
        <Cover item={item} variant="preview" className="aspect-video w-full rounded-[14px]" />
      )}
      <h2 className="text-lg leading-snug font-bold text-fg">{item.title}</h2>
      {item.archive && (
        <span className="-mt-2 flex flex-wrap items-center gap-1.5">
          <ArchiveBadge />
          <LegacyBadge text={item.legacyCode ? `AppSheet ${item.legacyCode}` : null} />
        </span>
      )}
      <dl className="divide-y divide-line-subtle">
        <Row label="โปรเจกต์">{item.projectId ? `${item.projectName}${item.contentName ? ` › ${item.contentName}` : ""}` : item.projectName}</Row>
        <Row label="เกี่ยวข้อง">{relatedText(item.related)}</Row>
        <Row label="Platform">{item.platformText || "—"}</Row>
        <Row label="ทำโดย">
          {item.assigneeName} · เสร็จ {item.doneLabel}
        </Row>
        {/* Round 93: "ใช้แล้ว N โพสต์" + every non-cancelled Post / Article using it (newest first). */}
        <Row label="ใช้ในโพสต์">
          <span className={item.usage.list.length ? "font-semibold text-success" : "text-fg-muted"}>{item.usage.summary}</span>
        </Row>
      </dl>
      {item.usage.list.length > 0 && (
        <div className="-mt-2">
          <ul aria-label="โพสต์ที่ใช้ผลงานนี้" className="flex flex-col">
            {item.usage.list.slice(0, 5).map((u) => (
              <UsageRow key={u.id} p={p} u={u} />
            ))}
          </ul>
          {item.usage.list.length > 5 && (
            <details className="group">
              <summary className="cursor-pointer list-none px-2 py-1.5 text-sm font-semibold text-[#ff5100] marker:content-none group-open:hidden">
                ดูทั้งหมด {item.usage.list.length}
              </summary>
              <ul className="flex flex-col">
                {item.usage.list.slice(5).map((u) => (
                  <UsageRow key={u.id} p={p} u={u} />
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
      <div className="flex flex-col gap-2 rounded-[14px] bg-card-inset p-3">
        <span className="text-xs font-semibold text-fg-muted">{item.type === "article" ? "ลิงก์บทความ" : "File Location"}</span>
        {item.type === "article" ? (
          <LocationCell item={item} compact />
        ) : item.fileLocation ? (
          <div className="flex items-start gap-2">
            <span className="min-w-0 flex-1 font-mono text-xs break-all text-fg">{item.fileLocation}</span>
            <CopyPathButton value={item.fileLocation} />
          </div>
        ) : (
          <span className="text-sm text-fg-muted">ยังไม่ได้ระบุ</span>
        )}
      </div>
      <div className="mt-auto flex gap-2 max-lg:sticky max-lg:bottom-0 max-lg:-mx-4 max-lg:border-t max-lg:border-line max-lg:bg-card max-lg:px-4 max-lg:pt-3 max-lg:pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <Link
          href={taskHref(p, item.id)}
          scroll={false}
          className="inline-flex min-h-10 flex-1 items-center justify-center rounded-[12px] border border-line px-3 text-sm font-semibold text-fg hover:bg-card-inset focus-visible:outline-2 focus-visible:outline-brand-500"
        >
          เปิด Task
        </Link>
        <UseAsAssetButton assetId={item.id} assetTitle={item.title} />
      </div>
    </aside>
  );
}
