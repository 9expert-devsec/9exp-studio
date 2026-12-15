import { colors, limits, sizes } from '../tokens.js';
import { formatDate } from '../util/date.js';

/** "VIDEO_EDITING" → "VIDEO EDITING" (+ " • V.01" when a version label is given; spec 8.5 separator). */
export function taskTypeLabel(type, versionLabel) {
  const base = String(type ?? '').replace(/_+/g, ' ').trim().toUpperCase();
  return versionLabel ? `${base} • ${versionLabel}` : base;
}

/**
 * Neutral task card: type label, task name, project, and (only when dueDate is set) separator + "Due D MMM YYYY".
 */
export function taskCard({ type, versionLabel, name, projectName, dueDate } = {}) {
  const contents = [
    { type: 'text', text: taskTypeLabel(type, versionLabel), color: colors.secondaryText, size: 'xxs', wrap: true, maxLines: 1 },
    { type: 'text', text: name, color: colors.text, weight: 'bold', size: 'md', wrap: true, maxLines: limits.taskNameLines, margin: 'sm' },
    { type: 'text', text: `Project: ${projectName}`, color: colors.secondaryText, size: 'xs', wrap: true, maxLines: 2, margin: 'sm' },
  ];

  const due = formatDate(dueDate);
  if (due) {
    contents.push(
      { type: 'separator', color: colors.neutralGray, margin: 'md' },
      { type: 'text', text: `Due ${due}`, color: colors.text, size: 'xs', margin: 'md' },
    );
  }

  return {
    type: 'box',
    layout: 'vertical',
    backgroundColor: colors.neutralBg,
    cornerRadius: sizes.cardRadius,
    paddingAll: sizes.paddingCard,
    contents,
  };
}
