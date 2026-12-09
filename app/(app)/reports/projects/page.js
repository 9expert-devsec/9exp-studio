import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { FilterMenu } from "@/components/library/LibraryControls";
import { LiveRefresh } from "@/components/live/useLiveRefresh";
import { ProjectIconTile, StatusChip } from "@/components/projects/ProjectBits";
import { RememberReport } from "@/components/reports/recentReports";
import ReportShell, { BarList, KpiCard, KpiRow, Panel } from "@/components/reports/shell/ReportShell";
import ReportSkeleton from "@/components/reports/shell/ReportSkeleton";
import Avatar from "@/components/ui/Avatar";
import { requireFullReport } from "@/lib/reports/access";
import { parsePeriod, reportUrl } from "@/lib/reports/period";
import { PROJECTS_BASE, loadProjectOverview, parseProjectFilters } from "@/lib/reports/projectOverview";

export const metadata = {
  title: "Project Overview · 9Expert Studio",
};

const QUESTION = "แต่ละโปรเจกต์คืบหน้าแค่ไหน มีอะไรค้างอยู่?";
const TABLE_ROWS = 10;

// Project Overview (round 78, Figma 537:817) — Manager / superadmin only
// (requireFullReport). Data and metric rules: lib/reports/projectOverview.js.
// Period + filters live in the URL; rows open the project; live refresh on.
export default function ProjectOverviewPage({ searchParams }) {
  return (
    <>
      <Suspense fallback={<ReportSkeleton />}>
        <Overview searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={null}>
        <LiveRefresh scope="global" />
      </Suspense>
    </>
  );
}

async function Overview({ searchParams }) {
  const { me } = await requireFullReport();
  await connection();
  const sp = await searchParams;
  const p = parsePeriod(sp);
  const f = parseProjectFilters(sp);
  const d = await loadProjectOverview(p, f);
  const all = sp?.all === "1";
  const rows = all ? d.table : d.table.slice(0, TABLE_ROWS);

  return (
    <ReportShell
      name="Project Overview"
      question={QUESTION}
      period={p}
      exportData={d.exportData}
      footerAt={d.asOf}
      filters={d.filterMenus.map((m) => (
        <FilterMenu key={m.key} label={m.label} active={m.active} options={m.options} />
      ))}
    >
      <RememberReport userId={String(me._id)} id="projects" />
      <KpiRow>
        {d.kpis.map((k) => (
          <KpiCard key={k.key} label={k.label} value={k.value.toLocaleString("en-US")} unit={k.unit} compare={k.compare} />
        ))}
      </KpiRow>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <Panel title="โปรเจกต์ตามสถานะ" sub={`ทั้งหมด ${d.projectTotal} โปรเจกต์`}>
          <BarList rows={d.statusRows} max={Math.max(d.projectTotal, 1)} labelWidth="w-24" empty="ยังไม่มีโปรเจกต์" />
        </Panel>
        <Panel title="Timeline โปรเจกต์" sub="เฉพาะโปรเจกต์ที่กำหนด Start/End · เส้นส้ม = วันนี้">
          <Timeline t={d.timeline} />
        </Panel>
      </div>

      <Panel
        title="โปรเจกต์ทั้งหมด"
        sub="เรียงจากโปรเจกต์ที่มีงานเลยกำหนดมากที่สุด"
        aside={
          d.table.length > TABLE_ROWS && (
            <Link
              href={reportUrl(PROJECTS_BASE, p, d.filters, all ? {} : { all: "1" })}
              scroll={false}
              className="text-sm font-semibold text-[#ff5100] hover:underline focus-visible:outline-2 focus-visible:outline-brand-500"
            >
              {all ? "แสดงน้อยลง" : `ดูทั้งหมด (${d.table.length})`}
            </Link>
          )
        }
      >
        {rows.length === 0 ? (
          <p className="py-8 text-center text-sm text-fg-muted">ไม่มีโปรเจกต์ที่ตรงกับตัวกรองนี้</p>
        ) : (
          <div className="overflow-x-auto rounded-[14px] border border-line">
            <table className="w-full min-w-[1000px] text-left text-sm max-lg:[&_tr>*:first-child]:sticky max-lg:[&_tr>*:first-child]:left-0 max-lg:[&_tr>*:first-child]:z-[1] max-lg:[&_tr>*:first-child]:bg-card relative">
              <thead className="bg-card-inset text-xs text-fg-muted">
                <tr>
                  {["โปรเจกต์", "เจ้าของ", "สถานะ", "Content", "Task เสร็จ/ทั้งหมด", "เลยกำหนด", "รอตรวจ", "Start–End", "อัปเดต"].map((h) => (
                    <th key={h} scope="col" className="px-3 py-2.5 font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-t border-line-subtle hover:bg-card-inset/60">
                    <td className="px-3 py-3">
                      <Link href={r.href} className="flex min-w-0 items-center gap-2.5 font-medium text-fg hover:underline focus-visible:outline-2 focus-visible:outline-brand-500">
                        <ProjectIconTile icon={r.icon} size="sm" className="size-8! rounded-[10px]!" />
                        <span className="line-clamp-2">{r.name}</span>
                      </Link>
                    </td>
                    <td className="px-3 py-3">
                      <span className="flex items-center gap-2">
                        <Avatar name={r.owner.name} url={r.owner.avatarUrl} size={28} />
                        <span className="min-w-0">
                          <span className="block truncate text-fg">{r.owner.name}</span>
                          {r.owner.role && <span className="block truncate text-xs text-fg-muted">{r.owner.role}</span>}
                        </span>
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <StatusChip status={r.status} label={r.statusLabel} />
                    </td>
                    <td className="px-3 py-3 text-fg tabular-nums">{r.contents}</td>
                    <td className="px-3 py-3">
                      <span className="flex items-center gap-2.5">
                        <span className="h-1.5 w-24 overflow-hidden rounded-full bg-track" aria-hidden="true">
                          <span className="block h-full rounded-full bg-fg" style={{ width: `${r.pct}%` }} />
                        </span>
                        <span className="whitespace-nowrap text-xs text-fg-muted tabular-nums">
                          {r.done}/{r.total} · {r.pct}%
                        </span>
                      </span>
                    </td>
                    <td className={`px-3 py-3 tabular-nums ${r.overdue ? "font-semibold text-danger" : "text-fg"}`}>{r.overdue}</td>
                    <td className="px-3 py-3 text-fg tabular-nums">{r.reviews}</td>
                    <td className="whitespace-nowrap px-3 py-3 text-fg">{r.span}</td>
                    <td className="whitespace-nowrap px-3 py-3 text-fg-muted">{r.updated}</td>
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

function Timeline({ t }) {
  if (!t || !t.rows.length) return <p className="py-8 text-center text-sm text-fg-muted">ยังไม่มีโปรเจกต์ที่กำหนดทั้ง Start และ End</p>;
  return (
    <div className="overflow-x-auto">
      <div className="min-w-[560px]">
        <div className="relative ml-40 h-5 text-[11px] text-fg-muted" aria-hidden="true">
          {t.months.map((m) => (
            <span key={m.key} className="absolute top-0 whitespace-nowrap" style={{ left: `${m.left}%` }}>
              {m.label}
            </span>
          ))}
        </div>
        <div className="relative">
          <div className="pointer-events-none absolute inset-y-0 left-40 right-0" aria-hidden="true">
            {t.months.map((m) => (
              <span key={m.key} className="absolute inset-y-0 border-l border-line-subtle" style={{ left: `${m.left}%` }} />
            ))}
            {t.today != null && <span className="absolute inset-y-0 z-10 w-0.5 -translate-x-1/2 bg-[#ff6b00]" style={{ left: `${t.today}%` }} />}
          </div>
          <ul className="flex flex-col">
            {t.rows.map((r) => (
              <li key={r.id} className="flex h-9 items-center">
                <Link href={`/projects/${r.id}`} className="w-40 shrink-0 truncate pr-3 text-xs font-medium text-fg hover:underline focus-visible:outline-2 focus-visible:outline-brand-500">
                  {r.name}
                </Link>
                <span className="relative h-4 flex-1" title={`${r.name} · ${r.span}`}>
                  <span className="absolute inset-y-0 rounded-full" style={{ left: `${r.left}%`, width: `${r.width}%`, backgroundColor: r.color, opacity: r.status === "open" ? 0.55 : 1 }} />
                  <span className="sr-only">{r.span}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        {t.more > 0 && <p className="mt-2 text-xs text-fg-muted">และอีก {t.more} โปรเจกต์</p>}
      </div>
    </div>
  );
}
