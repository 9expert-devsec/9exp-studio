"use client";

// Full-screen image popup (round 85) — shared by the Content Library detail panel
// and Task Detail (components/ui/LightboxImage.jsx opens it).
// Native <dialog> + showModal(): focus trap, inert page, Esc closes. Portalled to
// <body> (it may open from inside the Task Detail drawer) and only reacts to its
// OWN close event (dialogLifecycle isOwnDialogEvent). Closes on ×, Esc or a click
// on the dark overlay (anything but the image / the controls). Several images →
// ← / → buttons and arrow keys, "1 / N". The opener gets focus back (onClose).

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { isOwnDialogEvent, lockPageScroll, useCloseWhenHidden } from "@/components/ui/dialogLifecycle";
import { lightboxImageUrl } from "@/lib/images";

const NAV_BTN =
  "flex size-11 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-white";

/**
 * Mount it only while open (the caller renders it conditionally).
 * @param {{ images: { url: string }[], start?: number, caption?: string, onClose: () => void }} props
 */
export default function ImageLightbox({ images, start = 0, caption = "", onClose }) {
  const ref = useRef(null);
  const [index, setIndex] = useState(() => Math.min(Math.max(start, 0), images.length - 1));
  const silentRef = useCloseWhenHidden(ref);
  const many = images.length > 1;
  const go = (step) => setIndex((i) => (i + step + images.length) % images.length);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    dialog.querySelector("[data-autofocus]")?.focus();
    return lockPageScroll();
  }, []);

  const current = images[index];
  if (!current) return null;

  return createPortal(
    <dialog
      ref={ref}
      data-live-hold=""
      aria-label={caption ? `รูปภาพ: ${caption}` : "รูปภาพ"}
      onClose={(e) => {
        if (!isOwnDialogEvent(e)) return;
        e.stopPropagation();
        if (silentRef.current) {
          silentRef.current = false;
          return;
        }
        onClose();
      }}
      onKeyDown={(e) => {
        if (!many) return;
        if (e.key === "ArrowRight") {
          e.preventDefault();
          go(1);
        } else if (e.key === "ArrowLeft") {
          e.preventDefault();
          go(-1);
        }
      }}
      // Overlay click: anything that is not the image or a control.
      onClick={(e) => {
        e.stopPropagation();
        if (!e.target.closest("img, button")) ref.current?.close();
      }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none bg-transparent p-0 text-white backdrop:bg-black/85"
    >
      <div className="flex size-full flex-col items-center justify-center gap-3 px-4 py-14 sm:px-16">
        {/* eslint-disable-next-line @next/next/no-img-element -- Cloudinary resizes (lightboxImageUrl) */}
        <img
          key={current.url}
          src={lightboxImageUrl(current.url)}
          alt={caption ? (many ? `${caption} (${index + 1}/${images.length})` : caption) : ""}
          className="min-h-0 max-w-full flex-1 object-contain"
        />
        {(caption || many) && (
          <p className="flex max-w-full items-center gap-3 text-sm text-white/90">
            {caption && <span className="min-w-0 truncate font-semibold">{caption}</span>}
            {many && (
              <span aria-live="polite" className="shrink-0 tabular-nums text-white/70">
                {index + 1} / {images.length}
              </span>
            )}
          </p>
        )}
      </div>
      <button type="button" onClick={() => ref.current?.close()} aria-label="ปิด" data-autofocus className={`absolute right-3 top-3 ${NAV_BTN}`}>
        <X className="size-5" aria-hidden="true" />
      </button>
      {many && (
        <>
          <button type="button" onClick={() => go(-1)} aria-label="รูปก่อนหน้า" className={`absolute left-2 top-1/2 -translate-y-1/2 sm:left-4 ${NAV_BTN}`}>
            <ChevronLeft className="size-6" aria-hidden="true" />
          </button>
          <button type="button" onClick={() => go(1)} aria-label="รูปถัดไป" className={`absolute right-2 top-1/2 -translate-y-1/2 sm:right-4 ${NAV_BTN}`}>
            <ChevronRight className="size-6" aria-hidden="true" />
          </button>
        </>
      )}
    </dialog>,
    document.body
  );
}
