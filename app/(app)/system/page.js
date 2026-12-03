import { Suspense } from "react";
import Link from "next/link";
import { Activity } from "lucide-react";
import RunTable from "@/components/system/RunTable";
import ScheduleCard from "@/components/system/ScheduleCard";
import UsageChart from "@/components/system/UsageChart";
import { METHOD_COLORS, usageTone } from "@/lib/integrations/quota";
import { requireSuperadmin } from "@/lib/system/access";
import { loadSystemPage, MONTH_RE } from "@/lib/system/usage";

export const metadata = {
  title: "System & API · 9Expert Studio",
};

// ระบบ & API (round 71, Figma 496:195) — SUPERADMIN ONLY (Manager gets 404): the
// YouTube API quota Studio itself spends (counted at every request by
// lib/integrations/google.js youtubeGet → ApiUsageDaily / SyncRun), the sync history,
// and the automatic sync times (models/SyncSchedule.js, read by the hourly cron —
// no redeploy). The month is in the URL (?month=YYYY-MM).
export default function SystemPage({ searchParams }) {
  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-5">
      <Suspense fallback={<SystemSkeleton />}>
        <System searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

const int = (n) => Math.round(Number(n) || 0).toLocaleString("en-US");
const one = (v) => (Array.isArray(v) ? v[0] : v);
const BAR = { green: "bg-emerald-500", amber: "bg-amber-500", red: "bg-rose-500" };

function Kpi({ label, children, footer, footerClass = "text-fg-muted" }) {
  return (
    <section className="flex min-w-0 flex-col gap-2 rounded-[20px] border border-line bg-card p-4">
      <p className="text-xs font-medium text-fg-muted">{label}</p>
      <div className="min-h-9">{children}</div>
      <p className={`text-xs ${footerClass}`}>{footer}</p>
    </section>
  );
}

async function System({ searchParams }) {
  await requireSuperadmin();
  const sp = await searchParams;
  const month = MONTH_RE.test(String(one(sp?.month) ?? "")) ? one(sp.month) : "";
  const d = await loadSystemPage(month);
  const k = d.kpi;
  const tone = usageTone(k.todayPct);

  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-[27px] leading-tight font-bold text-fg sm:text-[28px]">System & API</h1>
            <span className="rounded-full bg-[#071d2b] px-2.5 py-1 text-xs font-semibold text-white dark:bg-white dark:text-[#071d2b]">Super admin เท่านั้น</span>
          </div>
          <p className="mt-1.5 text-sm text-fg-muted">การใช้โควตา YouTube API ของการ Sync และตั้งเวลา Sync อัตโนมัติ · {d.monthName}</p>
        </div>
        <nav aria-label="เลือกเดือน" className="inline-flex gap-0.5 rounded-[12px] bg-track p-1">
          {d.months.map((m) => (
            <Link
              key={m.value}
              href={m.value === d.months.at(-1).value ? "/system" : `/system?month=${m.value}`}
              scroll={false}
              aria-current={d.month === m.value ? "true" : undefined}
              className={`inline-flex min-h-8 items-center rounded-[9px] px-3 text-sm font-semibold ${d.month === m.value ? "bg-card text-fg shadow-sm" : "text-fg-muted hover:text-fg"}`}
            >
              {m.label}
            </Link>
          ))}
        </nav>
      </header>

      {d.empty ? (
        <section className="flex flex-col items-center gap-3 rounded-[20px] border border-line bg-card px-6 py-14 text-center">
          <Activity className="size-8 text-fg-muted" aria-hidden="true" />
          <p className="max-w-md text-sm text-fg-muted">ยังไม่มีข้อมูลการใช้ API — ระบบเริ่มนับตั้งแต่รอบ Sync ถัดไป (อัตโนมัติ หรือกด Sync เอง)</p>
        </section>
      ) : (
        d.gapBefore && <p className="-mt-2 text-xs text-fg-muted">เริ่มเก็บข้อมูลตั้งแต่ {d.trackingStart}</p>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Kpi label="ใช้ไปเดือนนี้" footer={`Data API v3 · ${k.days} วัน`}>
          <p className="text-2xl font-bold text-fg tabular-nums">
            {int(k.monthUnits)} <span className="text-sm font-medium text-fg-muted">units</span>
          </p>
        </Kpi>
        <Kpi label="เฉลี่ยต่อวัน" footer={`≈ ${k.avgPct.toFixed(1)}% ของโควตา ${int(d.quota)} / วัน`} footerClass="text-emerald-700 dark:text-emerald-300">
          <p className="text-2xl font-bold text-fg tabular-nums">
            {int(k.avg)} <span className="text-sm font-medium text-fg-muted">units</span>
          </p>
        </Kpi>
        <Kpi label="วันนี้" footer={`รีเซ็ตเวลา ${k.resetAt} (เที่ยงคืนเวลาแปซิฟิก)`}>
          <p className="text-2xl font-bold text-fg tabular-nums">
            {int(k.todayUnits)} <span className="text-sm font-medium text-fg-muted">/ {int(d.quota)}</span>
          </p>
          <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-track">
            <span className={`block h-full rounded-full ${BAR[tone]}`} style={{ width: `${Math.min(100, k.todayPct)}%` }} />
          </span>
        </Kpi>
        <Kpi label="Analytics API" footer="เดือนนี้ · นับแยกจาก units">
          <p className="text-2xl font-bold text-fg tabular-nums">
            {int(k.analytics)} <span className="text-sm font-medium text-fg-muted">คำขอ</span>
          </p>
        </Kpi>
        <Kpi
          label="การเชื่อมต่อ (OAuth)"
          footer={`Refresh token: ${d.oauth.hasToken ? "เก็บแล้ว (เข้ารหัส)" : "ไม่มี"}${d.oauth.lastRefresh ? ` · รีเฟรชสำเร็จล่าสุด ${d.oauth.lastRefresh}` : ""}`}
        >
          <p className={`text-2xl font-bold ${d.oauth.ok ? "text-emerald-700 dark:text-emerald-300" : "text-rose-600 dark:text-rose-300"}`}>{d.oauth.ok ? "ปกติ" : "ต้องเชื่อมต่อใหม่"}</p>
        </Kpi>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section className="flex min-w-0 flex-col gap-3 rounded-[20px] border border-line bg-card p-5">
          <div>
            <h2 className="text-base font-semibold text-fg">Units ที่ใช้รายวัน (30 วันล่าสุด)</h2>
            <p className="mt-0.5 text-xs text-fg-muted">แท่งซ้อนตามประเภทคำขอ · แท่งที่สูงกว่าปกติคือวันที่มีการกด Sync เอง</p>
          </div>
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-muted">
            {d.methodRows.slice(0, 4).map((r) => (
              <li key={r.method} className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-[3px]" style={{ background: METHOD_COLORS[r.method] }} aria-hidden="true" />
                {r.label}
              </li>
            ))}
          </ul>
          <UsageChart data={d.chart} />
          {d.peak && (
            <p className="text-xs text-emerald-700 dark:text-emerald-300">
              วันที่ใช้มากที่สุดใน 30 วัน: {d.peak.label} · {int(d.peak.units)} units ({d.peak.pct.toFixed(1)}% ของโควตา) — ยังห่างจากเพดานมาก
            </p>
          )}
        </section>
        <ScheduleCard saved={d.schedule} avgPerRun={d.avgPerRun} quota={d.quota} />
      </div>

      <div className="grid gap-4 lg:grid-cols-[420px_minmax(0,1fr)]">
        <section className="flex flex-col gap-3 rounded-[20px] border border-line bg-card p-5">
          <h2 className="text-base font-semibold text-fg">แยกตามประเภทคำขอ (เดือนนี้)</h2>
          <ul className="flex flex-col divide-y divide-line-subtle">
            {d.methodRows.map((r) => (
              <li key={r.method} className="flex items-center gap-3 py-2.5">
                <span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: METHOD_COLORS[r.method] ?? "#94a3b8" }} aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-fg">{r.label}</span>
                  <span className="block font-mono text-xs text-fg-muted">
                    {r.method} · {int(r.calls)} ครั้ง
                  </span>
                </span>
                <span className="text-sm font-bold text-fg tabular-nums">{int(r.units)}</span>
              </li>
            ))}
            <li className="flex items-center gap-3 py-2.5">
              <span className="size-2.5 shrink-0 rounded-[3px] bg-fg-muted" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-fg">Analytics</span>
                <span className="block font-mono text-xs text-fg-muted">
                  {d.analyticsMethod} · {int(k.analytics)} ครั้ง
                </span>
              </span>
              <span className="text-xs text-fg-muted">แยกโควตา</span>
            </li>
          </ul>
        </section>
        <section className="flex min-w-0 flex-col gap-3 rounded-[20px] border border-line bg-card p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-fg">ประวัติการ Sync ล่าสุด</h2>
            <Link href="/system/history" className="text-sm font-semibold text-[#ff5100] hover:underline">
              ดูทั้งหมด →
            </Link>
          </div>
          <RunTable rows={d.recent} />
        </section>
      </div>

      {d.audits.length > 0 && (
        <section className="flex flex-col gap-3 rounded-[20px] border border-line bg-card p-5">
          <h2 className="text-base font-semibold text-fg">บันทึกการลบ</h2>
          <ul className="divide-y divide-line-subtle">
            {d.audits.map((a) => (
              <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2 text-sm">
                <span className="text-fg">
                  <span className="mr-1.5 rounded-full bg-track px-2 py-0.5 text-[11px] font-semibold text-fg-muted">{a.kind}</span>
                  <span className="font-semibold">“{a.name}”</span> <span className="text-fg-muted">ลบโดย {a.by}</span>
                </span>
                <span className="text-xs text-fg-muted">
                  {a.at} · {a.line}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function SystemSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-hidden="true">
      <span className="h-9 w-72 animate-pulse rounded-[10px] bg-track" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {[0, 1, 2, 3, 4].map((i) => (
          <span key={i} className="h-[112px] animate-pulse rounded-[20px] bg-track" />
        ))}
      </div>
      <span className="h-[360px] animate-pulse rounded-[20px] bg-track" />
    </div>
  );
}
