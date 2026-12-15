import { colors, sizes } from '../tokens.js';

/**
 * Navy header with a white bold title and optional subtitle.
 * iconUrl is accepted for later rounds (needs hosted images); nothing passes it yet.
 */
export function header({ title, subtitle, iconUrl } = {}) {
  const titleText = { type: 'text', text: title, color: colors.white, weight: 'bold', size: 'md', wrap: true, maxLines: 2 };

  const titleBlock = iconUrl
    ? {
        type: 'box',
        layout: 'horizontal',
        spacing: 'sm',
        alignItems: 'center',
        contents: [
          { type: 'image', url: iconUrl, size: '24px', aspectMode: 'fit', aspectRatio: '1:1', flex: 0 },
          { ...titleText, flex: 1 },
        ],
      }
    : titleText;

  const contents = [titleBlock];
  if (subtitle) {
    contents.push({ type: 'text', text: subtitle, color: colors.orangeAccent, size: 'xs', wrap: true, maxLines: 2, margin: 'xs' });
  }

  return {
    type: 'box',
    layout: 'vertical',
    backgroundColor: colors.navy,
    paddingAll: sizes.paddingHeader,
    contents,
  };
}
