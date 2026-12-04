import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { notFound, unstable_rethrow } from "next/navigation";
import { CircleAlert, Clock, ExternalLink, Eye, Film, Link2, TrendingUp, Users } from "lucide-react";
import { ComingSoonPlatform, PlatformTabs, ViewTabs } from "@/components/reports/PlatformTabs";
import PlaylistBrowser from "@/components/reports/PlaylistBrowser";
import RefreshButton from "@/components/reports/RefreshButton";
import ReportActions from "@/components/reports/ReportActions";
import ReportControls from "@/components/reports/ReportControls";
import ReportsHub from "@/components/reports/ReportsHub";
import { ReportBreadcrumb } from "@/components/reports/shell/ReportShell";
import { RememberReport } from "@/components/reports/recentReports";
import { Donut, Sparkline } from "@/components/reports/Spark";
import ShareDialog from "@/components/reports/ShareDialog";
import ViewsChart from "@/components/reports/ViewsChart";
import { buttonClass } from "@/components/ui/Button";
import { cardClass } from "@/components/ui/Card";
import PageHeader from "@/components/ui/PageHeader";
import { TYPE_COLORS, UNASSIGNED_COLOR, deltaView, roundedPcts } from "@/lib/reports/insights";
import { TOP_MODES, TYPE_LABEL, dayLabelFull, formatDelta, parseReportParams, rangeLabel, reportQuery } from "@/lib/reports/range";
import { getReportAccess } from "@/lib/reports/access";
import { loadReportsHub } from "@/lib/reports/hub";
import { DEFAULT_PLATFORM, PLATFORMS, getPlatform } from "@/lib/reports/platforms";
import { playlistSort } from "@/lib/reports/playlistView";
import { loadStudioPlaylists, shareablePlaylists } from "@/lib/reports/playlists";
import { loadCategories, loadChannelHeader, loadChart, loadKpis, loadMix, loadReportContext, loadTop10 } from "@/lib/reports/youtubeReport";
import { listActiveShareLinks } from "@/lib/share/links";

export const metadata = {
  title: "รายงาน · 9Expert Studio",
};

// Reports (rounds 66–68). Round 68: platform tabs (?platform=, TikTok / Facebook
// Reels are "เร็วๆ นี้" placeholders) and YouTube's ภาพรวม | Playlist (?view=playlist).
// Access (lib/reports/access.js): full access sees everything; the opt-in
// "ดู Playlist ในรายงาน" permission sees YouTube › Playlist only — every other
// variant 404s here, and every loader re-checks on its own.
// The URL holds the whole state (lib/reports/range.js, incl. ?compare=off). Local
// daily data feeds the KPIs, chart and donut; Top 10, categories and the chart's
// peak callout use live Analytics cached 6 h. Each card loads in its own
// <Suspense> (keyed by the params, so a change shows its skeleton) and turns a
// failure into a Thai message inside the card — the rest still renders.
// Built from theme tokens so light and dark both work; the hero KPI card is dark
// in both themes.
export default function ReportsPage({ searchParams }) {
  return (
    <Suspense fallback={<ReportSkeleton />}>
      <Report searchParams={searchParams} />
    </Suspense>
  );
}

const card = (extra = "") => cardClass({ className: extra });
const SETTINGS = "/team/integrations";

const one = (v) => (Array.isArray(v) ? v[0] : v);

async function Hub() {
  const data = await loadReportsHub();
  return <ReportsHub userId={data.userId} platforms={data.platforms} />;
}

async function Report({ searchParams }) {
  // Round 68: full access → every platform / view; the opt-in Playlist permission →
  // YouTube › Playlist only (everything else 404s, here and in every loader).
  const access = await getReportAccess();
  if (!access) notFound();
  const full = access.level === "full";
  const sp = await searchParams;
  // Round 78: a bare /reports is the Reports hub (full access). The YouTube report
  // keeps its URL with any of its params (canonical link: ?platform=youtube).
  if (full && Object.keys(sp ?? {}).length === 0) return <Hub />;
  const remember = full ? <RememberReport userId={String(access.me._id)} id="youtube" /> : null;
  const platform = getPlatform(one(sp?.platform) ?? DEFAULT_PLATFORM);
  if (!platform) notFound();
  const askedView = one(sp?.view);
  if (!full && (platform.key !== "youtube" || askedView === "overview")) notFound();
  const view = askedView === "playlist" || !full ? "playlist" : "overview";

  const platformTabs = <PlatformTabs platforms={full ? PLATFORMS : PLATFORMS.filter((x) => x.key === "youtube")} active={platform.key} />;

  if (platform.key !== "youtube") {
    return (
      <>
        <header>
          <ReportBreadcrumb name={platform.label} className="mb-1" />
          <h1 className="text-[27px] leading-tight font-bold text-fg sm:text-[28px]">รายงาน</h1>
        </header>
        {platformTabs}
        <ComingSoonPlatform platform={platform} />
      </>
    );
  }

  const viewTabs = (
    <ViewTabs
      active={view}
      tabs={[...(full ? [{ key: "overview", label: "ภาพรวม", href: "/reports?platform=youtube" }] : []), { key: "playlist", label: "Playlist", href: "/reports?view=playlist" }]}
    />
  );

  if (view === "playlist") {
    return (
      <>
        {remember}
        <PlaylistTab sp={sp} full={full} platformTabs={platformTabs} viewTabs={viewTabs} />
      </>
    );
  }

  const ctx = await loadReportContext();
  if (ctx.state !== "ready") return <NotReady ctx={ctx} />;

  const p = parseReportParams(sp, { latestKey: ctx.latestKey, firstKey: ctx.firstKey });
  const k = `${p.start}|${p.end}|${p.type}|${p.compare ? 1 : 0}`;
  // Round 72: #report-content is what "รูปภาพ PNG" captures (no sidebar).
  return (
    <div id="report-content" className="flex flex-col gap-6">
      {remember}
      <ReportHeader
        ctx={ctx}
        line={
          <>
            <span>ข้อมูลล่าสุดถึง {dayLabelFull(ctx.latestKey)} (วันตามเวลาแปซิฟิกของ YouTube)</span>
            <SyncNote ctx={ctx} />
          </>
        }
        actions={
          <>
            <ReportActions p={p} rangeText={rangeLabel(p.start, p.end)} compareText={rangeLabel(p.prevStart, p.prevEnd)} typeLabel={p.type === "all" ? "ทุกประเภท" : TYPE_LABEL[p.type]} />
            <RefreshButton />
          </>
        }
      />
      {platformTabs}
      {viewTabs}
      <ReportControls latestKey={ctx.latestKey} firstKey={ctx.firstKey} rangeText={rangeLabel(p.start, p.end)} compareText={rangeLabel(p.prevStart, p.prevEnd)} />
      <Suspense key={`kpi|${k}`} fallback={<KpiSkeleton />}>
        <KpiRow p={p} subscribers={ctx.subscribers} />
      </Suspense>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Suspense key={`chart|${k}`} fallback={<CardSkeleton h="h-[440px]" />}>
          <ChartCard p={p} />
        </Suspense>
        <Suspense key={`mix|${k}`} fallback={<CardSkeleton h="h-[440px]" />}>
          <MixCard p={p} />
        </Suspense>
      </div>
      <Suspense key={`top|${k}|${p.top}`} fallback={<CardSkeleton h="h-[760px]" />}>
        <TopCard p={p} />
      </Suspense>
      <Suspense key={`cat|${k}`} fallback={<CardSkeleton h="h-[520px]" />}>
        <CategoryCard p={p} />
      </Suspense>
      <p className="px-1 text-xs leading-relaxed text-fg-muted">
        ที่มาข้อมูล: YouTube Analytics API (ยอดวิว เวลารับชม ผู้ติดตาม ยอดวิวแยกประเภทคลิปและรายคลิป) และ YouTube Data API (รายการคลิป Playlist ยอดสะสม)
        · ข้อมูลของ YouTube ล่าช้าประมาณ 2–3 วัน · วันที่ในรายงานเป็นวันตามเวลาแปซิฟิกของ YouTube · ยอดวิวรายคลิปและหมวดหมู่แคชไว้ 6 ชั่วโมง
      </p>
    </div>
  );
}

// ─── header ──────────────────────────────────────────────────────────────────
const int = (n) => Math.round(Number(n) || 0).toLocaleString("en-US");
const signed = (n) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(Math.round(n)).toLocaleString("en-US")}`;
const subsText = (s) => (s?.value == null ? "–" : `${s.approx ? "≈" : ""}${int(s.value)}`);
const channelUrl = (ch) =>
  ch?.handle ? `https://www.youtube.com/${ch.handle.startsWith("@") ? ch.handle : `@${ch.handle}`}` : `https://www.youtube.com/channel/${ch?.id ?? ""}`;

function SyncNote({ ctx }) {
  if (!ctx.lastSyncAt) return null;
  return (
    <>
      <span aria-hidden="true">·</span>
      <span className="inline-flex items-center gap-1.5 text-fg">
        <span className={`size-1.5 rounded-full ${ctx.lastSyncOk ? "bg-success" : "bg-warning"}`} aria-hidden="true" />
        Sync ล่าสุด {ctx.lastSyncAt}
        {!ctx.lastSyncOk && <span className="text-warning">(ไม่สำเร็จ)</span>}
      </span>
    </>
  );
}

/** Title row: "รายงาน" + the YouTube badge (YouTube tabs only), a line under it, actions on the right. */
function ReportHeader({ ctx, line, actions }) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div className="flex min-w-0 flex-col gap-2">
        {/* Round 81: the way back to the Reports hub (the shell's breadcrumb). */}
        <ReportBreadcrumb name="YouTube" className="-mb-1" />
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-[27px] leading-tight font-bold text-fg sm:text-[28px]">รายงาน</h1>
          {ctx.channel && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#fff1e8] px-3 py-1 text-xs font-semibold text-[#c2410c] dark:bg-brand-500/15 dark:text-brand-300">
              <span className="size-1.5 rounded-full bg-[#ff0000]" aria-hidden="true" />
              YouTube · {ctx.channel.handle || ctx.channel.title} · ผู้ติดตาม {subsText(ctx.subscribers)}
            </span>
          )}
        </div>
        {line && <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-fg-muted">{line}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

// ─── YouTube › Playlist (round 68; local data only) ─────────────────────────
async function PlaylistTab({ sp, full, platformTabs, viewTabs }) {
  const q = String(one(sp?.q) ?? "").slice(0, 100);
  const sort = playlistSort(one(sp?.sort));
  const pl = one(sp?.pl) ?? null;
  const [head, shareData] = await Promise.all([loadChannelHeader(), full ? Promise.all([shareablePlaylists(), listActiveShareLinks()]) : null]);
  return (
    <>
      <ReportHeader
        ctx={head}
        line={<span>Playlist ทั้งหมดของช่อง · ยอดวิวคือยอดสะสม ณ Sync ล่าสุด {head.lastSyncAt ?? "—"}</span>}
        actions={
          <>
            {head.channel && (
              <a
                href={channelUrl(head.channel)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-10 items-center gap-2 rounded-[12px] border border-line bg-card px-4 text-sm font-semibold text-fg hover:bg-card-inset focus-visible:outline-2 focus-visible:outline-brand-500"
              >
                <ExternalLink className="size-4" aria-hidden="true" />
                เปิดช่องใน YouTube
              </a>
            )}
            {shareData && <ShareDialog playlists={shareData[0]} links={shareData[1]} />}
          </>
        }
      />
      {platformTabs}
      {viewTabs}
      <Suspense key={`pl|${q}|${sort}|${pl}`} fallback={<CardSkeleton h="h-[560px]" />}>
        <PlaylistBody q={q} sort={sort} pl={pl} />
      </Suspense>
    </>
  );
}

async function PlaylistBody({ q, sort, pl }) {
  const data = await attempt(() => loadStudioPlaylists({ q, sort, pl }), "playlists");
  if (data.failed) return <ErrorCard title="Playlist" text={LOAD_ERROR} />;
  return <PlaylistBrowser data={data} base="/reports" keep={{ view: "playlist" }} q={q} sort={sort} heightClass="lg:h-[calc(100dvh-300px)]" />;
}

function NotReady({ ctx }) {
  const text = {
    disconnected: "ยังไม่ได้เชื่อมต่อช่อง YouTube — เชื่อมต่อช่องหลัก @9expert ที่หน้าการเชื่อมต่อก่อน แล้วรายงานจะแสดงที่นี่",
    error: ctx.lastError || "การเชื่อมต่อ YouTube มีปัญหา — ให้ Manager เชื่อมต่อใหม่",
    empty: "เชื่อมต่อแล้ว แต่ยังไม่มีข้อมูล — กด “Sync ตอนนี้” ที่หน้าการเชื่อมต่อเพื่อดึงข้อมูลครั้งแรก",
  }[ctx.state];
  return (
    <>
      <div className="flex flex-col gap-1">
        <ReportBreadcrumb name="YouTube" />
        <PageHeader title="รายงาน" />
      </div>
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

// ─── shared bits ─────────────────────────────────────────────────────────────
function ErrorCard({ title, text, className = "" }) {
  return (
    <section className={card(`flex flex-col gap-2 ${className}`)}>
      {title && <h2 className="text-lg font-semibold text-fg">{title}</h2>}
      <ErrorLine text={text} />
    </section>
  );
}

function ErrorLine({ text }) {
  return (
    <p role="alert" className="flex items-start gap-2 text-sm text-warning">
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      {text}
    </p>
  );
}

const LOAD_ERROR = "โหลดข้อมูลส่วนนี้ไม่สำเร็จ ลองรีเฟรชหน้าอีกครั้ง";
const SPLIT_NOTE = "ยังไม่มีข้อมูลรายวันแยกประเภทครบทุกวันในช่วงนี้ — กด Sync เพื่อดึงข้อมูลย้อนหลัง";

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

const PILL_TONE = {
  light: {
    up: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
    down: "bg-rose-500/12 text-rose-600 dark:text-rose-300",
    flat: "bg-track text-fg-muted",
  },
  dark: { up: "bg-emerald-400/15 text-emerald-300", down: "bg-rose-400/15 text-rose-300", flat: "bg-white/10 text-white/70" },
};

/** Δ pill (nothing when compare is off). */
function DeltaPill({ d, on = "light" }) {
  if (!d) return null;
  const arrow = d.tone === "up" ? "▲" : d.tone === "down" ? "▼" : "";
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${PILL_TONE[on][d.tone]}`}>
      {arrow && <span className="text-[9px]" aria-hidden="true">{arrow}</span>}
      {d.text}
    </span>
  );
}

const deltaTextTone = (pct) =>
  pct == null || Math.round(pct * 10) === 0 ? "text-fg-muted" : pct > 0 ? "text-emerald-700 dark:text-emerald-300" : "text-rose-600 dark:text-rose-300";

const TYPE_NAMES = { video: "คลิปยาว", short: "Shorts", live: "Live", other: "อื่น ๆ" };

function TypeChip({ type }) {
  const color = TYPE_COLORS[type] ?? TYPE_COLORS.unknown;
  return (
    <span className="rounded-[6px] px-1.5 py-0.5 text-[11px] font-semibold" style={{ background: `${color}1f`, color }}>
      {TYPE_LABEL[type] ?? type}
    </span>
  );
}

// ─── KPI row ─────────────────────────────────────────────────────────────────
const ACCENTS = {
  indigo: { tile: "bg-[#eef0ff] text-[#3538cd] dark:bg-[#3538cd]/25 dark:text-[#a5a7ff]", line: "text-[#3538cd] dark:text-[#a5a7ff]" },
  cyan: { tile: "bg-[#e8f6fb] text-[#0b7fa8] dark:bg-[#0b7fa8]/25 dark:text-[#5cc8ec]", line: "text-[#0b7fa8] dark:text-[#5cc8ec]" },
  pink: { tile: "bg-[#fdeef4] text-[#c8286e] dark:bg-[#c8286e]/25 dark:text-[#f472b6]", line: "text-[#c8286e] dark:text-[#f472b6]" },
  amber: { tile: "bg-[#fff4e5] text-[#b45309] dark:bg-[#b45309]/25 dark:text-[#fbbf24]", line: "text-[#b45309] dark:text-[#fbbf24]" },
};

function KpiCard({ id, icon: Icon, label, accent, delta, value, unit, series, footer }) {
  const a = ACCENTS[accent];
  return (
    <section className={card("flex min-w-0 flex-col justify-between gap-3")}>
      <div className="flex items-center justify-between gap-2">
        <p className="flex min-w-0 items-center gap-2.5 text-sm font-medium text-fg">
          <span className={`flex size-8 shrink-0 items-center justify-center rounded-[10px] ${a.tile}`}>
            <Icon className="size-4" aria-hidden="true" />
          </span>
          <span className="truncate">{label}</span>
        </p>
        <DeltaPill d={delta} />
      </div>
      <div className="flex items-end justify-between gap-3">
        <p className="flex min-w-0 items-baseline gap-1.5">
          <span className="text-[32px] leading-none font-bold text-fg tabular-nums">{value}</span>
          <span className="text-sm text-fg-muted">{unit}</span>
        </p>
        <span className={a.line}>
          <Sparkline id={`sp-${id}`} values={series} color="currentColor" className="h-11 w-[120px]" />
        </span>
      </div>
      <div className="min-h-4 text-xs text-fg-muted">{footer}</div>
    </section>
  );
}

async function KpiRow({ p, subscribers }) {
  const k = await attempt(() => loadKpis(p), "kpis");
  if (k.failed) return <ErrorCard text={LOAD_ERROR} />;
  const s = k.published.split;
  const dv = (x) => deltaView(p.compare, x.cur, x.prev);
  const views = dv(k.views);
  const mixPct = roundedPcts(["video", "short", "live"].map((t) => k.mix.rows.find((r) => r.key === t).views));
  const compareFooter = p.compare ? "เทียบช่วงก่อนหน้า" : `${p.days.toLocaleString("en-US")} วันในช่วงที่เลือก`;
  return (
    <div className="flex flex-col gap-2">
      <div className="grid gap-4 xl:grid-cols-[520px_minmax(0,1fr)]">
        {/* Hero: dark in both themes. */}
        <section
          className="relative isolate flex min-h-[300px] flex-col overflow-hidden rounded-[22px] p-6 text-white sm:p-7"
          style={{ backgroundImage: "linear-gradient(135deg, #0b2537 0%, #1b1640 100%)" }}
        >
          <span className="pointer-events-none absolute -top-28 -right-20 -z-10 size-80 rounded-full bg-[#ff5100]/40 blur-3xl" aria-hidden="true" />
          <p className="flex items-center gap-2 text-sm font-medium text-white/85">
            <Eye className="size-4" aria-hidden="true" />
            ยอดวิวทั้งหมด{p.type !== "all" && ` · ${TYPE_LABEL[p.type]}`}
          </p>
          <p className="mt-3 text-[52px] leading-none font-bold tabular-nums sm:text-[64px]">{int(k.views.cur)}</p>
          {views && (
            <p className="mt-4 flex flex-wrap items-center gap-2 text-sm text-white/60">
              <DeltaPill d={views} on="dark" />
              จาก {int(k.views.prev)} ในช่วงก่อนหน้า
            </p>
          )}
          {p.type === "all" && k.mix.total > 0 && (
            <ul className="mt-5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-white/70">
              {["video", "short", "live"].map((t, i) => (
                <li key={t} className="flex items-center gap-1.5">
                  <span className="size-2 rounded-full" style={{ background: TYPE_COLORS[t] }} aria-hidden="true" />
                  {TYPE_NAMES[t]} <span className="font-semibold text-white">{mixPct[i]}%</span>
                </li>
              ))}
            </ul>
          )}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-[96px]">
            <Sparkline id="sp-hero" values={k.series.views} color="#ff6b00" className="h-full w-full" strokeWidth={2} fillOpacity={0.45} />
          </div>
          <span className="min-h-[96px] flex-1" aria-hidden="true" />
        </section>

        <div className="grid gap-4 sm:grid-cols-2">
          <KpiCard
            id="hours"
            icon={Clock}
            label="เวลารับชม"
            accent="indigo"
            delta={dv(k.hours)}
            value={int(k.hours.cur)}
            unit="ชม."
            series={k.series.hours}
            footer={compareFooter}
          />
          <KpiCard
            id="subs"
            icon={Users}
            label="ผู้ติดตามเพิ่มสุทธิ"
            accent="cyan"
            delta={dv(k.subs)}
            value={signed(k.subs.cur)}
            unit="คน"
            series={k.series.subs}
            footer={
              <>
                <span className="font-semibold text-[#0b7fa8] dark:text-[#5cc8ec]">รวมทั้งช่อง {subsText(subscribers)} คน</span>
                {p.type !== "all" && <span> · ทั้งช่อง (YouTube ไม่แยกตามประเภทคลิป)</span>}
              </>
            }
          />
          <KpiCard
            id="pub"
            icon={Film}
            label="คลิปที่เผยแพร่"
            accent="pink"
            delta={dv(k.published)}
            value={int(k.published.cur)}
            unit="คลิป"
            series={k.series.published}
            footer={`ยาว ${s.video} · Shorts ${s.short} · Live ${s.live} · ไม่ทราบ ${s.unknown}`}
          />
          <KpiCard
            id="avg"
            icon={TrendingUp}
            label="วิวเฉลี่ยต่อวัน"
            accent="amber"
            delta={dv(k.avg)}
            value={int(k.avg.cur)}
            unit="วิว"
            series={k.series.views}
            footer={compareFooter}
          />
        </div>
      </div>
      {k.missingSplit && <p className="text-xs text-warning">{SPLIT_NOTE}</p>}
    </div>
  );
}

// ─── chart + donut ───────────────────────────────────────────────────────────
async function ChartCard({ p }) {
  const c = await attempt(() => loadChart(p), "chart");
  if (c.failed) return <ErrorCard title="ยอดวิวรายวัน" text={LOAD_ERROR} />;
  return (
    <section className={card("flex min-w-0 flex-col gap-3")}>
      <ViewsChart points={c.points} split={c.split} type={p.type} compare={p.compare} peak={c.peak} />
      {c.missingSplit && <p className="text-xs text-warning">{SPLIT_NOTE}</p>}
    </section>
  );
}

async function MixCard({ p }) {
  const m = await attempt(() => loadMix(p), "mix");
  if (m.failed) return <ErrorCard title="สัดส่วนยอดวิว" text={LOAD_ERROR} />;
  const rows = m.rows.filter((r) => r.key !== "other" || r.views > 0);
  const pcts = roundedPcts(rows.map((r) => r.views));
  return (
    <section className={card("flex min-w-0 flex-col gap-4")}>
      <div>
        <h2 className="text-lg font-semibold text-fg">สัดส่วนยอดวิว</h2>
        <p className="mt-0.5 text-sm text-fg-muted">แยกตามประเภทคลิป{p.type !== "all" && " · ทุกประเภท"}</p>
      </div>
      <div className="flex justify-center py-2">
        <Donut total={m.total} label="วิวรวม" segments={rows.map((r) => ({ key: r.key, value: r.views, color: TYPE_COLORS[r.key] }))} />
      </div>
      <ul className="flex flex-col gap-3.5">
        {rows.map((r, i) => (
          <li key={r.key} className="flex items-center gap-3">
            <span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: TYPE_COLORS[r.key] }} aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className={`text-sm font-semibold ${p.type === r.key ? "text-fg underline decoration-2 underline-offset-4" : "text-fg"}`}>{TYPE_NAMES[r.key]}</p>
              {r.key !== "other" && <p className="text-xs text-fg-muted">{int(m.newClips[r.key])} คลิปใหม่ในช่วง</p>}
            </div>
            <span className="text-sm font-semibold text-fg tabular-nums">{int(r.views)}</span>
            <span
              className="w-11 rounded-[6px] py-0.5 text-center text-xs font-semibold tabular-nums"
              style={{ background: `${TYPE_COLORS[r.key]}1f`, color: TYPE_COLORS[r.key] }}
            >
              {pcts[i]}%
            </span>
          </li>
        ))}
      </ul>
      {m.missing > 0 && <p className="text-xs text-warning">{SPLIT_NOTE}</p>}
    </section>
  );
}

// ─── Top 10 ──────────────────────────────────────────────────────────────────
const MEDALS = ["#f5b301", "#a8b3c7", "#d08a4e"];
const ytUrl = (id) => `https://www.youtube.com/watch?v=${id}`;
function duration(sec) {
  const s = Math.max(0, Math.round(sec || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${r}` : `${m}:${r}`;
}

function Thumb({ r, className, sizes, children }) {
  return (
    <div className={`relative overflow-hidden bg-track ${className}`}>
      {/* Round 72: optimized (served from this origin) so the PNG export can draw it. */}
      {r.thumb && <Image src={r.thumb} alt="" fill sizes={sizes} className="object-cover" />}
      {r.durationSec > 0 && (
        <span className="absolute right-1.5 bottom-1.5 rounded-[6px] bg-black/75 px-1.5 py-0.5 text-[11px] font-semibold text-white tabular-nums">
          {duration(r.durationSec)}
        </span>
      )}
      {children}
    </div>
  );
}

/** The card / row title: a stretched link to YouTube (the task link sits above it, z-10). */
function YtLink({ r, className }) {
  return (
    <a
      href={ytUrl(r.videoId)}
      target="_blank"
      rel="noopener noreferrer"
      title={r.title}
      className={`text-fg after:absolute after:inset-0 after:rounded-[inherit] after:content-[''] focus-visible:outline-2 focus-visible:outline-brand-500 ${className}`}
    >
      {r.title}
      <span className="sr-only"> (เปิดใน YouTube แท็บใหม่)</span>
    </a>
  );
}

function TaskLine({ task }) {
  if (!task) {
    return (
      <p className="flex items-center gap-1.5 text-xs text-fg-muted">
        <Link2 className="size-3.5" aria-hidden="true" />
        ยังไม่ผูกกับงานใน Studio
      </p>
    );
  }
  return (
    <Link
      href={`/posts?task=${task.id}`}
      className="relative z-10 flex w-fit items-center gap-1.5 text-xs font-medium text-[#3538cd] hover:underline dark:text-[#a5a7ff]"
    >
      <Link2 className="size-3.5" aria-hidden="true" />
      งานใน Studio: {task.code}
      {task.assignee && ` · ${task.assignee}`}
    </Link>
  );
}

const viewsText = (n) => (n == null ? "–" : int(n));

function PodiumCard({ r, rank }) {
  const first = rank === 1;
  return (
    <li
      className={`relative flex min-w-0 flex-col gap-3 rounded-[18px] border p-3 transition-colors ${
        first ? "border-[#ffd2b0] bg-[#fff7f0] dark:border-brand-500/35 dark:bg-brand-500/10" : "border-line bg-card-inset"
      }`}
    >
      <Thumb r={r} className="aspect-video w-full rounded-[12px]" sizes="(min-width: 768px) 360px, 100vw">
        <span className="absolute top-2 left-2 inline-flex items-center gap-1.5 rounded-full bg-white px-2 py-0.5 text-xs font-bold text-[#0b2537] shadow">
          <span className="size-2 rounded-full" style={{ background: MEDALS[rank - 1] }} aria-hidden="true" />#{rank}
        </span>
      </Thumb>
      <div className="flex min-w-0 flex-col gap-2 px-1">
        <YtLink r={r} className="line-clamp-2 min-h-10 text-sm font-semibold" />
        <p className="flex flex-wrap items-center gap-1.5 text-xs text-fg-muted">
          <TypeChip type={r.type} />
          <span>เผยแพร่ {r.published}</span>
        </p>
        <div className="flex items-end justify-between gap-2">
          <div>
            <p className={`text-[28px] leading-none font-bold tabular-nums ${first ? "text-[#ff5100]" : "text-fg"}`}>{viewsText(r.views)}</p>
            <p className="mt-1 text-xs text-fg-muted">วิวในช่วงนี้</p>
          </div>
          <div className="text-right">
            <p className="text-sm font-semibold text-fg tabular-nums">{int(r.lifetime)}</p>
            <p className="text-xs text-fg-muted">ยอดสะสม</p>
          </div>
        </div>
        {r.share != null && (
          <div className="flex flex-col gap-1.5">
            <p className="flex justify-between text-xs text-fg-muted">
              <span>สัดส่วนของวิวทั้งหมด</span>
              <span className="font-semibold text-fg tabular-nums">{r.share.toFixed(1)}%</span>
            </p>
            <span className="block h-1.5 overflow-hidden rounded-full bg-track">
              <span className={`block h-full rounded-full ${first ? "bg-[#ff5100]" : "bg-fg"}`} style={{ width: `${Math.min(100, r.share)}%` }} />
            </span>
          </div>
        )}
        <TaskLine task={r.task} />
      </div>
    </li>
  );
}

function TopRow({ r, rank, max }) {
  const w = max ? Math.max(2, ((r.views ?? r.lifetime) / max) * 100) : 0;
  return (
    <li className="relative flex items-center gap-3 border-t border-line py-3 sm:gap-4">
      <span className="w-6 shrink-0 text-center text-sm font-semibold text-fg-muted tabular-nums">{rank}</span>
      <Thumb r={r} className="h-[63px] w-[112px] shrink-0 rounded-[10px]" sizes="112px" />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <YtLink r={r} className="truncate text-sm font-semibold" />
        <p className="flex flex-wrap items-center gap-1.5 text-xs text-fg-muted">
          <TypeChip type={r.type} />
          <span>เผยแพร่ {r.published}</span>
          {r.task && (
            <Link href={`/posts?task=${r.task.id}`} className="relative z-10 font-medium text-[#3538cd] hover:underline dark:text-[#a5a7ff]">
              {r.task.code}
            </Link>
          )}
        </p>
      </div>
      <div className="flex w-24 shrink-0 flex-col items-end gap-1.5 sm:w-[260px]">
        <p className="flex items-baseline gap-1.5">
          <span className="text-sm font-bold text-fg tabular-nums">{viewsText(r.views)}</span>
          <span className="hidden text-xs text-fg-muted sm:inline">รวม {int(r.lifetime)}</span>
        </p>
        <span className="flex h-1.5 w-full justify-end overflow-hidden rounded-full bg-track">
          <span className="block h-full rounded-full" style={{ width: `${Math.min(100, w)}%`, background: TYPE_COLORS[r.type] ?? TYPE_COLORS.unknown }} />
        </span>
      </div>
    </li>
  );
}

async function TopCard({ p }) {
  const t = await attempt(() => loadTop10(p), "top10");
  const error = t.failed ? LOAD_ERROR : t.error;
  const rows = t.rows ?? [];
  const max = rows.length ? rows[0].views ?? rows[0].lifetime : 0;
  return (
    <section className={card("flex flex-col gap-4")}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-fg">
            Top 10 คลิป{p.type !== "all" && <span className="font-normal text-fg-muted"> · {TYPE_LABEL[p.type]}</span>}
          </h2>
          <p className="mt-0.5 text-sm text-fg-muted">
            {p.top === "gained" ? "คลิปที่ได้ยอดวิวมากที่สุดในช่วงนี้ (รวมคลิปเก่า)" : "คลิปที่เผยแพร่ในช่วงนี้ เรียงตามยอดวิวในช่วง"} · กดที่คลิปเพื่อเปิด YouTube
          </p>
        </div>
        <nav aria-label="โหมด Top 10" className="inline-flex gap-0.5 rounded-[12px] bg-card-inset p-1">
          {TOP_MODES.map((m) => (
            <Link
              key={m.key}
              href={reportQuery(p, { top: m.key })}
              scroll={false}
              aria-current={p.top === m.key ? "true" : undefined}
              className={`inline-flex min-h-8 items-center rounded-[9px] px-3 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-brand-500 ${
                p.top === m.key ? "bg-[#ff5100] text-white shadow-sm" : "text-fg-muted hover:text-fg"
              }`}
            >
              {m.label}
            </Link>
          ))}
        </nav>
      </div>
      {error ? (
        <ErrorLine text={error} />
      ) : rows.length === 0 ? (
        <p className="py-8 text-center text-sm text-fg-muted">ไม่มีคลิปในช่วงนี้</p>
      ) : (
        <>
          {t.partial && <p className="text-xs text-warning">{t.partial} — แสดงตามยอดสะสมแทน</p>}
          <ol className="grid gap-4 md:grid-cols-3">
            {rows.slice(0, 3).map((r, i) => (
              <PodiumCard key={r.videoId} r={r} rank={i + 1} />
            ))}
          </ol>
          {rows.length > 3 && (
            <ol className="flex flex-col" start={4}>
              {rows.slice(3).map((r, i) => (
                <TopRow key={r.videoId} r={r} rank={i + 4} max={max} />
              ))}
            </ol>
          )}
        </>
      )}
    </section>
  );
}

// ─── categories ──────────────────────────────────────────────────────────────
const pct1 = (n) => `${(n ?? 0).toFixed(1)}%`;

function CatRow({ color, title, sub, views: v, pct, delta, max, compare, muted = false }) {
  return (
    <li className="flex items-center gap-3 rounded-[12px] px-2 py-2.5 hover:bg-card-inset">
      <span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: color }} aria-hidden="true" />
      <div className="w-36 min-w-0 shrink-0 sm:w-56">
        <p className={`truncate text-sm font-semibold ${muted ? "text-fg-muted" : "text-fg"}`} title={title}>
          {title}
        </p>
        {sub && <p className="text-xs text-fg-muted">{sub}</p>}
      </div>
      <span className="hidden h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-track md:block">
        <span className="block h-full rounded-full" style={{ width: `${max ? Math.max(1, (v / max) * 100) : 0}%`, background: color, opacity: muted ? 0.6 : 1 }} />
      </span>
      <span className="ml-auto w-20 shrink-0 text-right text-sm font-bold text-fg tabular-nums">{int(v)}</span>
      <span className="w-12 shrink-0 text-right text-xs text-fg-muted tabular-nums">{pct1(pct)}</span>
      {compare && <span className={`w-14 shrink-0 text-right text-xs font-semibold tabular-nums ${deltaTextTone(delta)}`}>{formatDelta(delta)}</span>}
    </li>
  );
}

function Mover({ label, m, dir }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs font-medium text-fg-muted">{label}</p>
      {m ? (
        <>
          {dir === "up" ? (
            <>
              <p className="flex items-center gap-2 text-lg font-bold text-fg">
                <span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: m.color }} aria-hidden="true" />
                <span className="min-w-0 truncate">{m.title}</span>
              </p>
              <p className="flex items-baseline gap-2">
                <span className="text-[32px] leading-none font-bold text-emerald-700 tabular-nums dark:text-emerald-300">{formatDelta(m.deltaPct)}</span>
                <span className="text-xs text-fg-muted">เทียบช่วงก่อนหน้า</span>
              </p>
            </>
          ) : (
            <p className="flex flex-wrap items-baseline gap-x-2 text-base font-semibold text-fg">
              <span className="min-w-0 truncate">{m.title}</span>
              <span className="font-bold text-rose-600 tabular-nums dark:text-rose-300">{formatDelta(m.deltaPct)}</span>
            </p>
          )}
          <p className="text-sm leading-relaxed text-fg-muted">{m.sentence}</p>
        </>
      ) : (
        <p className="text-sm text-fg-muted">{dir === "up" ? "ไม่มีหมวดที่ยอดเพิ่มขึ้นในช่วงนี้" : "ไม่มีหมวดที่ยอดลดลงในช่วงนี้"}</p>
      )}
    </div>
  );
}

async function CategoryCard({ p }) {
  const c = await attempt(() => loadCategories(p), "categories");
  const title = (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="text-lg font-semibold text-fg">ยอดวิวตามหมวดหมู่{p.type !== "all" && <span className="font-normal text-fg-muted"> · {TYPE_LABEL[p.type]}</span>}</h2>
        <p className="mt-0.5 text-sm text-fg-muted">ตาม Playlist ของช่อง (sync จากช่องจริง) · 1 คลิปนับใน 1 playlist หลัก</p>
      </div>
      <Link href="/reports?view=playlist" className="text-sm font-semibold text-[#ff5100] hover:underline focus-visible:outline-2 focus-visible:outline-brand-500">
        ดู Playlist ทั้งหมด →
      </Link>
    </div>
  );
  if (c.failed || c.error) {
    return (
      <section className={card("flex flex-col gap-4")}>
        {title}
        <ErrorLine text={c.error ?? LOAD_ERROR} />
      </section>
    );
  }
  if (c.empty) {
    return (
      <section className={card("flex flex-col gap-4")}>
        {title}
        <p className="py-6 text-center text-sm text-fg-muted">ยังไม่มีข้อมูล Playlist — กด Sync เพื่อดึง Playlist จากช่อง</p>
      </section>
    );
  }
  const max = Math.max(c.rows[0]?.views ?? 0, c.unassigned.views);
  return (
    <section className={card("flex flex-col gap-4")}>
      {title}
      <div className={`grid gap-6 ${p.compare ? "lg:grid-cols-[minmax(0,1fr)_300px]" : ""}`}>
        <ul className="flex min-w-0 flex-col">
          {c.rows.map((r) => (
            <CatRow
              key={r.playlistId}
              color={r.color}
              title={r.title}
              sub={r.newClips ? `ใหม่ ${r.newClips} คลิป` : null}
              views={r.views}
              pct={r.pct}
              delta={r.deltaPct}
              max={max}
              compare={p.compare}
            />
          ))}
          {c.more && (
            <CatRow color="var(--color-line)" title={`+${c.more.count} playlist`} sub="playlist อื่น ๆ รวมกัน" views={c.more.views} pct={c.more.pct} delta={c.more.deltaPct} max={max} compare={p.compare} muted />
          )}
          <CatRow
            color={UNASSIGNED_COLOR}
            title="ไม่อยู่ใน playlist ใด"
            sub={c.unassigned.newClips ? `ใหม่ ${c.unassigned.newClips} คลิป` : "—"}
            views={c.unassigned.views}
            pct={c.unassigned.pct}
            delta={c.unassigned.deltaPct}
            max={max}
            compare={p.compare}
            muted
          />
        </ul>
        {p.compare && (
          <aside className="flex flex-col gap-5 rounded-[18px] bg-card-inset p-5">
            <Mover label="หมวดที่โตที่สุด" m={c.up} dir="up" />
            <hr className="border-line" />
            <Mover label="ลดลงมากที่สุด" m={c.down} dir="down" />
          </aside>
        )}
      </div>
    </section>
  );
}

// ─── skeletons ───────────────────────────────────────────────────────────────
function CardSkeleton({ h }) {
  return <span className={`block animate-pulse rounded-[24px] bg-track ${h}`} aria-hidden="true" />;
}

function KpiSkeleton() {
  return (
    <div className="grid gap-4 xl:grid-cols-[520px_minmax(0,1fr)]" aria-hidden="true">
      <span className="block h-[300px] animate-pulse rounded-[22px] bg-track" />
      <div className="grid gap-4 sm:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className="block h-[142px] animate-pulse rounded-[24px] bg-track" />
        ))}
      </div>
    </div>
  );
}

function ReportSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-hidden="true">
      <span className="h-8 w-72 animate-pulse rounded-[10px] bg-track" />
      <span className="h-14 w-full animate-pulse rounded-[18px] bg-track" />
      <KpiSkeleton />
      <CardSkeleton h="h-[440px]" />
    </div>
  );
}

