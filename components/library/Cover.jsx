// Content Library cover (round 69). Server-renderable (no hooks).
//   real image      a Graphic's own photo, or a Clip's borrowed Graphic photo
//                   (with a small dark "ภาพจาก Graphic {folderId}" label)
//   fallback cover  Clip without a linked Graphic: the type colour + Folder ID +
//                   the clip name in white, bold
//   tinted tile     Graphic / Photo / Article without an image: a pale tile in the
//                   type colour with the type glyph
// Plain <img> with a Cloudinary fill transform (same as the Graphic form's thumbs).

import { coverUrl, TYPE_COLOR } from "@/lib/library/rules";
import { getTaskType } from "@/lib/tasks/types";

const SIZES = { thumb: [128, 80], card: [640, 360], preview: [680, 383] };

export default function Cover({ item, variant = "card", className = "" }) {
  const color = TYPE_COLOR[item.type] ?? "#64748b";
  const Icon = getTaskType(item.type)?.icon;
  const [w, h] = SIZES[variant] ?? SIZES.card;
  const small = variant === "thumb";

  if (item.cover?.url) {
    return (
      <div className={`relative overflow-hidden bg-track ${className}`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- Cloudinary already resizes (coverUrl) */}
        <img src={coverUrl(item.cover.url, w, h)} alt="" loading="lazy" className="size-full object-cover" />
        {!small && item.cover.fromGraphic && (
          <span className="absolute bottom-2 left-2 rounded-[6px] bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold text-white">
            ภาพจาก Graphic {item.cover.fromGraphic}
          </span>
        )}
      </div>
    );
  }

  if (item.type === "clip") {
    return (
      <div className={`relative flex overflow-hidden ${small ? "items-center justify-center" : "flex-col justify-end gap-1 p-3"} ${className}`} style={{ background: color }}>
        {small ? (
          Icon && <Icon className="size-4 text-white/90" aria-hidden="true" />
        ) : (
          <>
            <span className="text-[11px] font-bold tracking-wide text-white/80">{item.folderId}</span>
            <span className={`font-bold leading-snug text-white ${variant === "preview" ? "line-clamp-3 text-lg" : "line-clamp-2 text-sm"}`}>{item.title}</span>
          </>
        )}
      </div>
    );
  }

  return (
    <div className={`flex items-center justify-center ${className}`} style={{ background: `${color}1f` }}>
      {Icon && <Icon className={small ? "size-4" : "size-9"} style={{ color }} aria-hidden="true" />}
    </div>
  );
}
