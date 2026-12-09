import { Suspense } from "react";
import { connection } from "next/server";
import { FilterMenu } from "@/components/library/LibraryControls";
import { LiveRefresh } from "@/components/live/useLiveRefresh";
import { RememberReport } from "@/components/reports/recentReports";
import ReportShell, { BarList, KpiCard, KpiRow, Panel, PersonCell, StackedRows } from "@/components/reports/shell/ReportShell";
import ReportSkeleton from "@/components/reports/shell/ReportSkeleton";
import { requireFullReport } from "@/lib/reports/access";
import { LOAD_BANDS, loadWorkload, parseWorkloadFilters } from "@/lib/reports/workload";

export const metadata = {
  title: "Team Workload · 9Expert Studio",
};

const QUESTION = "ตอนนี้ใครงานล้น ใครยังรับงานเพิ่มได้?";

// Heatmap / bar colours per load band (% of the person's weekly hours). Light: grey →
// slate → navy → orange; dark: the same steps lifted so they read on a dark card.
const BAND = {
  low: "bg-card-inset text-fg",
  mid: "bg-[#cbd5e1] text-[#0f172a] dark:bg-[#334155] dark:text-white",
  high: "bg-[#475569] text-white dark:bg-[#94a3b8] dark:text-[#0f172a]",
  over: "bg-[#ff6b00] text-white",
};
const BAR = { low: "bg-fg", mid: "bg-fg", high: "bg-fg", over: "bg-[#ff6b00]" };

// Team Workload (round 80, Figma 540:427) — Manager / superadmin only. The state as
// of today (no period). Data and rules: lib/reports/workload.js.
export default function WorkloadPage({ searchParams }) {
  return (
    <>
      <Suspense fallback={<ReportSkeleton />}>
        <Workload searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={null}>
        <LiveRefresh scope="global" />
      </Suspense>
    </>
  );
}

async function Workload({ searchParams }) {
  const { me } = await requireFullReport();
  await connection();
  const d = await loadWorkload(parseWorkloadFilters(await searchParams));

  return (
    <ReportShell
      name="Team Workload"
      question={QUESTION}
      statusLine={d.statusLine}
      exportData={d.exportData}
      footerAt={d.asOf}
      source="ชั่วโมงทำงานต่อสัปดาห์ตั้งใน Team Management (ค่าเริ่มต้น 40) · ชั่วโมงแผนมาจาก Work Plan และรอบถ่ายทำ"
      filters={d.filterMenus.map((m) => (
        <FilterMenu key={m.key} label={m.label} active={m.active} options={m.options} />
      ))}
    >
      <RememberReport userId={String(me._id)} id="workload" />
      <KpiRow>
        {d.kpis.map((k) => (
          <KpiCard key={k.key} label={k.label} value={k.value.toLocaleString("en-US")} unit={k.unit} hint={k.hint} />
        ))}
      </KpiRow>

      <Panel title="ชั่วโมงที่วางแผนไว้ 4 สัปดาห์ข้างหน้า" sub="เทียบกับชั่วโมงทำงานต่อสัปดาห์ของแต่ละคน">
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-muted" aria-label="ระดับภาระงาน">
          {LOAD_BANDS.map((b) => (
            <li key={b.key} className="flex items-center gap-1.5">
              <span className={`size-2.5 rounded-[3px] border border-line ${BAND[b.key]}`} aria-hidden="true" />
              {b.label}
            </li>
          ))}
        </ul>
        {d.rows.length === 0 ? (
          <p className="py-8 text-center text-sm text-fg-muted">ไม่มีคนที่มีงานค้างหรือแผนงานในช่วงนี้</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] border-separate border-spacing-1.5 text-sm max-lg:[&_tr>*:first-child]:sticky max-lg:[&_tr>*:first-child]:left-0 max-lg:[&_tr>*:first-child]:z-[1] max-lg:[&_tr>*:first-child]:bg-card relative">
              <thead>
                <tr className="text-xs text-fg-muted">
                  <th scope="col" className="w-56 text-left font-semibold">
                    <span className="sr-only">สมาชิก</span>
                  </th>
                  {d.weeks.map((w) => (
                    <th key={w.key} scope="col" className="font-medium">
                      {w.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {d.rows.map((r) => (
                  <tr key={r.id}>
                    <th scope="row" className="text-left font-normal">
                      <PersonCell person={r.person} />
                    </th>
                    {r.cells.map((c) => (
                      <td key={c.key} title={`${c.hours} ชม. · ${c.pct}% ของ ${r.weekly} ชม.`} className={`h-10 rounded-[8px] text-center text-xs font-semibold tabular-nums ${BAND[c.band]}`}>
                        {c.hours.toLocaleString("en-US")} ชม.
                        <span className="sr-only"> ({c.pct}%)</span>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Panel title="งานค้างต่อคน แยกตามประเภท" sub="รวมงานที่เป็นผู้รับผิดชอบหลัก, Videographer/ผู้ดำเนินรายการ และ Camera Man">
          <StackedRows rows={d.openRows} series={d.typeSeries} labelWidth="w-28 truncate text-fg" empty="ไม่มีงานค้าง" />
        </Panel>
        <Panel title="งานรอตรวจค้าง ราย reviewer" sub={`รวม ${d.pendingTotal} งาน`}>
          <BarList rows={d.reviewRows} empty="ไม่มีงานรอตรวจค้าง" />
        </Panel>
      </div>

      <Panel title="รายคน" sub="เรียงจากภาระงานสัปดาห์นี้มากที่สุด">
        {d.rows.length === 0 ? (
          <p className="py-8 text-center text-sm text-fg-muted">ไม่มีข้อมูล</p>
        ) : (
          <div className="overflow-x-auto rounded-[14px] border border-line">
            <table className="w-full min-w-[900px] text-left text-sm max-lg:[&_tr>*:first-child]:sticky max-lg:[&_tr>*:first-child]:left-0 max-lg:[&_tr>*:first-child]:z-[1] max-lg:[&_tr>*:first-child]:bg-card relative">
              <thead className="bg-card-inset text-xs text-fg-muted">
                <tr>
                  {["สมาชิก", "งานค้าง", "เลยกำหนด", "Due ใน 7 วัน", "ต้องตรวจ", "ชม.แผนสัปดาห์นี้ / ชม.ทำงาน"].map((h) => (
                    <th key={h} scope="col" className="px-3 py-2.5 font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {d.rows.map((r) => {
                  const c = r.cells[0];
                  return (
                    <tr key={r.id} className="border-t border-line-subtle">
                      <td className="px-3 py-3">
                        <PersonCell person={r.person} />
                      </td>
                      <td className="px-3 py-3 text-fg tabular-nums">{r.open}</td>
                      <td className={`px-3 py-3 tabular-nums ${r.overdue ? "font-semibold text-danger" : "text-fg"}`}>{r.overdue}</td>
                      <td className="px-3 py-3 text-fg tabular-nums">{r.due7}</td>
                      <td className="px-3 py-3 text-fg tabular-nums">{r.pending}</td>
                      <td className="w-[36%] px-3 py-3">
                        <span className="flex items-center gap-3">
                          <span className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-track" aria-hidden="true">
                            <span className={`block h-full rounded-full ${BAR[c.band]}`} style={{ width: `${Math.min(100, c.pct)}%` }} />
                          </span>
                          <span className={`w-36 shrink-0 text-right text-xs font-semibold tabular-nums ${c.pct > 100 ? "text-[#c2410c] dark:text-[#ff9a52]" : "text-fg"}`}>
                            {c.hours.toLocaleString("en-US")} / {r.weekly} ชม. · {c.pct}%
                          </span>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-xs text-fg-muted">ชั่วโมงทำงานต่อสัปดาห์ตั้งใน Team Management (ค่าเริ่มต้น 40)</p>
      </Panel>
    </ReportShell>
  );
}
