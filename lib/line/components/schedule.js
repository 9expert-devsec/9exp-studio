import { colors, limits, schedule } from '../tokens.js';

/** Thin neutral divider. */
export function divider(margin = 'md') {
  return { type: 'separator', color: colors.neutralGray, margin };
}

/** One secondary-text note line (e.g. "No work planned for this day", "+N more …"). */
export function noteLine(text, { margin = 'md', align = 'start' } = {}) {
  return { type: 'text', text, color: colors.secondaryText, size: 'xs', wrap: true, maxLines: 2, margin, align };
}

/** Compact row: fixed-width "09:00 - 12:00" column + task name. */
export function timeRow({ startTime, endTime, taskName }) {
  return {
    type: 'box',
    layout: 'horizontal',
    spacing: 'md',
    margin: 'sm',
    contents: [
      {
        type: 'box',
        layout: 'vertical',
        width: schedule.timeColumnWidth,
        flex: 0,
        contents: [{ type: 'text', text: `${startTime} - ${endTime}`, color: colors.secondaryText, size: 'xs' }],
      },
      { type: 'text', text: taskName, color: colors.text, size: 'xs', flex: 1, wrap: true, maxLines: limits.workPlanTaskLines },
    ],
  };
}

/** Member name (bold) followed by its time rows. */
export function memberGroup({ name, rows, margin }) {
  return {
    type: 'box',
    layout: 'vertical',
    ...(margin ? { margin } : {}),
    contents: [
      { type: 'text', text: name, color: colors.text, weight: 'bold', size: 'sm', wrap: true, maxLines: 2 },
      ...rows.map(timeRow),
    ],
  };
}
