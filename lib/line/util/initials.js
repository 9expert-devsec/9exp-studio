const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;

/** Split into user-visible characters: grapheme clusters when available (keeps Thai marks/emoji whole), else code points. */
function chars(str) {
  return segmenter ? Array.from(segmenter.segment(str), (s) => s.segment) : Array.from(str);
}

/**
 * Up to 2 words → first character of each ("Manager A" → "MA").
 * Single word → its first 2 characters ("Editor" → "ED"). Latin is upper-cased.
 */
export function initials(name) {
  const words = String(name ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  const picked = words.length === 1 ? chars(words[0]).slice(0, 2) : words.slice(0, 2).map((w) => chars(w)[0]);
  return picked.join('').toUpperCase();
}
