import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import Cover from "@/components/library/Cover";
import { FilterMenu } from "@/components/library/LibraryControls";
import { LiveRefresh } from "@/components/live/useLiveRefresh";
import CreateTaskDrawer from "@/components/projects/CreateTaskDrawer";
import { RememberReport } from "@/components/reports/recentReports";
import ReportShell, { ColumnBars, KpiCard, KpiRow, Panel } from "@/components/reports/shell/ReportShell";
import ReportSkeleton from "@/components/reports/shell/ReportSkeleton";
import TaskDetailPanel from "@/components/tasks/TaskDetailPanel";
import TaskOpenLink from "@/components/tasks/TaskOpenLink";
import TypeCapsule from "@/components/tasks/TypeCapsule";
import { STANDALONE_PROJECT, canCreateTask, getProjectViewer } from "@/lib/projects/access";
import { parseTaskFilters } from "@/lib/projects/filters";
import { loadManagementDrawer } from "@/lib/projects/queries";
import { requireFullReport } from "@/lib/reports/access";
import { INVENTORY_BASE, loadInventory, parseInventoryFilters } from "@/lib/reports/inventory";
import { reportUrl } from "@/lib/reports/period";

export const metadata = {
  title: "Content Inventory · 9Expert Studio",
};

const QUESTION = "ชิ้นงานไหนเสร็จแล้วแต่ยังไม่ถูกนำไปใช้ และค้างมานานแค่ไหน?";
const ORANGE = "#ff6b00";
const TABLE_ROWS = 10;
const CREATE_BUTTON_ID = "inventory-create-post";

// Content Inventory (round 80, Figma 541:427) — Manager / superadmin only. The state
// as of today (no period). Data and the "ใช้แล้ว" rule: lib/reports/inventory.js.
// A row opens Task Detail here (?task=); "สร้างโพสต์" opens the Post create drawer
// (?newTask=1&fromAsset=<id>) prefilled with the item — nothing is saved before Save.
export default function InventoryPage({ searchParams }) {
  return (
    <>
      <Suspense fallback={<ReportSkeleton />}>
        <Inventory searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={null}>
        <TaskDetailPanel />
        <LiveRefresh scope="global" />
      </Suspense>
      <Suspense fallback={null}>
        <PostDrawer searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function PostDrawer({ searchParams }) {
  const viewer = await getProjectViewer();
  if (!viewer) return null;
  const tf = parseTaskFilters(await searchParams);
  const [drawer, allowed] = await Promise.all([tf.newTask ? loadManagementDrawer(viewer, "post", tf) : null, canCreateTask(viewer, STANDALONE_PROJECT, "post")]);
  if (!allowed) return null;
  return (
    <CreateTaskDrawer
      drawer={drawer}
      projectId=""
      contentId=""
      projectName=""
      contentName=""
      allowedTypes={["post"]}
      returnFocusId={CREATE_BUTTON_ID}
      pageLabel="Content Inventory"
      fixedType="post"
    />
  );
}

async function Inventory({ searchParams }) {
  const { me } = await requireFullReport();
  await connection();
  const sp = await searchParams;
  const d = await loadInventory(parseInventoryFilters(sp));
  const all = sp?.all === "1";
  const rows = all ? d.rows : d.rows.slice(0, TABLE_ROWS);
  const top = Math.max(1, ...d.byType.map((r) => r.total));

  return (
    <ReportShell
      name="Content Inventory"
      question={QUESTION}
      statusLine={d.statusLine}
      exportData={d.exportData}
      footerAt={d.asOf}
      source="“ใช้แล้ว” = ถูกผูกเป็น Related Asset ของ Post/Article ใดก็ได้ที่ยังไม่ยกเลิก (ทุกโปรเจกต์และงานเดี่ยว) — กฎเดียวกับ Content Library"
      filters={d.filterMenus.map((m) => (
        <FilterMenu key={m.key} label={m.label} active={m.active} options={m.options} />
      ))}
    >
      <RememberReport userId={String(me._id)} id="inventory" />
      <KpiRow>
        {d.kpis.map((k) => (
          <KpiCard key={k.key} label={k.label} value={k.value.toLocaleString("en-US")} unit={k.unit} compare={k.note ? { tone: k.warn ? "bad" : "flat", text: k.note } : null} />
        ))}
      </KpiRow>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Panel
          title="ใช้แล้ว vs ยังไม่ใช้ แยกตามประเภท"
          sub={`จำนวนชิ้น · ตัวเลข = ยังไม่ใช้ / ทั้งหมด · Article ในคลัง ${d.articles.total} ชิ้น (เผยแพร่แล้วทุกชิ้น; ถูกผูกใช้แล้ว ${d.articles.used})`}
        >
          {d.byType.length === 0 ? (
            <p className="py-6 text-center text-sm text-fg-muted">ยังไม่มีชิ้นงานในคลัง</p>
          ) : (
            <>
              <ul className="flex gap-4 text-xs text-fg-muted" aria-hidden="true">
                <li className="flex items-center gap-1.5">
                  <span className="size-2.5 rounded-[3px] bg-fg" />
                  ใช้แล้ว
                </li>
                <li className="flex items-center gap-1.5">
                  <span className="size-2.5 rounded-[3px]" style={{ backgroundColor: ORANGE }} />
                  ยังไม่ใช้
                </li>
              </ul>
              <ul className="flex flex-col gap-3">
                {d.byType.map((r) => (
                  <li key={r.key} className="flex items-center gap-3 text-sm" title={`ใช้แล้ว ${r.used} · ยังไม่ใช้ ${r.unused}`}>
                    <span className="w-24 shrink-0">
                      <TypeCapsule type={r.type} size="xs" icon={false} />
                    </span>
                    <span className="flex h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-track" aria-hidden="true">
                      <span className="block h-full bg-fg" style={{ width: `${(r.used / top) * 100}%` }} />
                      <span className="block h-full" style={{ width: `${(r.unused / top) * 100}%`, backgroundColor: ORANGE }} />
                    </span>
                    <span className="w-16 shrink-0 text-right font-semibold text-fg tabular-nums">
                      {r.unused} / {r.total}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Panel>
        <Panel title="อายุชิ้นงานที่ยังไม่ใช้" sub={`นับจากวันที่เสร็จ · ${d.unusedTotal} ชิ้น`}>
          {d.unusedTotal === 0 ? <p className="py-6 text-center text-sm text-fg-muted">ทุกชิ้นถูกใช้แล้ว</p> : <ColumnBars rows={d.ages} unit="ชิ้น" height={170} />}
        </Panel>
      </div>

      <Panel
        title="ชิ้นงานที่ยังไม่ถูกใช้"
        sub="เรียงจากค้างนานที่สุด · กด “สร้างโพสต์” เพื่อเปิดฟอร์ม Post พร้อมผูกชิ้นงานนี้เป็น Related Asset"
        aside={
          d.rows.length > TABLE_ROWS && (
            <Link href={reportUrl(INVENTORY_BASE, { period: "30d" }, d.filters, all ? {} : { all: "1" })} scroll={false} className="text-sm font-semibold text-[#ff5100] hover:underline focus-visible:outline-2 focus-visible:outline-brand-500">
              {all ? "แสดงน้อยลง" : `ดูทั้งหมด (${d.rows.length})`}
            </Link>
          )
        }
      >
        {rows.length === 0 ? (
          <p className="py-8 text-center text-sm text-fg-muted">ไม่มีชิ้นงานที่ยังไม่ถูกใช้</p>
        ) : (
          <div className="overflow-x-auto rounded-[14px] border border-line">
            <table className="w-full min-w-[980px] text-left text-sm max-lg:[&_tr>*:first-child]:sticky max-lg:[&_tr>*:first-child]:left-0 max-lg:[&_tr>*:first-child]:z-[1] max-lg:[&_tr>*:first-child]:bg-card relative">
              <thead className="bg-card-inset text-xs text-fg-muted">
                <tr>
                  {["ชิ้นงาน", "Type", "Folder ID", "Course / Program / Skill", "เสร็จเมื่อ", "ค้างมา", ""].map((h, i) => (
                    <th key={i} scope="col" className="px-3 py-2.5 font-semibold">
                      {h || <span className="sr-only">สร้างโพสต์</span>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.id} className="border-t border-line-subtle hover:bg-card-inset/60">
                    <td className="px-3 py-2.5">
                      <TaskOpenLink taskId={r.id} href={r.href} className="flex min-w-0 items-center gap-3 font-medium text-fg hover:underline focus-visible:outline-2 focus-visible:outline-brand-500">
                        <Cover item={r} variant="thumb" className="h-9 w-16 shrink-0 rounded-[8px]" />
                        <span className="line-clamp-2">{r.title}</span>
                      </TaskOpenLink>
                    </td>
                    <td className="px-3 py-2.5">
                      <TypeCapsule type={r.type} size="xs" icon={false} />
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-fg tabular-nums">{r.folderId || "—"}</td>
                    <td className="max-w-[14rem] truncate px-3 py-2.5 text-fg">{r.related || "—"}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-fg">{r.doneLabel}</td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${
                          r.ageDays > 90 ? "bg-danger/12 text-danger" : r.ageDays > 30 ? "bg-[#ff6b00]/12 text-[#c2410c] dark:text-[#ff9a52]" : "bg-track text-fg-muted"
                        }`}
                      >
                        {r.ageDays == null ? "—" : `${r.ageDays} วัน`}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <Link
                        id={i === 0 ? CREATE_BUTTON_ID : undefined}
                        href={r.createHref}
                        scroll={false}
                        className="inline-flex min-h-9 items-center whitespace-nowrap rounded-[10px] border border-line bg-card px-3 text-xs font-semibold text-fg hover:bg-card-inset focus-visible:outline-2 focus-visible:outline-brand-500"
                      >
                        สร้างโพสต์
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </ReportShell>
  );
}
