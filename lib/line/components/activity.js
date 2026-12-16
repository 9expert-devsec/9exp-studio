import { colors, limits } from '../tokens.js';
import { avatar, toneColors } from './avatar.js';

// Whitespace-only placeholder (non-breaking space). LINE validate accepts it; an empty string is rejected.
const LABEL_PLACEHOLDER = '\u00A0';
const COMPACT_AVATAR = 32; // px, for stacked people

/**
 * One side of the activity row: avatar + name + optional role label, centred.
 * side = { name, avatarUrl?, label?, tone: 'neutral'|'muted'|'highlight', avatarText?, nameColor? }
 */
function personColumn(side, { reserveLabel = false } = {}) {
  const tone = side.tone ?? 'muted';
  const contents = [
    avatar({ name: side.name, avatarUrl: side.avatarUrl, tone, text: side.avatarText }),
    {
      type: 'text',
      text: side.name,
      color: side.nameColor ?? toneColors(tone).name,
      weight: 'bold',
      size: 'sm',
      align: 'center',
      wrap: true,
      maxLines: limits.personNameLines,
      margin: 'sm',
    },
  ];
  if (side.label || reserveLabel) {
    // With reserveLabel, a side without a label still gets an (invisible) label line so both names sit level.
    contents.push({ type: 'text', text: side.label || LABEL_PLACEHOLDER, color: colors.secondaryText, size: 'xxs', align: 'center', wrap: true, maxLines: 1 });
  }
  return { type: 'box', layout: 'vertical', flex: 1, alignItems: 'center', spacing: 'xs', contents };
}

/** Compact person row for stacks: small avatar on the left, name (bold) + label under it. */
export function compactPersonRow(side) {
  const tone = side.tone ?? 'muted';
  const text = [
    { type: 'text', text: side.name, color: side.nameColor ?? toneColors(tone).name, weight: 'bold', size: 'sm', wrap: true, maxLines: limits.personNameLines },
  ];
  if (side.label) text.push({ type: 'text', text: side.label, color: colors.secondaryText, size: 'xxs', wrap: true, maxLines: 1 });
  return {
    type: 'box',
    layout: 'horizontal',
    alignItems: 'center',
    spacing: 'sm',
    contents: [
      { ...avatar({ name: side.name, avatarUrl: side.avatarUrl, tone, text: side.avatarText, size: COMPACT_AVATAR }), flex: 0 },
      { type: 'box', layout: 'vertical', flex: 1, contents: text },
    ],
  };
}

/** A side may be one person (normal column) or several (vertical stack of compact rows). */
function sideBlock(side, opts) {
  if (!Array.isArray(side)) return personColumn(side, opts);
  if (side.length === 1) return personColumn(side[0], opts);
  return { type: 'box', layout: 'vertical', flex: 1, spacing: 'md', justifyContent: 'center', contents: side.map(compactPersonRow) };
}

/**
 * Horizontal row: [from]  →  [to], with an optional centred footnote below.
 * `to` (or `from`) may be an array of sides: 2+ people render as a stack of compact rows; the arrow stays centred.
 * reserveLabel: give a side without a role label an empty label line, so the two columns have equal height.
 */
export function activity({ from, to, footnote, reserveLabel = false } = {}) {
  const row = {
    type: 'box',
    layout: 'horizontal',
    alignItems: 'center',
    spacing: 'sm',
    contents: [
      sideBlock(from, { reserveLabel }),
      { type: 'text', text: '→', color: colors.secondaryText, size: 'xl', flex: 0, align: 'center', gravity: 'center' },
      sideBlock(to, { reserveLabel }),
    ],
  };

  if (!footnote) return row;

  return {
    type: 'box',
    layout: 'vertical',
    contents: [
      row,
      { type: 'text', text: footnote, color: colors.secondaryText, size: 'xs', align: 'center', wrap: true, maxLines: 2, margin: 'md' },
    ],
  };
}
