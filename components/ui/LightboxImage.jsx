"use client";

// A clickable inline image preview (round 85): the WHOLE image (object-contain)
// on the neutral inset surface; click → the shared full-screen ImageLightbox, and
// focus returns to this button when it closes. Used by the Content Library detail
// panel and Task Detail (under the title).

import { useRef, useState } from "react";
import ImageLightbox from "@/components/ui/ImageLightbox";
import { previewImageUrl } from "@/lib/images";

/**
 * @param {{ images: { url: string }[], caption: string, className?: string,
 *           imgClassName?: string, children?: React.ReactNode }} props
 *   className — the box (size, radius); children — overlays (e.g. a label).
 */
export default function LightboxImage({ images, caption, className = "", imgClassName = "size-full", children }) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef(null);
  if (!images?.length) return null;
  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`ดูรูปขนาดเต็ม: ${caption}`}
        className={`relative flex cursor-zoom-in items-center justify-center overflow-hidden bg-card-inset focus-visible:outline-2 focus-visible:outline-brand-500 ${className}`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- Cloudinary resizes (previewImageUrl) */}
        <img src={previewImageUrl(images[0].url)} alt="" loading="lazy" className={`object-contain ${imgClassName}`} />
        {children}
      </button>
      {open && (
        <ImageLightbox
          images={images}
          caption={caption}
          onClose={() => {
            setOpen(false);
            btnRef.current?.focus();
          }}
        />
      )}
    </>
  );
}
