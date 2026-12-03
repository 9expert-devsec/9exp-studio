// The two-column Playlist layout (round 68), server-rendered. Shared by the Studio
// YouTube › Playlist tab and the public share page /s/[token]: the caller passes
// the already-built data (lib/reports/playlists.js), the base path and the params
// to keep in every link. Each column scrolls inside its own card.
// Shows only public-safe fields; with data.showViews off, no view numbers exist in
// `data` at all, and the view tiles / columns are not rendered.

import Image from "next/image";
import Link from "next/link";
import PlaylistClips from "@/components/reports/PlaylistClips";
import PlaylistSearch from "@/components/reports/PlaylistSearch";
import { queryString } from "@/lib/reports/playlistView";

const int = (n) => Math.round(Number(n) || 0).toLocaleString("en-US");

function Tile({ label, children, grow = false }) {
  return (
    <div className={`flex min-w-0 flex-col gap-1 rounded-[14px] bg-card-inset px-4 py-3 ${grow ? "flex-1" : "shrink-0"}`}>
      <span className="text-xs text-fg-muted">{label}</span>
      <span className="truncate text-base font-bold text-fg">{children}</span>
    </div>
  );
}

/**
 * @param {{ data: object, base: string, keep: Record<string,string>, q: string, sort: string, heightClass?: string }} props
 */
export default function PlaylistBrowser({ data, base, keep, q, sort, heightClass = "lg:h-[calc(100dvh-280px)]" }) {
  const d = data.detail;
  const href = (pl) => `${base}${queryString({ ...keep, q, sort: sort === "views" ? "" : sort, pl })}`;

  if (!data.total) {
    return (
      <section className="rounded-[24px] border border-line bg-card px-6 py-14 text-center text-sm text-fg-muted">
        ยังไม่มีข้อมูล Playlist — ข้อมูลจะมาหลัง Sync ช่อง YouTube ครั้งถัดไป
      </section>
    );
  }

  return (
    <div className={`grid min-h-[560px] gap-4 lg:grid-cols-[360px_minmax(0,1fr)] ${heightClass}`}>
      <section aria-label="รายการ playlist" className="flex min-h-0 flex-col gap-3 rounded-[24px] border border-line bg-card p-4">
        <PlaylistSearch base={base} keep={{ ...keep, pl: data.selectedId ?? "" }} q={q} sort={sort} count={data.index.length} />
        {data.index.length === 0 ? (
          <p className="py-8 text-center text-sm text-fg-muted">ไม่พบ playlist หรือคลิปที่ตรงกับ “{q}”</p>
        ) : (
          <ul className="-mx-1 flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-1 max-lg:max-h-[420px]">
            {data.index.map((r) => {
              const on = r.playlistId === data.selectedId;
              return (
                <li key={r.playlistId}>
                  <Link
                    href={href(r.playlistId)}
                    scroll={false}
                    aria-current={on ? "true" : undefined}
                    className={`flex items-center gap-3 rounded-[12px] border p-2 transition-colors focus-visible:outline-2 focus-visible:outline-brand-500 ${
                      on ? "border-[#ffb98a] bg-[#fff4ec] dark:border-brand-500/45 dark:bg-brand-500/12" : "border-transparent hover:bg-card-inset"
                    }`}
                  >
                    <span className="relative h-[45px] w-[80px] shrink-0 overflow-hidden rounded-[8px] bg-track">
                      {r.thumb && <Image src={r.thumb} alt="" fill unoptimized sizes="80px" className="object-cover" />}
                      <span className="absolute right-1 bottom-1 rounded-[4px] bg-black/75 px-1 text-[10px] font-semibold text-white tabular-nums">{r.count}</span>
                    </span>
                    <span className="min-w-0">
                      <span className={`block truncate text-sm font-semibold ${on ? "text-[#e04800] dark:text-brand-300" : "text-fg"}`}>{r.title}</span>
                      <span className="block text-xs text-fg-muted">
                        {int(r.count)} คลิป{r.views != null && ` · ${int(r.views)} วิว`}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-label="รายละเอียด playlist" className="min-h-0 overflow-y-auto rounded-[24px] border border-line bg-card p-5">
        {!d ? (
          <p className="py-10 text-center text-sm text-fg-muted">เลือก playlist ทางซ้ายเพื่อดูคลิป</p>
        ) : (
          <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-4 sm:flex-row">
              <div className="relative h-[108px] w-[192px] shrink-0 overflow-hidden rounded-[14px] bg-track">
                {d.thumb && <Image src={d.thumb} alt="" fill unoptimized sizes="192px" className="object-cover" />}
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-bold tracking-[0.12em] text-[#ff5100]">PLAYLIST</p>
                <h2 className="mt-1 text-xl leading-snug font-bold text-fg">{d.title}</h2>
                {d.description && <p className="mt-1.5 text-sm leading-relaxed whitespace-pre-line text-fg-muted line-clamp-4">{d.description}</p>}
                <a
                  href={`https://www.youtube.com/playlist?list=${d.playlistId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-block text-xs font-medium text-fg-muted underline-offset-2 hover:text-fg hover:underline"
                >
                  เปิด playlist ใน YouTube ↗
                </a>
              </div>
            </div>

            <div className="flex flex-wrap gap-3">
              <Tile label="คลิปทั้งหมด">{int(d.stats.count)}</Tile>
              {d.stats.views != null && <Tile label="ยอดวิวรวม">{int(d.stats.views)}</Tile>}
              <Tile label="คลิปล่าสุด">{d.stats.latest}</Tile>
              {d.stats.top !== undefined && (
                <Tile label="คลิปยอดวิวสูงสุด" grow>
                  <span title={d.stats.top?.title}>{d.stats.top?.title ?? "—"}</span>
                </Tile>
              )}
            </div>

            <PlaylistClips key={d.playlistId} clips={d.clips} showViews={data.showViews} />
          </div>
        )}
      </section>
    </div>
  );
}
