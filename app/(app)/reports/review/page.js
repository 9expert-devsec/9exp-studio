import { Suspense } from "react";
import { connection } from "next/server";
import { FilterMenu } from "@/components/library/LibraryControls";
import { LiveRefresh } from "@/components/live/useLiveRefresh";
import WeeklyChart from "@/components/reports/WeeklyChart";
import { RememberReport } from "@/components/reports/recentReports";
import ReportShell, { ColumnBars, KpiCard, KpiRow, Panel, PersonCell } from "@/components/reports/shell/ReportShell";
import ReportSkeleton from "@/components/reports/shell/ReportSkeleton";
import TaskDetailPanel from "@/components/tasks/TaskDetailPanel";
import TaskOpenLink from "@/components/tasks/TaskOpenLink";
import TypeCapsule from "@/components/tasks/TypeCapsule";
import { requireFullReport } from "@/lib/reports/access";
import { parsePeriod } from "@/lib/reports/period";
import { loadReviewReport, parseReviewFilters } from "@/lib/reports/reviewReport";

export const metadata = {
  title: "Review Report · 9Expert Studio",
};

const QUESTION = "งานผ่านรีวิวรอบแรกกี่ชิ้น ต้องแก้กี่รอบ และรอตรวจนานแค่ไหน?";
const ORANGE = "#ff6b00";

// Review Report (round 79, Figma 540:1033) — Manager / superadmin only. Data and
// metric rules: lib/reports/reviewReport.js. Rows of "งานที่แก้หลายรอบที่สุด" open
// Task Detail here (?task=).
export default function ReviewReportPage({ searchParams }) {
  return (
    <>
      <Suspense fallback={<ReportSkeleton />}>
        <Review searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={null}>
        <TaskDetailPanel />
        <LiveRefresh scope="global" />
      </Suspense>
    </>
  );
}

const th = "px-3 py-2.5 font-semibold";
const td = "px-3 py-3";

function Table({ head, minW = "min-w-[560px]", children }) {
  return (
    <div className="overflow-x-auto rounded-[14px] border border-line">
      <table className={`w-full ${minW} text-left text-sm`}>
        <thead className="bg-card-inset text-xs text-fg-muted">
          <tr>
            {head.map((h) => (
              <th key={h} scope="col" className={th}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

const Empty = ({ text }) => <p className="py-8 text-center text-sm text-fg-muted">{text}</p>;

async function Review({ searchParams }) {
  const { me } = await requireFullReport();
  await connection();
  const sp = await searchParams;
  const p = parsePeriod(sp);
  const d = await loadReviewReport(p, parseReviewFilters(sp));

  return (
    <ReportShell
      name="Review Report"
      question={QUESTION}
      period={p}
      exportData={d.exportData}
      footerAt={d.asOf}
      source="จาก Submit for Review และผลรีวิว (ผ่าน/ไม่ผ่าน) ใน Task Detail"
      filters={d.filterMenus.map((m) => (
        <FilterMenu key={m.key} label={m.label} active={m.active} options={m.options} />
      ))}
    >
      <RememberReport userId={String(me._id)} id="review" />
      <KpiRow>
        {d.kpis.map((k) => (
          <KpiCard key={k.key} label={k.label} value={typeof k.value === "number" ? k.value.toLocaleString("en-US") : k.value} unit={k.unit} compare={k.compare} hint={k.hint} />
        ))}
      </KpiRow>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Panel title="ผลรีวิวรายสัปดาห์" sub="จำนวนครั้งที่ตรวจ (ผลของแต่ละส่วน)">
          <WeeklyChart
            mode="stacked"
            data={d.weeks}
            series={[
              { key: "pass", label: "ผ่าน", color: "var(--color-fg)" },
              { key: "fail", label: "ไม่ผ่าน (ส่งแก้)", color: ORANGE },
            ]}
          />
        </Panel>
        <Panel title="จำนวนรอบที่ต้องแก้ต่องาน" sub={`${d.closedTotal} งานที่ปิดรีวิวแล้ว`}>
          {d.closedTotal === 0 ? <Empty text="ยังไม่มีงานที่ปิดรีวิวในช่วงนี้" /> : <ColumnBars rows={d.roundBuckets} unit="งาน" height={170} />}
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Panel title="ราย reviewer">
          {d.reviewerRows.length === 0 ? (
            <Empty text="ยังไม่มีการตรวจในช่วงนี้" />
          ) : (
            <Table head={["Reviewer", "ประเภท", "ตรวจแล้ว", "ค้างตรวจ", "รอเฉลี่ย"]}>
              {d.reviewerRows.map((r) => (
                <tr key={r.id} className="border-t border-line-subtle">
                  <td className={td}>
                    <PersonCell person={r.person} />
                  </td>
                  <td className={`${td} text-fg`}>{r.kinds}</td>
                  <td className={`${td} text-fg tabular-nums`}>{r.checked}</td>
                  <td className={`${td} tabular-nums ${r.pending ? "font-semibold text-[#c2410c] dark:text-[#ff9a52]" : "text-fg"}`}>{r.pending}</td>
                  <td className={`${td} whitespace-nowrap text-fg tabular-nums`}>{r.wait == null ? "–" : `${r.wait} ชม.`}</td>
                </tr>
              ))}
            </Table>
          )}
        </Panel>
        <Panel title="ผลแยกตามประเภทรีวิว" sub="ผ่าน / ไม่ผ่าน">
          {d.kindRows.length === 0 ? (
            <Empty text="ยังไม่มีผลรีวิวในช่วงนี้" />
          ) : (
            <>
              <ul className="flex gap-4 text-xs text-fg-muted" aria-hidden="true">
                <li className="flex items-center gap-1.5">
                  <span className="size-2.5 rounded-[3px] bg-fg" />
                  ผ่าน
                </li>
                <li className="flex items-center gap-1.5">
                  <span className="size-2.5 rounded-[3px]" style={{ backgroundColor: ORANGE }} />
                  ไม่ผ่าน
                </li>
              </ul>
              <ul className="flex flex-col gap-3">
                {d.kindRows.map((r) => (
                  <li key={r.key} className="flex items-center gap-3 text-sm" title={`ผ่าน ${r.pass} · ไม่ผ่าน ${r.fail}`}>
                    <span className="w-16 shrink-0 text-fg">{r.label}</span>
                    <span className="flex h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-track" aria-hidden="true">
                      <span className="block h-full bg-fg" style={{ width: `${(r.pass / r.total) * 100}%` }} />
                      <span className="block h-full" style={{ width: `${(r.fail / r.total) * 100}%`, backgroundColor: ORANGE }} />
                    </span>
                    <span className="w-10 shrink-0 text-right font-semibold text-fg tabular-nums">{r.pct}%</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel title="ราย ผู้ส่งงาน">
          {d.submitterRows.length === 0 ? (
            <Empty text="ยังไม่มีการส่งตรวจในช่วงนี้" />
          ) : (
            <Table head={["สมาชิก", "ส่งตรวจ", "ผ่านรอบแรก", "แก้เฉลี่ย"]} minW="min-w-[420px]">
              {d.submitterRows.map((r) => (
                <tr key={r.id} className="border-t border-line-subtle">
                  <td className={td}>
                    <PersonCell person={r.person} />
                  </td>
                  <td className={`${td} text-fg tabular-nums`}>{r.submitted}</td>
                  <td className={`${td} text-fg tabular-nums`}>{r.firstPass == null ? "–" : `${r.firstPass}%`}</td>
                  <td className={`${td} text-fg tabular-nums`}>{r.rounds ?? "–"}</td>
                </tr>
              ))}
            </Table>
          )}
        </Panel>
        <Panel title="งานที่แก้หลายรอบที่สุด" sub="งานที่ส่งตรวจในช่วงนี้ · จำนวนรอบส่งแก้ทั้งหมด">
          {d.mostRevised.length === 0 ? (
            <Empty text="ไม่มีงานที่ต้องแก้ในช่วงนี้" />
          ) : (
            <Table head={["Task", "Type", "ผู้ทำ", "รอบ"]} minW="min-w-[420px]">
              {d.mostRevised.map((r) => (
                <tr key={r.id} className="border-t border-line-subtle hover:bg-card-inset/60">
                  <td className={`${td} max-w-[14rem]`}>
                    <TaskOpenLink taskId={r.id} href={r.href} className="line-clamp-2 font-medium text-fg hover:underline focus-visible:outline-2 focus-visible:outline-brand-500">
                      {r.title}
                    </TaskOpenLink>
                  </td>
                  <td className={td}>{r.type && <TypeCapsule type={r.type} size="xs" icon={false} />}</td>
                  <td className={td}>{r.who ? <PersonCell person={{ ...r.who, role: "" }} /> : "—"}</td>
                  <td className={`${td} font-semibold text-fg tabular-nums`}>{r.rounds}</td>
                </tr>
              ))}
            </Table>
          )}
        </Panel>
      </div>
    </ReportShell>
  );
}
