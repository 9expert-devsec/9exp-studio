import { colors, sizes } from '../tokens.js';
import { initials } from '../util/initials.js';

/**
 * Per-person tones:
 *  - neutral:   gray avatar + gray initials, dark bold name (e.g. "Assigned by")
 *  - muted:     fully gray (e.g. the previous / old owner)
 *  - highlight: orange (the person who must act next)
 */
const TONES = Object.freeze({
  neutral: { avatarBg: colors.neutralGray, avatarFg: colors.secondaryText, name: colors.text },
  muted: { avatarBg: colors.neutralGray, avatarFg: colors.secondaryText, name: colors.secondaryText },
  highlight: { avatarBg: colors.lightOrange, avatarFg: colors.orange, name: colors.orange },
});

export function toneColors(tone) {
  return TONES[tone] ?? TONES.muted;
}

/**
 * Circular avatar: image filling the circle if avatarUrl, else centred initials (regular weight).
 * A photo hides the tone's colours, so a highlighted person's photo gets an orange ring instead
 * (inside the same outer size: the layout never moves). Initials never have a ring.
 * `text` overrides the initials (e.g. "–" for the Unassigned placeholder).
 */
export function avatar({ name, avatarUrl, tone = 'muted', text, size = sizes.avatar } = {}) {
  const { avatarBg, avatarFg } = toneColors(tone);
  const px = `${size}px`;

  const inner = avatarUrl
    ? { type: 'image', url: avatarUrl, size: 'full', aspectMode: 'cover', aspectRatio: '1:1' }
    : { type: 'text', text: text ?? initials(name), color: avatarFg, size: size >= 40 ? 'md' : 'sm', align: 'center', gravity: 'center' };

  return {
    type: 'box',
    layout: 'vertical',
    width: px,
    height: px,
    cornerRadius: `${size / 2}px`,
    backgroundColor: avatarBg,
    ...(avatarUrl && tone === 'highlight' ? { borderWidth: sizes.avatarRing, borderColor: colors.orange } : {}),
    justifyContent: 'center',
    alignItems: 'center',
    contents: [inner],
  };
}
