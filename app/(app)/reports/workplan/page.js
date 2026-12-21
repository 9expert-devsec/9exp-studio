import { Suspense } from "react";
import { connection } from "next/server";
import { LiveRefresh } from "@/components/live/useLiveRefresh";
import WeeklyChart from "@/components/reports/WeeklyChart";
import { RememberReport } from "@/components/reports/recentReports";
import FilterPopover from "@/components/reports/shell/FilterPopover";
import ReportShell, { ColumnBars, KpiCard, KpiRow, Panel, PersonCell } from "@/components/reports/shell/ReportShell";
import ReportSkeleton from "@/components/reports/shell/ReportSkeleton";
import TypeCapsule from "@/components/tasks/TypeCapsule";
import { requireFullReport } from "@/lib/reports/access";
import { parsePeriod } from "@/lib/reports/period";
import { loadWorkplanReport, parseWorkplanFilters } from "@/lib/reports/workplanReport";

export const metadata = {
  title: "Work Plan Report · 9Expert Studio",
};

const QUESTION = "วางแผนไว้กี่ชั่วโมง ใช้จริงเท่าไหร่ และเกินแผนตรงไหน?";
const ORANGE = "#ff6b00";

// Work Plan Report v3 (round 79, Figma 546:427) — Manager / superadmin only. Data and
// metric rules: lib/reports/workplanReport.js. One "ตัวกรอง" button holds the
// project / type / person filters.
export default function WorkplanReportPage({ searchParams }) {
  return (
    <>
      <Suspense fallback={<ReportSkeleton />}>
        <Workplan searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={null}>
        <LiveRefresh scope="global" />
      </Suspense>
    </>
  );
}

const fmt = (h) => Number(h).toLocaleString("en-US");

async function Workplan({ searchParams }) {
  const { me } = await requireFullReport();
  await connection();
  const sp = await searchParams;
  const p = parsePeriod(sp);
  const d = await loadWorkplanReport(p, parseWorkplanFilters(sp));

  return (
    <ReportShell
      name="Work Plan Report"
      question={QUESTION}
      period={p}
      exportData={d.exportData}
      footerAt={d.asOf}
      source="นับจาก Work Plan (แผน / บันทึกเวลา) ใน Studio"
      filters={<FilterPopover menus={d.filterMenus} titles={["โปรเจกต์", "ประเภท", "คน"]} />}
    >
      <RememberReport userId={String(me._id)} id="workplan" />
      <KpiRow>
        {d.kpis.map((k) => (
          <KpiCard key={k.key} label={k.label} value={typeof k.value === "number" ? fmt(k.value) : k.value} unit={k.unit} parts={k.parts} compare={k.compare} />
        ))}
      </KpiRow>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Panel title="Planned vs Actual (ชั่วโมง/สัปดาห์)" sub="ตัวเลขสีส้ม = ชั่วโมงที่เกินแผนของสัปดาห์นั้น">
          <WeeklyChart
            mode="grouped"
            data={d.weeks}
            over={["planned", "actual"]}
            valueFormat="duration"
            series={[
              { key: "planned", label: "Planned", color: "var(--color-fg-muted)", opacity: 0.35 },
              { key: "actual", label: "Actual", color: "var(--color-fg)" },
            ]}
          />
        </Panel>
        <Panel
          title="ชั่วโมงจริงตามประเภท"
          sub={`รวม ${d.totalActual}`}
          aside={
            d.overallOver != null && (
              <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${d.overallOver > 0 ? "bg-[#ff6b00]/12 text-[#c2410c] dark:text-[#ff9a52]" : "bg-success/15 text-success"}`}>
                {d.overallOver > 0 ? `เกินแผน ${d.overallOver}%` : d.overallOver < 0 ? `ต่ำกว่าแผน ${Math.abs(d.overallOver)}%` : "ตรงแผน"}
              </span>
            )
          }
        >
          {d.byType.length === 0 ? (
            <p className="py-6 text-center text-sm text-fg-muted">ยังไม่มีการบันทึกเวลาในช่วงนี้</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {d.byType.map((r) => (
                // Two lines: "12 ชม. 30 น." and the bar don't fit side by side in this narrow panel.
                <li key={r.key} className="flex flex-col gap-1.5 text-sm">
                  <span className="flex items-center gap-2">
                    <TypeCapsule type={r.type} size="xs" icon={false} />
                    <span className="ml-auto whitespace-nowrap font-semibold text-fg tabular-nums">{r.text}</span>
                    <span className="w-9 shrink-0 text-right text-xs text-fg-muted tabular-nums">{r.pct}%</span>
                  </span>
                  <span className="h-2.5 overflow-hidden rounded-full bg-track" aria-hidden="true">
                    <span className="block h-full rounded-full" style={{ width: `${Math.max(2, r.pct)}%`, backgroundColor: r.color }} />
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-auto text-xs text-fg-muted">Photo ไม่มี Work Plan</p>
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel title="Task ตามผลเทียบแผน" sub="เฉพาะ task ที่มีทั้งแผนและเวลาจริงในช่วงนี้">
          <p className="flex items-baseline gap-2">
            <span className="text-[28px] font-bold leading-none text-fg tabular-nums">{d.buckets.total}</span>
            <span className="text-sm text-fg-muted">task</span>
          </p>
          {d.buckets.total > 0 && (
            <span className="flex h-3 overflow-hidden rounded-full bg-track" aria-hidden="true">
              {d.buckets.rows.map((r) => (r.value ? <span key={r.key} className="block h-full" style={{ width: `${r.pct}%`, backgroundColor: r.color }} /> : null))}
            </span>
          )}
          <ul className="flex flex-col gap-2 text-sm">
            {d.buckets.rows.map((r) => (
              <li key={r.key} className="flex items-center gap-2">
                <span className="size-2.5 rounded-[3px]" style={{ backgroundColor: r.color }} aria-hidden="true" />
                <span className="flex-1 text-fg">{r.label}</span>
                <span className="font-semibold text-fg tabular-nums">{r.value}</span>
                <span className="w-10 text-right text-xs text-fg-muted tabular-nums">{r.pct}%</span>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="ชั่วโมงจริงตามวันในสัปดาห์" sub={`รวม ${p.days} วัน`}>
          <ColumnBars rows={d.weekday} />
        </Panel>
      </div>

      <Panel
        title="รายคน"
        aside={
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-muted" aria-hidden="true">
            <li className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-[3px] bg-fg" />
              Actual
            </li>
            <li className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-[3px]" style={{ backgroundColor: ORANGE }} />
              เกินแผน
            </li>
            <li className="flex items-center gap-1.5">
              <span className="h-3 w-0.5 bg-fg" />
              Planned
            </li>
          </ul>
        }
      >
        {d.persons.length === 0 ? (
          <p className="py-8 text-center text-sm text-fg-muted">ยังไม่มีแผนหรือบันทึกเวลาในช่วงนี้</p>
        ) : (
          <div className="overflow-x-auto rounded-[14px] border border-line">
            <table className="w-full min-w-[820px] text-left text-sm max-lg:[&_tr>*:first-child]:sticky max-lg:[&_tr>*:first-child]:left-0 max-lg:[&_tr>*:first-child]:z-[1] max-lg:[&_tr>*:first-child]:bg-card relative">
              <thead className="bg-card-inset text-xs text-fg-muted">
                <tr>
                  {["สมาชิก", "แผน", "จริง", "OT", "ส่วนต่าง", "จริงเทียบแผน"].map((h) => (
                    <th key={h} scope="col" className="px-3 py-2.5 font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {d.persons.map((r) => {
                  const base = Math.min(r.actual, r.plan || r.actual);
                  const over = Math.max(0, r.actual - r.plan);
                  return (
                    <tr key={r.id} className="border-t border-line-subtle">
                      <td className="px-3 py-3">
                        <PersonCell person={r.person} />
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-fg tabular-nums">{r.text.plan}</td>
                      <td className="whitespace-nowrap px-3 py-3 text-fg tabular-nums">{r.text.actual}</td>
                      <td className="whitespace-nowrap px-3 py-3 tabular-nums">{r.text.ot ? <span className="font-semibold text-warning">{r.text.ot}</span> : <span className="text-fg-muted">–</span>}</td>
                      <td className="px-3 py-3">
                        <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${r.diffSign > 0 ? "bg-danger/12 text-danger" : "bg-track text-fg-muted"}`}>{r.text.diff}</span>
                      </td>
                      <td className="w-[40%] px-3 py-3">
                        <span className="flex items-center gap-3">
                          <span className="relative flex h-2.5 min-w-0 flex-1 rounded-full bg-track" aria-hidden="true">
                            <span className="block h-full rounded-l-full bg-fg" style={{ width: `${(base / d.personMax) * 100}%` }} />
                            {over > 0 && <span className="block h-full rounded-r-full" style={{ width: `${(over / d.personMax) * 100}%`, backgroundColor: ORANGE }} />}
                            {r.plan > 0 && <span className="absolute -top-1 h-[18px] w-0.5 bg-fg" style={{ left: `${(r.plan / d.personMax) * 100}%` }} />}
                          </span>
                          <span className={`w-12 shrink-0 text-right text-xs font-semibold tabular-nums ${r.pct != null && r.pct > 100 ? "text-danger" : "text-fg"}`}>{r.pct == null ? "–" : `${r.pct}%`}</span>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel title="Top 5 Task ที่เกินแผน">
        {d.top.length === 0 ? (
          <p className="py-8 text-center text-sm text-fg-muted">ไม่มี task ที่เกินแผนในช่วงนี้</p>
        ) : (
          <div className="overflow-x-auto rounded-[14px] border border-line">
            <table className="w-full min-w-[760px] text-left text-sm max-lg:[&_tr>*:first-child]:sticky max-lg:[&_tr>*:first-child]:left-0 max-lg:[&_tr>*:first-child]:z-[1] max-lg:[&_tr>*:first-child]:bg-card relative">
              <thead className="bg-card-inset text-xs text-fg-muted">
                <tr>
                  {["Task", "ประเภท", "ผู้ทำ", "แผน", "จริง", "เกิน"].map((h) => (
                    <th key={h} scope="col" className="px-3 py-2.5 font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {d.top.map((r) => (
                  <tr key={r.id} className="border-t border-line-subtle">
                    <td className="max-w-[18rem] truncate px-3 py-3 font-medium text-fg">{r.title}</td>
                    <td className="px-3 py-3">{r.type && <TypeCapsule type={r.type} size="xs" icon={false} />}</td>
                    <td className="px-3 py-3 text-fg">{r.who}</td>
                    <td className="whitespace-nowrap px-3 py-3 text-fg tabular-nums">{r.text.plan}</td>
                    <td className="whitespace-nowrap px-3 py-3 text-fg tabular-nums">{r.text.actual}</td>
                    <td className="w-[28%] px-3 py-3">
                      <span className="flex items-center gap-2">
                        <span className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-track" aria-hidden="true">
                          <span className="block h-full rounded-full" style={{ width: `${(r.over / d.topMax) * 100}%`, backgroundColor: ORANGE }} />
                        </span>
                        <span className="w-24 shrink-0 whitespace-nowrap text-right text-xs font-semibold text-[#c2410c] tabular-nums dark:text-[#ff9a52]">{r.text.over}</span>
                      </span>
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
