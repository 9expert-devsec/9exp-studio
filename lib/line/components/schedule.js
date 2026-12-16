import { colors, limits, schedule } from '../tokens.js';

/** Thin neutral divider. */
export function divider(margin = 'md') {
  return { type: 'separator', color: colors.neutralGray, margin };
}

/** One secondary-text note line (e.g. "No work planned for this day", "+N more …"). */
export function noteLine(text, { margin = 'md', align = 'start' } = {}) {
  return { type: 'text', text, color: colors.secondaryText, size: 'xs', wrap: true, maxLines: 2, margin, align };
}

/** "1.5 h" for a plan with hours only. */
const hoursText = (minutes) => `${+(minutes / 60).toFixed(2)} h`;

/** Compact row: fixed-width "09:00 - 12:00" (or "1.5 h") column + task name. */
export function timeRow({ startTime, endTime, minutes, taskName }) {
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
        contents: [{ type: 'text', text: startTime ? `${startTime} - ${endTime}` : hoursText(minutes), color: colors.secondaryText, size: 'xs' }],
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
