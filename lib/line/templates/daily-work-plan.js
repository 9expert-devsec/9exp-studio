import { limits } from '../tokens.js';
import { flexCard } from '../components/bubble.js';
import { divider, memberGroup, noteLine } from '../components/schedule.js';
import { NotificationRuleError } from '../errors.js';
import { formatDate, formatLongDate, isIsoDate } from '../util/date.js';
import { resolveWorkPlanActionUrl } from '../util/url.js';

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/; // 24-hour HH:MM
const END_OF_DAY = '24:00'; // an overnight shoot's first half ends here (lib/tasks/workplan.js)
/** A plan has a start and an end, or only its length (`minutes`). */
const hoursOnly = (plan) => plan.startTime === undefined && plan.endTime === undefined && plan.minutes > 0;

const isText = (v) => typeof v === 'string' && v.trim().length > 0;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function validate(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new NotificationRuleError('"data" must be an object');
  if (!isIsoDate(data.date)) {
    throw new NotificationRuleError('invalid date: must be a real YYYY-MM-DD date', { date: data.date ?? null });
  }
  if (!Array.isArray(data.plans)) throw new NotificationRuleError('"plans" must be an array');

  data.plans.forEach((plan, index) => {
    if (!plan || typeof plan !== 'object') throw new NotificationRuleError(`plans[${index}] must be an object`, { index });
    const missing = ['memberName', 'taskName', ...(hoursOnly(plan) ? [] : ['startTime', 'endTime'])].filter((f) => !isText(plan[f]));
    if (missing.length) {
      throw new NotificationRuleError(`plans[${index}] missing required fields: ${missing.join(', ')}`, { index, missing });
    }
    if (hoursOnly(plan)) return;
    for (const f of ['startTime', 'endTime']) {
      if (!TIME_RE.test(plan[f]) && !(f === 'endTime' && plan[f] === END_OF_DAY)) {
        throw new NotificationRuleError(`plans[${index}].${f} must be 24-hour HH:MM`, { index, field: f, value: plan[f] });
      }
    }
    if (plan.endTime <= plan.startTime) {
      throw new NotificationRuleError(`plans[${index}] endTime must be after startTime`, {
        index,
        startTime: plan.startTime,
        endTime: plan.endTime,
      });
    }
  });
}

/**
 * Group by member (memberId if present, else trimmed name), in order of first appearance.
 * Inside a member: startTime ascending, tie → endTime, then plans without a time. One row per plan record.
 */
function groupPlans(plans) {
  const groups = new Map();
  for (const p of plans) {
    const name = p.memberName.trim();
    const key = isText(p.memberId) ? `id:${p.memberId.trim()}` : `name:${name}`;
    if (!groups.has(key)) groups.set(key, { name, rows: [] });
    groups.get(key).rows.push({ startTime: p.startTime, endTime: p.endTime, minutes: p.minutes, taskName: p.taskName.trim() });
  }
  const list = [...groups.values()];
  for (const g of list) {
    const at = (r) => (r.startTime ? `${r.startTime} ${r.endTime}` : '~'); // "~" sorts after any digit
    g.rows.sort((a, b) => (at(a) < at(b) ? -1 : at(a) > at(b) ? 1 : 0));
  }
  return list;
}

/** Spec 8.1 Daily Work Plan, "Compact Schedule". */
export function buildDailyWorkPlan(data, { appBaseUrl } = {}) {
  validate(data);
  const uri = resolveWorkPlanActionUrl({ actionUrl: data.actionUrl, appBaseUrl });

  const groups = groupPlans(data.plans);
  const totalRows = data.plans.length;

  const body = [];
  if (totalRows === 0) {
    body.push(noteLine('No work planned for this day', { margin: 'none' }));
  } else {
    // Cap at limits.workPlanRows rows; whole rows only, a member group may be cut partway.
    let budget = limits.workPlanRows;
    for (const g of groups) {
      if (budget <= 0) break;
      const rows = g.rows.slice(0, budget);
      budget -= rows.length;
      if (body.length) body.push(divider('md'));
      body.push(memberGroup({ name: g.name, rows, margin: body.length ? 'md' : undefined }));
    }
    const hidden = totalRows - (limits.workPlanRows - Math.max(budget, 0));
    if (hidden > 0) body.push(noteLine(`+${hidden} more — open Work Plan to see all`, { margin: 'lg' }));
  }

  const summary = totalRows === 0 ? 'no plans' : `${plural(totalRows, 'plan')}, ${plural(groups.length, 'member')}`;

  return flexCard({
    title: 'Daily Work Plan',
    subtitle: formatLongDate(data.date),
    body: [{ type: 'box', layout: 'vertical', contents: body }],
    button: { label: 'View Work Plan', uri },
    altText: `Daily Work Plan · ${formatDate(data.date)} · ${summary}`,
  });
}
