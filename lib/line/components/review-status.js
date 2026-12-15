import { colors } from '../tokens.js';

/**
 * Spec §7 "Review Status": compact list, one row per section.
 * rows = [{ label: 'Present', word: 'Approved', color: '#16A34A' }]
 * Section label left (secondaryText); status word right-aligned, bold, coloured.
 */
export function reviewStatus(rows) {
  return {
    type: 'box',
    layout: 'vertical',
    spacing: 'sm',
    contents: rows.map((r) => ({
      type: 'box',
      layout: 'horizontal',
      contents: [
        { type: 'text', text: r.label, color: colors.secondaryText, size: 'sm', flex: 1 },
        { type: 'text', text: r.word, color: r.color, size: 'sm', weight: 'bold', align: 'end', flex: 1 },
      ],
    })),
  };
}
