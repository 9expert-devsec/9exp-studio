// A Studio account photo as a URL that LINE can show in a Flex card (pure).
//
// One fixed transformation, so a photo gets exactly ONE extra derived version (the shared
// Cloudinary cloud is near its plan limit, see lib/avatar-url.js):
//   c_fill,g_face,w_192,h_192,f_jpg,q_auto
// f_jpg, never f_auto: Flex images must be JPEG or PNG, and f_auto may answer LINE's image
// fetcher with WebP / AVIF.

const HOST = 'https://res.cloudinary.com/';
const UPLOAD_SEGMENT = '/image/upload/';
const TRANSFORM = 'c_fill,g_face,w_192,h_192,f_jpg,q_auto/';
const MAX_URL_LENGTH = 2000; // LINE's limit for a Flex image URL

/** @returns {string | null} null = no usable photo: the card shows initials */
export function lineAvatarUrl(url) {
  if (typeof url !== 'string' || !url.startsWith(HOST)) return null;
  const at = url.indexOf(UPLOAD_SEGMENT);
  if (at === -1) return null;
  const cut = at + UPLOAD_SEGMENT.length;
  const result = url.slice(0, cut) + TRANSFORM + url.slice(cut);
  return result.length <= MAX_URL_LENGTH ? result : null;
}
