import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { FilterMenu } from "@/components/library/LibraryControls";
import { LiveRefresh } from "@/components/live/useLiveRefresh";
import { StatusChip } from "@/components/projects/ProjectBits";
import PlanVsPublishedChart from "@/components/reports/PlanVsPublishedChart";
import { RememberReport } from "@/components/reports/recentReports";
import ReportShell, { BarList, KpiCard, KpiRow, Panel } from "@/components/reports/shell/ReportShell";
import ReportSkeleton from "@/components/reports/shell/ReportSkeleton";
import PlatformIcon from "@/components/tasks/PlatformIcon";
import TaskDetailPanel from "@/components/tasks/TaskDetailPanel";
import TaskOpenLink from "@/components/tasks/TaskOpenLink";
import { requireFullReport } from "@/lib/reports/access";
import { parsePeriod, reportUrl } from "@/lib/reports/period";
import { PUBLISHING_BASE, loadPublishingReport, parsePublishingFilters } from "@/lib/reports/publishing";

export const metadata = {
  title: "Publishing Report · 9Expert Studio",
};

const QUESTION = "โพสต์ตามแผนครบไหม อะไรเลื่อนออกไป และติดอะไร?";
const TABLE_ROWS = 10;

// Publishing Report (round 78, Figma 537:427) — Manager / superadmin only
// (requireFullReport; the /reports layout checks too). Data and metric rules:
// lib/reports/publishing.js. Period + filters live in the URL; rows open Task
// Detail here (?task=); the round-75 live refresh keeps it current.
export default function PublishingReportPage({ searchParams }) {
  return (
    <>
      <Suspense fallback={<ReportSkeleton />}>
        <Publishing searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={null}>
        <TaskDetailPanel />
        <LiveRefresh scope="global" />
      </Suspense>
    </>
  );
}

async function Publishing({ searchParams }) {
  const { me } = await requireFullReport();
  await connection();
  const sp = await searchParams;
  const p = parsePeriod(sp);
  const f = parsePublishingFilters(sp);
  const d = await loadPublishingReport(p, f);
  const all = sp?.all === "1";
  const rows = all ? d.rows : d.rows.slice(0, TABLE_ROWS);

  return (
    <ReportShell
      name="Publishing Report"
      question={QUESTION}
      period={p}
      exportData={d.exportData}
      footerAt={d.asOf}
      filters={d.filterMenus.map((m) => (
        <FilterMenu key={m.key} label={m.label} active={m.active} options={m.options} />
      ))}
    >
      <RememberReport userId={String(me._id)} id="publishing" />
      <KpiRow>
        {d.kpis.map((k) => (
          <KpiCard key={k.key} label={k.label} value={typeof k.value === "number" ? k.value.toLocaleString("en-US") : k.value} unit={k.unit} compare={k.compare} />
        ))}
      </KpiRow>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Panel title="แผน vs เผยแพร่จริง" sub="รายสัปดาห์">
          <PlanVsPublishedChart weeks={d.weeks} />
        </Panel>
        <Panel title="เผยแพร่แยกตามแพลตฟอร์ม" sub="จำนวนโพสต์ในช่วงนี้ (โพสต์หลายแพลตฟอร์มนับทุกแพลตฟอร์ม)">
          <BarList rows={d.platformRows} empty="ยังไม่มีโพสต์ที่เผยแพร่ในช่วงนี้" />
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <Panel title="ยังไม่เผยแพร่ แยกตามสถานะ" sub={`${d.notPublishedTotal} โพสต์ที่ Due อยู่ในช่วงนี้`}>
          <BarList rows={d.statusRows} max={Math.max(d.notPublishedTotal, 1)} empty="ทุกโพสต์ในช่วงนี้เผยแพร่แล้ว" />
        </Panel>
        <Panel
          title="โพสต์ที่เลื่อน / ค้าง"
          sub="เรียงจากเลยกำหนดนานที่สุด"
          aside={
            d.rows.length > TABLE_ROWS && (
              <Link
                href={reportUrl(PUBLISHING_BASE, p, d.filters, all ? {} : { all: "1" })}
                scroll={false}
                className="text-sm font-semibold text-[#ff5100] hover:underline focus-visible:outline-2 focus-visible:outline-brand-500"
              >
                {all ? "แสดงน้อยลง" : `ดูทั้งหมด (${d.tableTotal})`}
              </Link>
            )
          }
        >
          {rows.length === 0 ? (
            <p className="py-8 text-center text-sm text-fg-muted">ไม่มีโพสต์ที่เลยกำหนดในช่วงนี้</p>
          ) : (
            <div className="overflow-x-auto rounded-[14px] border border-line">
              <table className="w-full min-w-[640px] text-left text-sm max-lg:[&_tr>*:first-child]:sticky max-lg:[&_tr>*:first-child]:left-0 max-lg:[&_tr>*:first-child]:z-[1] max-lg:[&_tr>*:first-child]:bg-card relative">
                <thead className="bg-card-inset text-xs text-fg-muted">
                  <tr>
                    <th scope="col" className="px-3 py-2.5 font-semibold">โพสต์</th>
                    <th scope="col" className="px-3 py-2.5 font-semibold">แพลตฟอร์ม</th>
                    <th scope="col" className="px-3 py-2.5 font-semibold">Due</th>
                    <th scope="col" className="px-3 py-2.5 font-semibold">สถานะ</th>
                    <th scope="col" className="px-3 py-2.5 font-semibold">เลยมา</th>
                    <th scope="col" className="px-3 py-2.5 font-semibold">ติดที่</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="border-t border-line-subtle hover:bg-card-inset/60">
                      <td className="max-w-[16rem] px-3 py-3">
                        <TaskOpenLink taskId={r.id} href={r.href} className="line-clamp-2 font-medium text-fg hover:underline focus-visible:outline-2 focus-visible:outline-brand-500">
                          {r.title}
                        </TaskOpenLink>
                      </td>
                      <td className="px-3 py-3">
                        <span className="flex items-center gap-1.5">
                          {r.platforms.length === 0 && <span className="text-fg-muted">—</span>}
                          {r.platforms.map((x) => (
                            <span key={x.id} title={x.label} className="inline-flex">
                              <PlatformIcon icon={x.icon} size={16} />
                              <span className="sr-only">{x.label}</span>
                            </span>
                          ))}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-fg tabular-nums">{r.due}</td>
                      <td className="px-3 py-3">
                        <StatusChip status={r.group} label={r.statusLabel} />
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 font-semibold text-danger tabular-nums">{r.lateText}</td>
                      <td className="px-3 py-3 text-fg">{r.blocking.length ? r.blocking.map((b) => <span key={b} className="block whitespace-nowrap">{b}</span>) : <span className="text-fg-muted">—</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>
    </ReportShell>
  );
}
