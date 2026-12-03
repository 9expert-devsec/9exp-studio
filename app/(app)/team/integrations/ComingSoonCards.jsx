import { card } from "@/components/team/styles";
import { PLATFORMS } from "@/lib/reports/platforms";

// TikTok / Facebook Reels connection placeholders (round 68): disabled "เร็วๆ นี้"
// cards under the YouTube card. No OAuth yet — TikTok waits on its developer-app
// sandbox; both arrive in later rounds (lib/reports/platforms.js).
export default function ComingSoonCards() {
  return PLATFORMS.filter((p) => p.status === "coming").map((p) => {
    const Icon = p.icon;
    return (
      <section key={p.key} aria-labelledby={`int-${p.key}`} className={`${card} flex items-center gap-4 p-5 opacity-80`}>
        <span className="flex size-12 shrink-0 items-center justify-center rounded-[14px] bg-card-inset">
          <Icon className={`size-6 ${p.darkColor ? "dark:text-white!" : ""}`} style={{ color: p.color }} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id={`int-${p.key}`} className="text-base font-semibold text-fg">
            {p.label}
          </h2>
          <p className="mt-0.5 text-sm text-fg-muted">กำลังเตรียมการเชื่อมต่อ — จะใช้กับเมนู Reports เมื่อเชื่อมต่อแล้ว</p>
        </div>
        <span className="shrink-0 rounded-full bg-track px-2.5 py-0.5 text-xs font-semibold text-fg-muted">เร็วๆ นี้</span>
      </section>
    );
  });
}
