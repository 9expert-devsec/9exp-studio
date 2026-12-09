import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { FilterMenu } from "@/components/library/LibraryControls";
import { LiveRefresh } from "@/components/live/useLiveRefresh";
import WeeklyChart from "@/components/reports/WeeklyChart";
import { RememberReport } from "@/components/reports/recentReports";
import ReportShell, { BarList, KpiCard, KpiRow, Panel, PersonCell, StackedRows, StageChip } from "@/components/reports/shell/ReportShell";
import ReportSkeleton from "@/components/reports/shell/ReportSkeleton";
import TaskDetailPanel from "@/components/tasks/TaskDetailPanel";
import TaskOpenLink from "@/components/tasks/TaskOpenLink";
import TypeCapsule from "@/components/tasks/TypeCapsule";
import { STAGE_COLOR } from "@/lib/reports/common";
import { requireFullReport } from "@/lib/reports/access";
import { parsePeriod, reportUrl } from "@/lib/reports/period";
import { TASKS_BASE, loadTaskReport, parseTaskFilters } from "@/lib/reports/taskReport";
import { TASK_STAGES } from "@/lib/tasks/types";

export const metadata = {
  title: "Task Report · 9Expert Studio",
};

const QUESTION = "งานเสร็จกี่ชิ้น ส่งมอบทันกำหนดไหม และแต่ละประเภทใช้เวลาเท่าไหร่?";
const TABLE_ROWS = 10;

// Task Report (round 79, Figma 539:453) — Manager / superadmin only. Data and metric
// rules: lib/reports/taskReport.js. Rows open Task Detail here (?task=).
export default function TaskReportPage({ searchParams }) {
  return (
    <>
      <Suspense fallback={<ReportSkeleton />}>
        <TaskReport searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={null}>
        <TaskDetailPanel />
        <LiveRefresh scope="global" />
      </Suspense>
    </>
  );
}

async function TaskReport({ searchParams }) {
  const { me } = await requireFullReport();
  await connection();
  const sp = await searchParams;
  const p = parsePeriod(sp);
  const d = await loadTaskReport(p, parseTaskFilters(sp));
  const all = sp?.all === "1";
  const rows = all ? d.rows : d.rows.slice(0, TABLE_ROWS);
  const stageSeries = TASK_STAGES.filter((s) => d.openSeries.includes(s.key)).map((s) => ({ key: s.key, label: s.label, color: STAGE_COLOR[s.key], opacity: s.key === "not_started" ? 0.35 : 1 }));

  return (
    <ReportShell
      name="Task Report"
      question={QUESTION}
      period={p}
      exportData={d.exportData}
      footerAt={d.asOf}
      filters={d.filterMenus.map((m) => (
        <FilterMenu key={m.key} label={m.label} active={m.active} options={m.options} />
      ))}
    >
      <RememberReport userId={String(me._id)} id="tasks" />
      <KpiRow>
        {d.kpis.map((k) => (
          <KpiCard key={k.key} label={k.label} value={typeof k.value === "number" ? k.value.toLocaleString("en-US") : k.value} unit={k.unit} compare={k.compare} hint={k.hint} />
        ))}
      </KpiRow>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Panel title="งานสร้าง vs งานเสร็จ" sub="รายสัปดาห์ · 8 สัปดาห์ล่าสุด">
          <WeeklyChart
            mode="line"
            data={d.weeks}
            series={[
              { key: "created", label: "สร้างใหม่", color: "var(--color-fg-muted)" },
              { key: "done", label: "เสร็จ", color: "var(--color-fg)" },
            ]}
          />
        </Panel>
        <Panel title="งานที่เสร็จ แยกตามประเภท" sub={`${d.doneTotal} งานในช่วงนี้`}>
          <BarList rows={d.doneByType.map((r) => ({ ...r, label: <TypeCapsule type={r.type} size="xs" icon={false} /> }))} empty="ยังไม่มีงานที่เสร็จในช่วงนี้" />
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Panel title="งานที่ยังเปิดอยู่ ตามกลุ่มสถานะ" sub="แยกตามประเภท · ไม่รวมงานที่เสร็จ (ตอนนี้)">
          <StackedRows rows={d.openRows.map((r) => ({ ...r, label: <TypeCapsule type={r.type} size="xs" icon={false} /> }))} series={stageSeries} empty="ไม่มีงานที่เปิดอยู่" />
        </Panel>
        <Panel title="เวลาเฉลี่ยจากเริ่มถึงเสร็จ" sub="หน่วย: วัน · งานที่เสร็จในช่วงนี้">
          {d.avgRows.length === 0 ? (
            <p className="py-6 text-center text-sm text-fg-muted">{d.doneTotal ? "งานที่เสร็จในช่วงนี้ยังไม่มีเวลาเริ่ม (ไม่มีการเปลี่ยนสถานะหรือ Start)" : "ยังไม่มีงานที่เสร็จในช่วงนี้"}</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {d.avgRows.map((r) => (
                <li key={r.key} className="flex items-center gap-3 text-sm">
                  <span className="w-24 shrink-0">
                    <TypeCapsule type={r.type} size="xs" icon={false} />
                  </span>
                  <span className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-track" aria-hidden="true">
                    <span className="block h-full rounded-full bg-fg" style={{ width: `${Math.max(2, (r.value / d.avgRows[0].value) * 100)}%` }} />
                  </span>
                  <span className="w-16 shrink-0 text-right font-semibold text-fg tabular-nums" title={`${r.n} งาน`}>
                    {r.value} วัน
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel
        title="งานเลยกำหนด"
        sub={`${d.overdueTotal} งาน · เรียงจากเลยนานที่สุด`}
        aside={
          d.rows.length > TABLE_ROWS && (
            <Link href={reportUrl(TASKS_BASE, p, d.filters, all ? {} : { all: "1" })} scroll={false} className="text-sm font-semibold text-[#ff5100] hover:underline focus-visible:outline-2 focus-visible:outline-brand-500">
              {all ? "แสดงน้อยลง" : `ดูทั้งหมด (${d.overdueTotal})`}
            </Link>
          )
        }
      >
        {rows.length === 0 ? (
          <p className="py-8 text-center text-sm text-fg-muted">ไม่มีงานที่เลยกำหนด</p>
        ) : (
          <div className="overflow-x-auto rounded-[14px] border border-line">
            <table className="w-full min-w-[900px] text-left text-sm max-lg:[&_tr>*:first-child]:sticky max-lg:[&_tr>*:first-child]:left-0 max-lg:[&_tr>*:first-child]:z-[1] max-lg:[&_tr>*:first-child]:bg-card relative">
              <thead className="bg-card-inset text-xs text-fg-muted">
                <tr>
                  {["Task", "Type", "โปรเจกต์", "ผู้รับผิดชอบ", "Due", "เลยมา", "สถานะ"].map((h) => (
                    <th key={h} scope="col" className="px-3 py-2.5 font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-t border-line-subtle hover:bg-card-inset/60">
                    <td className="max-w-[18rem] px-3 py-3">
                      <TaskOpenLink taskId={r.id} href={r.href} className="line-clamp-2 font-medium text-fg hover:underline focus-visible:outline-2 focus-visible:outline-brand-500">
                        {r.title}
                        {r.folderId && <span className="font-normal text-fg-muted"> ({r.folderId})</span>}
                      </TaskOpenLink>
                    </td>
                    <td className="px-3 py-3">
                      <TypeCapsule type={r.type} size="xs" />
                    </td>
                    <td className="max-w-[12rem] truncate px-3 py-3 text-fg">{r.project}</td>
                    <td className="px-3 py-3">
                      <PersonCell person={r.assignee} />
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-fg">{r.due}</td>
                    <td className="whitespace-nowrap px-3 py-3 font-semibold text-danger tabular-nums">{r.lateText}</td>
                    <td className="px-3 py-3">
                      <StageChip stage={r.stage} label={r.statusLabel} />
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
