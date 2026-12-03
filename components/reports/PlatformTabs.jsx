// /reports navigation (round 68), server-rendered links — the URL is the state
// (?platform= · ?view=). PlatformTabs: icon + label per platform (lib/reports/
// platforms.js). ViewTabs: YouTube's ภาพรวม | Playlist text tabs, orange underline.
// The page passes only the tabs the viewer may open (a Playlist-only role sees
// YouTube › Playlist alone); the server also 404s every other variant for them.

import Link from "next/link";

export function PlatformTabs({ platforms, active }) {
  return (
    <nav aria-label="แพลตฟอร์ม" className="flex flex-wrap gap-2">
      {platforms.map((p) => {
        const on = p.key === active;
        const Icon = p.icon;
        return (
          <Link
            key={p.key}
            href={p.key === "youtube" ? "/reports" : `/reports?platform=${p.key}`}
            aria-current={on ? "page" : undefined}
            className={`inline-flex min-h-10 items-center gap-2 rounded-[12px] border px-3.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-brand-500 ${
              on ? "border-line bg-card text-fg shadow-sm" : "border-transparent text-fg-muted hover:bg-card hover:text-fg"
            }`}
          >
            <Icon className={`size-4 ${p.darkColor ? "dark:text-white!" : ""}`} style={{ color: p.color }} aria-hidden="true" />
            {p.label}
            {p.status === "coming" && <span className="rounded-full bg-track px-1.5 py-0.5 text-[10px] font-semibold text-fg-muted">เร็วๆ นี้</span>}
          </Link>
        );
      })}
    </nav>
  );
}

export function ViewTabs({ tabs, active }) {
  return (
    <nav aria-label="มุมมอง YouTube" className="flex gap-6 border-b border-line">
      {tabs.map((t) => {
        const on = t.key === active;
        return (
          <Link
            key={t.key}
            href={t.href}
            aria-current={on ? "page" : undefined}
            className={`-mb-px border-b-2 pb-2.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-brand-500 ${
              on ? "border-[#ff5100] text-fg" : "border-transparent text-fg-muted hover:text-fg"
            }`}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function ComingSoonPlatform({ platform }) {
  const Icon = platform.icon;
  return (
    <section className="flex flex-col items-center gap-3 rounded-[24px] border border-line bg-card px-6 py-16 text-center">
      <span className="flex size-20 items-center justify-center rounded-[24px] bg-card-inset">
        <Icon className={`size-10 ${platform.darkColor ? "dark:text-white!" : ""}`} style={{ color: platform.color }} aria-hidden="true" />
      </span>
      <h2 className="text-lg font-semibold text-fg">ยังไม่ได้เชื่อมต่อ {platform.label}</h2>
      <p className="max-w-md text-sm text-fg-muted">กำลังเตรียมการเชื่อมต่อ — จะแสดงรายงานที่นี่เมื่อเชื่อมต่อแล้ว</p>
      <span className="rounded-full bg-track px-2.5 py-0.5 text-xs font-semibold text-fg-muted">เร็วๆ นี้</span>
    </section>
  );
}
