import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { notFound, unstable_rethrow } from "next/navigation";
import { CircleAlert, ExternalLink, Link2 } from "lucide-react";
import ReportControls from "@/components/reports/ReportControls";
import ViewsChart from "@/components/reports/ViewsChart";
import { buttonClass } from "@/components/ui/Button";
import { cardClass } from "@/components/ui/Card";
import PageHeader from "@/components/ui/PageHeader";
import { TOP_MODES, TYPE_LABEL, dayLabelBE, deltaPct, formatDelta, parseReportParams, rangeLabel, reportQuery } from "@/lib/reports/range";
import { loadChart, loadKpis, loadReportContext, loadTop10 } from "@/lib/reports/youtubeReport";
import { getFullAccessUser } from "@/lib/team";

export const metadata = {
  title: "รายงาน · 9Expert Studio",
};

// Reports (round 66): the main YouTube channel. Full access only — the /reports
// layout gates, this page checks again, and every loader in
// lib/reports/youtubeReport.js re-checks on its own (notFound() for anyone else).
// The URL holds the whole state (lib/reports/range.js). KPIs + chart come from the
// local daily table; Top 10 "ยอดวิวในช่วง" is a live Analytics query cached 6 h.
// Each card loads in its own <Suspense> (keyed by the params, so a change shows
// its skeleton) and turns a failure into a Thai message inside the card.
export default function ReportsPage({ searchParams }) {
  return (
    <Suspense fallback={<ReportSkeleton />}>
      <Report searchParams={searchParams} />
    </Suspense>
  );
}

const card = (extra = "") => cardClass({ className: extra });
const SETTINGS = "/team/integrations";

async function Report({ searchParams }) {
  if (!(await getFullAccessUser())) notFound();
  const ctx = await loadReportContext();
  if (ctx.state !== "ready") return <NotReady ctx={ctx} />;

  const p = parseReportParams(await searchParams, { latestKey: ctx.latestKey, firstKey: ctx.firstKey });
  const k = `${p.start}|${p.end}|${p.type}`;
  return (
    <>
      <ReportHeader ctx={ctx} />
      <ReportControls latestKey={ctx.latestKey} firstKey={ctx.firstKey} rangeText={rangeLabel(p.start, p.end)} compareText={rangeLabel(p.prevStart, p.prevEnd)} />
      <Suspense key={`kpi|${k}`} fallback={<KpiSkeleton />}>
        <KpiCards p={p} />
      </Suspense>
      <Suspense key={`chart|${k}`} fallback={<CardSkeleton h="h-[340px]" />}>
        <ChartCard p={p} />
      </Suspense>
      <Suspense key={`top|${k}|${p.top}`} fallback={<CardSkeleton h="h-[520px]" />}>
        <TopCard p={p} />
      </Suspense>
    </>
  );
}

function ReportHeader({ ctx }) {
  return (
    <PageHeader title="รายงาน">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-fg-muted">
        <span className="flex items-center gap-2 text-fg">
          {ctx.channel.thumb ? (
            <Image src={ctx.channel.thumb} alt="" width={28} height={28} unoptimized className="size-7 rounded-full bg-track object-cover" />
          ) : null}
          <span className="font-semibold">{ctx.channel.title}</span>
          {ctx.channel.handle && <span className="text-fg-muted">{ctx.channel.handle}</span>}
        </span>
        <span>
          ข้อมูลล่าสุดถึง <span className="font-medium text-fg">{dayLabelBE(ctx.latestKey)}</span> (วันตามเวลาแปซิฟิกของ YouTube)
        </span>
        {ctx.lastSyncAt && <span>Sync ล่าสุด {ctx.lastSyncAt}</span>}
      </div>
    </PageHeader>
  );
}

function NotReady({ ctx }) {
  const text = {
    disconnected: "ยังไม่ได้เชื่อมต่อช่อง YouTube — เชื่อมต่อช่องหลัก @9expert ที่หน้าการเชื่อมต่อก่อน แล้วรายงานจะแสดงที่นี่",
    error: ctx.lastError || "การเชื่อมต่อ YouTube มีปัญหา — ให้ Manager เชื่อมต่อใหม่",
    empty: "เชื่อมต่อแล้ว แต่ยังไม่มีข้อมูล — กด “Sync ตอนนี้” ที่หน้าการเชื่อมต่อเพื่อดึงข้อมูลครั้งแรก",
  }[ctx.state];
  return (
    <>
      <PageHeader title="รายงาน" />
      <section className={card("flex flex-col items-center gap-3 py-12 text-center")}>
        <CircleAlert className={`size-9 ${ctx.state === "error" ? "text-warning" : "text-fg-muted"}`} aria-hidden="true" />
        <p className="max-w-lg text-sm text-fg">{text}</p>
        <Link href={SETTINGS} className={buttonClass("secondary")}>
          <Link2 className="size-4" aria-hidden="true" />
          ไปที่การเชื่อมต่อ
        </Link>
      </section>
    </>
  );
}

function ErrorCard({ title, text }) {
  return (
    <section className={card("flex flex-col gap-2")}>
      {title && <h2 className="text-base font-semibold text-fg">{title}</h2>}
      <p role="alert" className="flex items-start gap-2 text-sm text-warning">
        <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        {text}
      </p>
    </section>
  );
}

const LOAD_ERROR = "โหลดข้อมูลส่วนนี้ไม่สำเร็จ ลองรีเฟรชหน้าอีกครั้ง";
const SPLIT_NOTE = "ยังไม่มีข้อมูลรายวันแยกประเภทครบทุกวันในช่วงนี้ — กด “Sync ตอนนี้” ที่หน้าการเชื่อมต่อเพื่อดึงข้อมูลย้อนหลัง";

/** Run a loader; a failure becomes { failed } (Next's own control-flow errors still propagate). */
async function attempt(fn, label) {
  try {
    return await fn();
  } catch (err) {
    unstable_rethrow(err);
    console.error(`[reports] ${label}: ${err?.name ?? "Error"} ${String(err?.message ?? "").slice(0, 200)}`);
    return { failed: true };
  }
}

function Delta({ cur, prev }) {
  const pct = deltaPct(cur, prev);
  const tone = pct == null || Math.round(pct * 10) === 0 ? "text-fg-muted" : pct > 0 ? "text-success" : "text-danger";
  return <span className={`text-xs font-semibold ${tone}`}>{formatDelta(pct)}</span>;
}

function Kpi({ label, value, cur, prev, note }) {
  return (
    <div className={card("flex flex-col gap-1")}>
      <p className="text-sm text-fg-muted">{label}</p>
      <p className="text-2xl font-bold text-fg">{value}</p>
      <p className="flex flex-wrap items-center gap-x-2 text-xs text-fg-muted">
        <Delta cur={cur} prev={prev} />
        <span>เทียบช่วงก่อนหน้า</span>
      </p>
      {note && <p className="text-xs text-fg-muted">{note}</p>}
    </div>
  );
}

const int = (n) => Math.round(n).toLocaleString();
const signed = (n) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(Math.round(n)).toLocaleString()}`;

async function KpiCards({ p }) {
  const k = await attempt(() => loadKpis(p), "kpis");
  if (k.failed) return <ErrorCard text={LOAD_ERROR} />;
  const s = k.published.split;
  return (
    <div className="flex flex-col gap-2">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="ยอดวิว" value={int(k.views.cur)} cur={k.views.cur} prev={k.views.prev} />
        <Kpi label="เวลารับชม (ชั่วโมง)" value={int(k.hours.cur)} cur={k.hours.cur} prev={k.hours.prev} />
        <Kpi
          label="ผู้ติดตามสุทธิ"
          value={signed(k.subs.cur)}
          cur={k.subs.cur}
          prev={k.subs.prev}
          note={p.type === "all" ? null : "ทั้งช่อง (YouTube ไม่แยกตามประเภทคลิป)"}
        />
        <Kpi
          label="คลิปที่เผยแพร่"
          value={int(k.published.cur)}
          cur={k.published.cur}
          prev={k.published.prev}
          note={`ยาว ${s.video} · Shorts ${s.short} · Live ${s.live}${s.unknown ? ` · ไม่ทราบ ${s.unknown}` : ""}`}
        />
      </div>
      {k.missingSplit && <p className="text-xs text-warning">{SPLIT_NOTE}</p>}
    </div>
  );
}

async function ChartCard({ p }) {
  const c = await attempt(() => loadChart(p), "chart");
  if (c.failed) return <ErrorCard title="ยอดวิวรายวัน" text={LOAD_ERROR} />;
  return (
    <section className={card("flex flex-col gap-3")}>
      <h2 className="text-base font-semibold text-fg">
        ยอดวิวรายวัน{p.type !== "all" && <span className="font-normal text-fg-muted"> · {TYPE_LABEL[p.type]}</span>}
      </h2>
      {c.missingSplit && <p className="text-xs text-warning">{SPLIT_NOTE}</p>}
      <ViewsChart points={c.points} split={c.split} />
    </section>
  );
}

const TYPE_CHIP = {
  video: "bg-accent-soft text-accent-fg",
  short: "bg-sky-500/15 text-sky-600 dark:text-sky-300",
  live: "bg-violet-500/15 text-violet-600 dark:text-violet-300",
  unknown: "bg-track text-fg-muted",
};

async function TopCard({ p }) {
  const t = await attempt(() => loadTop10(p), "top10");
  const error = t.failed ? LOAD_ERROR : t.error;
  return (
    <section className={card("flex flex-col gap-3")}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-fg">
          Top 10{p.type !== "all" && <span className="font-normal text-fg-muted"> · {TYPE_LABEL[p.type]}</span>}
        </h2>
        <nav aria-label="โหมด Top 10" className="inline-flex gap-1 rounded-full border border-control-line bg-control p-1">
          {TOP_MODES.map((m) => (
            <Link
              key={m.key}
              href={reportQuery(p, { top: m.key })}
              scroll={false}
              aria-current={p.top === m.key ? "true" : undefined}
              className={`inline-flex min-h-8 items-center rounded-full px-3 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-brand-500 ${
                p.top === m.key ? "bg-brand-500 text-navy" : "text-fg-muted hover:text-fg"
              }`}
            >
              {m.label}
            </Link>
          ))}
        </nav>
      </div>
      <p className="text-xs text-fg-muted">
        {p.top === "gained" ? "คลิปที่ได้ยอดวิวมากที่สุดในช่วงนี้ (รวมคลิปเก่า)" : "คลิปที่เผยแพร่ในช่วงนี้ เรียงตามยอดวิวปัจจุบัน"}
      </p>
      {error ? (
        <p role="alert" className="flex items-start gap-2 text-sm text-warning">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {error}
        </p>
      ) : t.rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-fg-muted">ไม่มีคลิปในช่วงนี้</p>
      ) : (
        <ol className="flex flex-col divide-y divide-line">
          {t.rows.map((r, i) => (
            <li key={r.videoId} className="relative flex items-center gap-3 py-2.5 hover:bg-card-inset/60">
              <span className="w-6 shrink-0 text-center text-sm font-bold text-fg-muted">{i + 1}</span>
              <div className="relative aspect-video w-28 shrink-0 overflow-hidden rounded-[8px] bg-track sm:w-36">
                {r.thumb && <Image src={r.thumb} alt="" fill unoptimized sizes="144px" className="object-cover" />}
              </div>
              <div className="min-w-0 flex-1">
                <a
                  href={`https://www.youtube.com/watch?v=${r.videoId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="line-clamp-2 text-sm font-medium text-fg after:absolute after:inset-0 focus-visible:outline-2 focus-visible:outline-brand-500"
                >
                  {r.title}
                  <ExternalLink className="ml-1 inline size-3 text-fg-muted" aria-label="(เปิดใน YouTube)" />
                </a>
                <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-muted">
                  <span className={`rounded-full px-2 py-0.5 font-medium ${TYPE_CHIP[r.type] ?? TYPE_CHIP.unknown}`}>{TYPE_LABEL[r.type] ?? r.type}</span>
                  <span>เผยแพร่ {r.published}</span>
                  {r.taskId && (
                    <Link href={`/posts?task=${r.taskId}`} className="relative z-10 rounded-full bg-track px-2 py-0.5 font-medium text-fg hover:text-brand-600">
                      งานใน Studio
                    </Link>
                  )}
                </p>
              </div>
              <div className="shrink-0 text-right text-xs">
                <p className="text-sm font-semibold text-fg">{int(r.views)}</p>
                <p className="text-fg-muted">{p.top === "gained" ? "วิวในช่วง" : "วิวปัจจุบัน"}</p>
                {p.top === "gained" && <p className="mt-0.5 text-fg-muted">รวม {int(r.lifetime)}</p>}
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function CardSkeleton({ h }) {
  return <span className={`block animate-pulse rounded-[24px] bg-track ${h}`} aria-hidden="true" />;
}

function KpiSkeleton() {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-hidden="true">
      {[0, 1, 2, 3].map((i) => (
        <span key={i} className="block h-[118px] animate-pulse rounded-[24px] bg-track" />
      ))}
    </div>
  );
}

function ReportSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-hidden="true">
      <span className="h-8 w-48 animate-pulse rounded-[10px] bg-track" />
      <span className="h-11 w-full max-w-xl animate-pulse rounded-full bg-track" />
      <KpiSkeleton />
      <CardSkeleton h="h-[340px]" />
    </div>
  );
}
