// Cloudinary delivery transforms for task images (round 85). Pure — safe on the
// client and the server. Non-Cloudinary URLs come back unchanged.
//   fitImageUrl   the WHOLE image scaled down to fit w × h (c_limit: never
//                 upscaled, never cropped) — inline previews and the lightbox.
// (Cropped fills for small thumbnails stay in lib/library/rules.js coverUrl.)

const UPLOAD = "/image/upload/";

/** @param {string} url @param {number} w @param {number} [h] */
export function fitImageUrl(url, w, h = w) {
  if (typeof url !== "string" || !url.includes(UPLOAD)) return url;
  return url.replace(UPLOAD, `${UPLOAD}c_limit,w_${Math.round(w)},h_${Math.round(h)},f_auto,q_auto/`);
}

/** Inline preview (Library card / panel, Task Detail): ~2× a 340–640px box. */
export const previewImageUrl = (url) => fitImageUrl(url, 1280, 960);
/** Lightbox: large enough for a full-HD screen, still not the original. */
export const lightboxImageUrl = (url) => fitImageUrl(url, 2400, 2400);
