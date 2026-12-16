import { compactPersonRow } from '../components/activity.js';
import { flexCard } from '../components/bubble.js';
import { noteLine } from '../components/schedule.js';
import { taskCard } from '../components/task-card.js';
import { colors } from '../tokens.js';
import { resolveTaskActionUrl } from '../util/url.js';
import { TASK_REQUIRED, requireFields, side } from './task-assigned.js';

/** Small grey label with its value under it. */
const detail = (label, value) => ({
  type: 'box',
  layout: 'vertical',
  contents: [
    { type: 'text', text: label, color: colors.secondaryText, size: 'xxs' },
    { type: 'text', text: value, color: colors.text, size: 'sm', wrap: true, maxLines: 4 },
  ],
});

/**
 * One shoot session. Videographers are stacked like the assignees of a Production; only the
 * first (the main one) is highlighted. Presenters are named, without photos.
 * data = { task, dayLabel ('วันนี้' | 'พรุ่งนี้' | ''), dateLabel, timeLabel, locations: string[],
 *          videographers: person[], presenters: person[] }
 */
export function buildShootNotice(data, { appBaseUrl } = {}) {
  requireFields(data, [...TASK_REQUIRED, 'dateLabel', 'timeLabel']);
  const uri = resolveTaskActionUrl({ actionUrl: data.actionUrl, appBaseUrl, taskId: data.task.id });
  const title = `นัดถ่าย${data.dayLabel ?? ''}`;
  const when = `${data.dateLabel} · ${data.timeLabel}`;
  const name = String(data.task.name).trim();
  const people = (data.videographers ?? []).map((p, i) => side(p, { label: 'Videographer', tone: i === 0 ? 'highlight' : 'neutral' }));
  const presenters = (data.presenters ?? []).map((p) => p.name).join(', ');
  const locations = (data.locations ?? []).join(', ');

  return flexCard({
    title,
    subtitle: when,
    body: [
      people.length
        ? { type: 'box', layout: 'vertical', spacing: 'md', contents: people.map(compactPersonRow) }
        : noteLine('No videographer yet', { margin: 'none' }),
      ...(presenters ? [detail('Presenters', presenters)] : []),
      ...(locations ? [detail('Location', locations)] : []),
      taskCard({ type: data.task.type, name, projectName: String(data.task.projectName).trim() }),
    ],
    button: { label: 'View Task', uri },
    altText: `${title} · ${when} · ${name}`,
  });
}
