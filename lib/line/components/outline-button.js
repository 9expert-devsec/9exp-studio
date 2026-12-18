import { colors } from '../tokens.js';

// LINE Flex has no outline button style: a box with an orange border, centred orange text and
// the uri action on the box itself, so the whole area is tappable. Height and width match
// actionButton (height "sm" = 40px, full footer width) so the two line up when stacked.
export const OUTLINE_BUTTON = Object.freeze({ height: '40px', cornerRadius: '8px', borderWidth: '1px' });

/** Orange-outline button opening a URI: white fill, orange border, orange text. */
export function outlineButton({ label, uri } = {}) {
  return {
    type: 'box',
    layout: 'vertical',
    height: OUTLINE_BUTTON.height,
    justifyContent: 'center',
    backgroundColor: colors.white,
    borderColor: colors.orange,
    borderWidth: OUTLINE_BUTTON.borderWidth,
    cornerRadius: OUTLINE_BUTTON.cornerRadius,
    action: { type: 'uri', label, uri },
    contents: [{ type: 'text', text: label, color: colors.orange, size: 'md', weight: 'bold', align: 'center' }],
  };
}
