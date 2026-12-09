"use client";

// "คลิปใน playlist" table (round 68): sort (ลำดับใน playlist · ยอดวิว · ล่าสุด) and
// "แสดงเพิ่ม" in pages of 50 are view-only toggles, so local state. Rows open
// YouTube in a new tab. With showViews off the rows carry no view numbers at all
// (the server stripped them) and the column / sort option disappear.

import { useState } from "react";
import Image from "next/image";
import { ExternalLink } from "lucide-react";
import { TYPE_COLORS } from "@/lib/reports/insights";
import { CLIP_PAGE, CLIP_SORTS, formatDuration, sortClips } from "@/lib/reports/playlistView";
import { TYPE_LABEL } from "@/lib/reports/range";

export default function PlaylistClips({ clips, showViews }) {
  const [sort, setSort] = useState("position");
  const [shown, setShown] = useState(CLIP_PAGE);
  const sorts = showViews ? CLIP_SORTS : CLIP_SORTS.filter((s) => s.key !== "views");
  const rows = sortClips(clips, sort).slice(0, shown);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-semibold text-fg">คลิปใน playlist</h3>
        <div role="group" aria-label="เรียงคลิป" className="inline-flex gap-0.5 rounded-[12px] bg-card-inset p-1">
          {sorts.map((s) => (
            <button
              key={s.key}
              type="button"
              aria-pressed={sort === s.key}
              onClick={() => setSort(s.key)}
              className={`min-h-8 rounded-[9px] px-3 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-brand-500 ${
                sort === s.key ? "bg-card text-fg shadow-sm" : "text-fg-muted hover:text-fg"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {clips.length === 0 ? (
        <p className="py-8 text-center text-sm text-fg-muted">ยังไม่มีคลิปใน playlist นี้</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm max-lg:[&_tr>*:first-child]:sticky max-lg:[&_tr>*:first-child]:left-0 max-lg:[&_tr>*:first-child]:z-[1] max-lg:[&_tr>*:first-child]:bg-card relative">
            <thead>
              <tr className="border-b border-line text-left text-xs text-fg-muted">
                <th scope="col" className="w-10 py-2 font-medium">#</th>
                <th scope="col" className="py-2 font-medium">คลิป</th>
                <th scope="col" className="w-24 py-2 font-medium">ประเภท</th>
                <th scope="col" className="w-32 py-2 font-medium">เผยแพร่</th>
                {showViews && <th scope="col" className="w-24 py-2 text-right font-medium">ยอดวิว</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => {
                const color = TYPE_COLORS[c.type] ?? TYPE_COLORS.unknown;
                return (
                  <tr key={c.videoId} className="relative border-b border-line-subtle hover:bg-card-inset">
                    <td className="py-2 text-fg-muted tabular-nums">{c.position}</td>
                    <td className="py-2 pr-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="relative h-[50px] w-[88px] shrink-0 overflow-hidden rounded-[8px] bg-track">
                          {c.thumb && <Image src={c.thumb} alt="" fill unoptimized sizes="88px" className="object-cover" />}
                          {c.durationSec > 0 && (
                            <span className="absolute right-1 bottom-1 rounded-[4px] bg-black/75 px-1 text-[10px] font-semibold text-white tabular-nums">
                              {formatDuration(c.durationSec)}
                            </span>
                          )}
                        </div>
                        <a
                          href={`https://www.youtube.com/watch?v=${c.videoId}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={c.title}
                          className="flex min-w-0 items-center gap-1.5 font-medium text-fg after:absolute after:inset-0 after:content-[''] focus-visible:outline-2 focus-visible:outline-brand-500"
                        >
                          <span className="truncate">{c.title}</span>
                          <ExternalLink className="size-3.5 shrink-0 text-fg-muted" aria-hidden="true" />
                          <span className="sr-only"> (เปิดใน YouTube แท็บใหม่)</span>
                        </a>
                      </div>
                    </td>
                    <td className="py-2">
                      <span className="rounded-[6px] px-1.5 py-0.5 text-[11px] font-semibold" style={{ background: `${color}1f`, color }}>
                        {TYPE_LABEL[c.type] ?? c.type}
                      </span>
                    </td>
                    <td className="py-2 text-fg-muted">{c.published}</td>
                    {showViews && <td className="py-2 text-right font-bold text-fg tabular-nums">{(c.views ?? 0).toLocaleString("en-US")}</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {clips.length > shown && (
        <button
          type="button"
          onClick={() => setShown((n) => n + CLIP_PAGE)}
          className="self-center rounded-full border border-line px-4 py-1.5 text-sm font-semibold text-fg hover:bg-card-inset focus-visible:outline-2 focus-visible:outline-brand-500"
        >
          แสดงเพิ่ม ({(clips.length - shown).toLocaleString("en-US")})
        </button>
      )}
    </div>
  );
}
