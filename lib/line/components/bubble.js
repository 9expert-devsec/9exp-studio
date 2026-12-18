import { colors, limits, sizes } from '../tokens.js';
import { header } from './header.js';
import { actionButton } from './action-button.js';
import { outlineButton } from './outline-button.js';

/**
 * Truncate to at most max characters (UTF-16 length, the strictest count), ending with "…" if cut.
 * Cuts only at grapheme boundaries, so a Thai consonant never loses its vowel/tone marks.
 */
export function truncate(str, max) {
  const text = String(str);
  if (text.length <= max) return text;
  let out = '';
  for (const { segment } of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)) {
    if (out.length + segment.length + 1 > max) break;
    out += segment;
  }
  return `${out}…`;
}

/**
 * Shared card frame: navy header, white body, button(s) stacked in the footer.
 * Pass `button` for one button or `buttons` (array) for several; `outline: true` on one → outlineButton.
 * Returns the full LINE message { type: "flex", altText, contents }.
 */
export function flexCard({ title, subtitle, body, button, buttons, altText }) {
  const footerButtons = (buttons ?? [button]).map((b) => (b.outline ? outlineButton(b) : actionButton(b)));
  const bubble = {
    type: 'bubble',
    size: sizes.bubble,
    header: header({ title, subtitle }),
    body: {
      type: 'box',
      layout: 'vertical',
      backgroundColor: colors.white,
      paddingAll: sizes.paddingBody,
      spacing: 'lg',
      contents: body,
    },
    footer: {
      type: 'box',
      layout: 'vertical',
      backgroundColor: colors.white,
      paddingAll: sizes.paddingBody,
      paddingTop: '0px',
      ...(footerButtons.length > 1 ? { spacing: 'sm' } : {}),
      contents: footerButtons,
    },
  };
  return { type: 'flex', altText: truncate(altText, limits.altText), contents: bubble };
}
