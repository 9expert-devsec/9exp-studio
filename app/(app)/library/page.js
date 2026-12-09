import { Suspense } from "react";
import FilterChip from "@/components/ui/FilterChip";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LayoutGrid, Library, Rows3 } from "lucide-react";
import { FilterMenu, LibrarySearch, LibraryViewToggle } from "@/components/library/LibraryControls";
import { LibraryDetail, LibraryGrid, LibraryTable } from "@/components/library/LibraryViews";
import TaskDetailPanel from "@/components/tasks/TaskDetailPanel";
import PageHeader from "@/components/ui/PageHeader";
import { loadLibrary } from "@/lib/library/loader";
import { LIBRARY_TYPES, NO_PROJECT, SORTS, TYPE_LABEL, libraryQuery, parseLibraryParams } from "@/lib/library/rules";
import { getProjectViewer } from "@/lib/projects/access";

export const metadata = {
  title: "Content Library · 9Expert Studio",
};

// Content Library (round 69, Figma 462:96 table · 461:96 grid + panel): FINISHED
// work only — Clip / Graphic เสร็จสมบูรณ์, Photo พร้อมใช้งาน, Article เผยแพร่แล้ว —
// from every project and standalone task (งานเดี่ยว). Every signed-in user may
// browse it (no earlier access rule existed for this menu). All state is in the
// URL (lib/library/rules.js): view, search, filters, sort, rows shown, the open
// item (?item=) — and ?task= opens the existing Task Detail panel on top
// (read-only for a library item the viewer's projects don't include).
export default function LibraryPage({ searchParams }) {
  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-5">
      <PageHeader
        title="Content Library"
        inlineActions
        actions={
          // Round 89: below lg the list / grid toggle sits beside the H1 (URL state).
          <Suspense fallback={null}>
            <LibraryViewToggle />
          </Suspense>
        }
      >
        <p className="-mt-1 text-sm text-fg-muted">เฉพาะผลงานที่เสร็จแล้ว พร้อมนำไปใช้ซ้ำ · จากทุกโปรเจกต์และงานเดี่ยว</p>
      </PageHeader>
      <Suspense fallback={<LibrarySkeleton />}>
        <LibraryData searchParams={searchParams} />
      </Suspense>
      <p className="px-1 text-xs text-fg-muted">ภาพปก Clip: ใช้ภาพจาก Graphic ที่ผูกกันก่อน · ถ้าไม่มี ใช้ปกสำรอง (สีประเภท + Folder ID + ชื่อคลิป)</p>
      <Suspense fallback={null}>
        <TaskDetailPanel />
      </Suspense>
    </div>
  );
}

const href = (p, patch) => `/library${libraryQuery(p, patch)}`;

async function LibraryData({ searchParams }) {
  const viewer = await getProjectViewer();
  if (!viewer) redirect("/login");
  const p = parseLibraryParams(await searchParams);
  const data = await loadLibrary(p);
  const f = data.facets;
  const pick = (list, cur) => list.find((x) => String(x.value) === String(cur))?.label;

  const typeChips = [{ key: "", label: "ทั้งหมด", n: data.counts.all }, ...LIBRARY_TYPES.map((t) => ({ key: t, label: TYPE_LABEL[t], n: data.counts[t] }))];
  const menu = (cur, list, key, allLabel) => [
    { label: allLabel, href: href(p, { [key]: "" }), on: !cur },
    ...list.map((o) => ({ label: o.label, href: href(p, { [key]: o.value }), on: String(cur) === String(o.value) })),
  ];

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <LibrarySearch q={p.q} baseQuery={libraryQuery(p, { q: "" })} />
        <nav aria-label="มุมมอง" className="inline-flex shrink-0 gap-0.5 rounded-[12px] bg-track p-1 max-lg:hidden">
          {[
            ["table", "ตาราง", Rows3],
            ["grid", "กริด", LayoutGrid],
          ].map(([k, label, Icon]) => (
            <Link
              key={k}
              href={href(p, { view: k })}
              scroll={false}
              aria-current={p.view === k ? "true" : undefined}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-[9px] px-3.5 text-sm font-semibold transition-colors ${
                p.view === k ? "bg-card text-fg shadow-sm" : "text-fg-muted hover:text-fg"
              }`}
            >
              <Icon className="size-4" aria-hidden="true" />
              {label}
            </Link>
          ))}
        </nav>
      </div>

      {/* Round 89: below lg both chip rows scroll sideways (bottom-sheet menus). */}
      <div className="flex flex-wrap items-center justify-between gap-3 max-lg:flex-col max-lg:flex-nowrap max-lg:items-stretch max-lg:gap-2 max-lg:[&>*]:min-w-0">
        <nav aria-label="ประเภทผลงาน" className="no-scrollbar flex gap-2 max-lg:-mx-4 max-lg:overflow-x-auto max-lg:px-4 md:max-lg:-mx-[26px] md:max-lg:px-[26px] lg:flex-wrap">
          {typeChips.map((c) => (
            <FilterChip key={c.key || "all"} href={href(p, { type: c.key })} active={p.type === c.key} count={c.n}>
              {c.label}
            </FilterChip>
          ))}
        </nav>
        <div className="no-scrollbar flex items-center gap-2 max-lg:-mx-4 max-lg:overflow-x-auto max-lg:px-4 md:max-lg:-mx-[26px] md:max-lg:px-[26px] lg:flex-wrap">
          <FilterMenu label={p.rel ? pick(f.related, p.rel) ?? "Course / Program / Skill" : "Course / Program / Skill"} active={!!p.rel} options={menu(p.rel, f.related, "rel", "ทั้งหมด")} />
          <FilterMenu label={p.platform ? pick(f.platforms, p.platform) ?? "Platform" : "Platform"} active={!!p.platform} options={menu(p.platform, f.platforms, "platform", "ทุก Platform")} />
          <FilterMenu label={p.project ? pick(f.projects, p.project) ?? "โปรเจกต์" : "โปรเจกต์"} active={!!p.project} options={menu(p.project, f.projects, "project", "ทุกโปรเจกต์")} />
          <FilterMenu
            label={p.year ? `ปี: ${p.year}` : "ปี: ทั้งหมด"}
            active={!!p.year}
            options={menu(p.year, f.years.map((y) => ({ value: y, label: String(y) })), "year", "ทุกปี")}
          />
          <FilterMenu
            label={`เรียง: ${SORTS.find((s) => s.key === p.sort)?.label ?? "ตามคอลัมน์"}`}
            active={false}
            options={SORTS.map((s) => ({ label: s.label, href: href(p, { sort: s.key }), on: p.sort === s.key }))}
          />
        </div>
      </div>

      {data.empty ? (
        <Empty text="ยังไม่มีผลงานที่เสร็จแล้วในคลัง — งานจะเข้ามาที่นี่เมื่อถึงสถานะเสร็จสมบูรณ์ / พร้อมใช้งาน / เผยแพร่แล้ว" />
      ) : (
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
          <div className="min-w-0 flex-1">
            {data.rows.length === 0 ? (
              <Empty text={`ไม่พบผลงานที่ตรงกับ${p.q ? ` “${p.q}”` : "ตัวกรองนี้"}`} reset={href({ ...p, item: "" }, { q: "", type: "", rel: "", platform: "", project: "", year: null })} />
            ) : p.view === "grid" ? (
              <LibraryGrid p={p} data={data} />
            ) : (
              <LibraryTable p={p} data={data} />
            )}
          </div>
          {data.selected && <LibraryDetail p={p} item={data.selected} />}
        </div>
      )}
    </>
  );
}

function Empty({ text, reset }) {
  return (
    <section className="flex flex-col items-center gap-3 rounded-[20px] border border-line bg-card px-6 py-14 text-center">
      <Library className="size-8 text-fg-muted" aria-hidden="true" />
      <p className="max-w-md text-sm text-fg-muted">{text}</p>
      {reset && (
        <Link href={reset} className="rounded-full border border-line px-3.5 py-1.5 text-sm font-semibold text-fg hover:bg-card-inset">
          ล้างตัวกรอง
        </Link>
      )}
    </section>
  );
}

function LibrarySkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-hidden="true">
      <span className="h-11 w-full animate-pulse rounded-[14px] bg-track" />
      <span className="h-9 w-2/3 animate-pulse rounded-full bg-track" />
      <div className="flex flex-col gap-2 rounded-[20px] border border-line bg-card p-3">
        {Array.from({ length: 8 }, (_, i) => (
          <span key={i} className="h-12 animate-pulse rounded-[10px] bg-track" />
        ))}
      </div>
    </div>
  );
}
