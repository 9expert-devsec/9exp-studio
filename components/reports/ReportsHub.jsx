"use client";

// Reports hub (round 78, Figma 533:267). Search filters the cards by name /
// description; "เปิดล่าสุด" lists the reports this user last opened ON THIS DEVICE
// (localStorage, ./recentReports.js). Groups 01–04 from lib/reports/catalog.js;
// a report not built yet is a muted "เร็วๆ นี้" card, not a link. Platform badges
// come from the server (the real connection state, lib/reports/hub.js).

import { useState } from "react";
import Link from "next/link";
import { Archive, CalendarDays, ChevronRight, Clock, Eye, Folder, Search, SquareCheck, Users } from "lucide-react";
import { REPORTS, REPORT_GROUPS, matchReport, reportByKey } from "@/lib/reports/catalog";
import { getPlatform } from "@/lib/reports/platforms";
import { useRecentReports } from "./recentReports";

const ICONS = { calendar: CalendarDays, folder: Folder, check: SquareCheck, clock: Clock, users: Users, eye: Eye, archive: Archive };
const GROUP_ICON = { publishing: CalendarDays, project: Folder, team: Users, quality: Eye };
const TONE = {
  orange: { band: "bg-[#fff4ec] dark:bg-[#ff6b00]/10", tile: "bg-[#ff6b00]", soft: "bg-[#ff6b00]/10 text-[#ea580c] dark:text-[#ff8a3d]" },
  blue: { band: "bg-[#eef4ff] dark:bg-[#2563eb]/12", tile: "bg-[#2563eb]", soft: "bg-[#2563eb]/10 text-[#2563eb] dark:text-[#7aa7ff]" },
  green: { band: "bg-[#ecfdf3] dark:bg-[#059669]/12", tile: "bg-[#059669]", soft: "bg-[#059669]/10 text-[#059669] dark:text-[#4ade80]" },
  purple: { band: "bg-[#f5f0ff] dark:bg-[#7c3aed]/12", tile: "bg-[#7c3aed]", soft: "bg-[#7c3aed]/10 text-[#7c3aed] dark:text-[#b794ff]" },
};
// Platform cards: the brand colour fills the card (white text) — the same in both themes.
const PLATFORM_FILL = { youtube: "bg-[#e62117]", tiktok: "bg-[#111111] ring-1 ring-white/10", "facebook-reels": "bg-[#1877f2]" };

export default function ReportsHub({ userId, platforms }) {
  const [q, setQ] = useState("");
  const recent = useRecentReports(userId)
    .map(reportByKey)
    .filter((r) => r?.href);
  const shown = REPORTS.filter((r) => matchReport(r, q));

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-h1 text-fg">Reports</h1>
          <p className="mt-1 text-sm text-fg-muted">เลือกหัวข้อตามสิ่งที่อยากรู้ · คลิกเพื่อเปิดรายงาน</p>
        </div>
        <label className="relative w-full sm:w-80">
          <span className="sr-only">ค้นหารายงาน</span>
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-fg-muted" aria-hidden="true" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="ค้นหารายงาน"
            className="min-h-11 w-full rounded-[14px] border border-line bg-card py-2 pl-10 pr-3 text-sm text-fg outline-none placeholder:text-fg-muted focus:border-brand-500 focus:ring-1 focus:ring-brand-500"
          />
        </label>
      </header>

      {recent.length > 0 && !q && (
        // Round 90: below lg the label sits above a sideways-scrolling chip row.
        <nav aria-label="เปิดล่าสุด" className="no-scrollbar -mt-2 flex items-center gap-2 max-lg:-mx-4 max-lg:flex-wrap max-lg:px-4 md:max-lg:-mx-[26px] md:max-lg:px-[26px] lg:flex-wrap">
          <span className="text-sm text-fg-muted max-lg:basis-full">เปิดล่าสุด</span>
          <span className="no-scrollbar flex gap-2 max-lg:-mx-4 max-lg:w-[calc(100%+2rem)] max-lg:overflow-x-auto max-lg:px-4 md:max-lg:-mx-[26px] md:max-lg:w-[calc(100%+52px)] md:max-lg:px-[26px] lg:contents">
          {recent.map((r) => (
            <Link
              key={r.key}
              href={r.href}
              className="inline-flex min-h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-full border border-line bg-card px-3.5 text-sm font-medium text-fg hover:bg-card-inset focus-visible:outline-2 focus-visible:outline-brand-500"
            >
              <ReportGlyph r={r} className="size-4" />
              {r.title}
            </Link>
          ))}
          </span>
        </nav>
      )}

      {shown.length === 0 ? (
        <p className="rounded-[20px] border border-line bg-card px-6 py-12 text-center text-sm text-fg-muted">ไม่พบรายงานที่ตรงกับ “{q}”</p>
      ) : (
        <>
          <PublishingGroup reports={shown.filter((r) => r.group === "publishing")} platforms={platforms} />
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {REPORT_GROUPS.filter((g) => g.key !== "publishing").map((g) => {
              const list = shown.filter((r) => r.group === g.key);
              return list.length ? <ListGroup key={g.key} group={g} reports={list} /> : null;
            })}
          </div>
        </>
      )}
      <p className="text-meta text-fg-muted lg:hidden">Reports เห็นเฉพาะ Manager และ Super admin</p>
    </div>
  );
}

function ReportGlyph({ r, className }) {
  const platform = r.platform ? getPlatform(r.platform) : null;
  if (platform) {
    const Icon = platform.icon;
    return <Icon className={`${className} ${platform.darkColor ? "dark:text-white!" : ""}`} style={{ color: platform.color }} aria-hidden="true" />;
  }
  const Icon = ICONS[r.icon] ?? Folder;
  return <Icon className={`${className} text-fg-muted`} aria-hidden="true" />;
}

function GroupHead({ group, className = "" }) {
  const Icon = GROUP_ICON[group.key];
  const t = TONE[group.tone];
  return (
    <div className={`flex items-center gap-3.5 px-5 py-4 ${t.band} ${className}`}>
      <span className={`flex size-11 shrink-0 items-center justify-center rounded-[12px] text-white ${t.tile}`}>
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <h2 className="font-semibold text-fg">
          <span className="sr-only">{group.no} </span>
          {group.title}
        </h2>
        <p className="mt-0.5 text-xs text-fg-muted">{group.sub}</p>
      </div>
    </div>
  );
}

function PublishingGroup({ reports, platforms }) {
  if (!reports.length) return null;
  const group = REPORT_GROUPS[0];
  return (
    <section className="overflow-hidden rounded-[20px] border border-line bg-card">
      <GroupHead group={group} />
      {/* Round 90: below lg — Publishing Report and YouTube full width, the other platforms in pairs. */}
      <ul className="grid grid-cols-2 gap-3 p-3 sm:gap-4 sm:p-5 xl:grid-cols-4">
        {reports.map((r) => (
          <li key={r.key} className={!r.platform || r.platform === "youtube" ? "max-lg:col-span-2" : ""}>
            {r.platform ? <PlatformCard r={r} status={platforms?.[r.platform]} /> : <FeatureCard r={r} />}
          </li>
        ))}
      </ul>
    </section>
  );
}

const cardBox = "flex h-full min-h-[8.5rem] flex-col gap-1 lg:min-h-[11rem] rounded-[16px] p-4 transition-[box-shadow,transform] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500";

function FeatureCard({ r }) {
  const Icon = ICONS[r.icon] ?? Folder;
  const body = (
    <>
      <div className="mb-3 flex items-start justify-between">
        <span className="flex size-11 items-center justify-center rounded-[12px] border border-line bg-card text-fg">
          <Icon className="size-5" aria-hidden="true" />
        </span>
        <span className="flex size-8 items-center justify-center rounded-full bg-track text-fg" aria-hidden="true">
          <ChevronRight className="size-4" />
        </span>
      </div>
      <h3 className="font-semibold text-fg">{r.title}</h3>
      <p className="text-xs text-fg-muted">{r.question}</p>
      {r.badge && <span className="mt-auto self-start rounded-full bg-track px-2.5 py-1 text-xs font-semibold text-fg">{r.badge}</span>}
    </>
  );
  return (
    <Link href={r.href} className={`${cardBox} border border-line bg-card shadow-sm hover:-translate-y-0.5 hover:shadow-md`}>
      {body}
    </Link>
  );
}

function PlatformCard({ r, status }) {
  const platform = getPlatform(r.platform);
  const Icon = platform.icon;
  const state = status?.state ?? "pending";
  // Built + connected (or reachable to fix): YouTube. TikTok / Facebook Reels have no
  // report yet → not clickable while pending.
  const built = r.platform === "youtube";
  const body = (
    <>
      <div className="mb-3 flex items-start justify-between">
        <span className="flex size-11 items-center justify-center rounded-[12px] bg-white">
          <Icon className="size-5" style={{ color: platform.color === "#000000" ? "#111111" : platform.color }} aria-hidden="true" />
        </span>
        {built && (
          <span className="flex size-8 items-center justify-center rounded-full bg-white/20 text-white" aria-hidden="true">
            <ChevronRight className="size-4" />
          </span>
        )}
      </div>
      <h3 className="font-semibold text-white">{r.title}</h3>
      <p className="text-xs text-white/75">{r.question}</p>
      <span
        className={`mt-auto inline-flex items-center gap-1.5 self-start rounded-full px-2.5 py-1 text-xs font-semibold ${
          state === "connected" ? "bg-white text-[#15803d]" : state === "error" ? "bg-white text-[#b91c1c]" : "bg-white/20 text-white"
        }`}
      >
        {state === "connected" && <span className="size-1.5 rounded-full bg-[#16a34a]" aria-hidden="true" />}
        {status?.text ?? "เร็วๆ นี้"}
      </span>
    </>
  );
  const fill = PLATFORM_FILL[r.platform] ?? "bg-fg";
  if (!built) {
    return (
      <div className={`${cardBox} ${fill}`} aria-disabled="true">
        {body}
      </div>
    );
  }
  return (
    <Link href={r.href} className={`${cardBox} ${fill} shadow-sm hover:-translate-y-0.5 hover:shadow-md`}>
      {body}
    </Link>
  );
}

function ListGroup({ group, reports }) {
  const t = TONE[group.tone];
  return (
    <section className="flex flex-col overflow-hidden rounded-[20px] border border-line bg-card">
      <GroupHead group={group} />
      <ul className="flex flex-col gap-2 p-3">
        {reports.map((r) => {
          const Icon = ICONS[r.icon] ?? Folder;
          const inner = (
            <>
              <span className={`flex size-10 shrink-0 items-center justify-center rounded-[10px] ${t.soft}`}>
                <Icon className="size-[18px]" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className={`truncate font-semibold ${r.href ? "text-fg" : "text-fg-muted"}`}>{r.title}</span>
                  {!r.href && <span className="shrink-0 rounded-full bg-track px-2 py-0.5 text-[10px] font-semibold text-fg-muted">เร็วๆ นี้</span>}
                </span>
                <span className="mt-0.5 block text-xs text-fg-muted max-lg:line-clamp-2 lg:truncate">{r.question}</span>
              </span>
              {r.href && <ChevronRight className="size-4 shrink-0 text-fg-muted" aria-hidden="true" />}
            </>
          );
          return (
            <li key={r.key}>
              {r.href ? (
                <Link href={r.href} className="flex items-center gap-3 rounded-[14px] bg-card-inset px-3.5 py-3 hover:bg-track focus-visible:outline-2 focus-visible:outline-brand-500">
                  {inner}
                </Link>
              ) : (
                <div aria-disabled="true" className="flex items-center gap-3 rounded-[14px] bg-card-inset/60 px-3.5 py-3 opacity-80">
                  {inner}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
