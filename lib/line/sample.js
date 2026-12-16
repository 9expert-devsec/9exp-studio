// Puts real people into a sample card's data, for `npm run line:test -- <EVENT> --mention`.
// Pure. Which people an event mentions is decided in mentions.js; this only fills those seats.

const field = (name) => (data) => (person) => {
  data[name] = person;
};
const assignee = (data) => [field('assignee')(data)];
const reviewers = (wanted) => (data) =>
  data.sections.filter(wanted).map((section) => (person) => {
    section.reviewer = person;
  });

// Per event: the seats in order, and the fewest people that make sense (default 1).
const RULES = {
  TASK_ASSIGNED: { seats: assignee },
  TASK_REASSIGNED: { seats: (d) => [field('previousAssignee')(d), field('newAssignee')(d)], min: 2 },
  REVIEW_REQUESTED: { seats: reviewers(() => true) },
  REVIEW_RESUBMITTED: { seats: reviewers((s) => s.status === 'PENDING') },
  REVIEW_APPROVED: { seats: assignee },
  REVISION_REQUIRED: { seats: assignee },
};

/**
 * @param {string} event
 * @param {object} data the event's sample data (not changed)
 * @param {{ id: string, name: string }[]} people in the order given on the command line
 * @returns {object} a copy of `data` with them as the people the event mentions
 */
export function withMentionedPeople(event, data, people) {
  const rule = RULES[event];
  if (!rule) throw new Error(`${event} mentions nobody; run it without --mention`);
  const copy = structuredClone(data);
  const seats = rule.seats(copy);
  const min = rule.min ?? 1;
  if (people.length < min || people.length > seats.length) {
    throw new Error(`${event} takes ${min === seats.length ? min : `${min}–${seats.length}`} email(s) after --mention, got ${people.length}`);
  }
  people.forEach(({ id, name }, i) => seats[i]({ id, name, avatarUrl: null }));
  return copy;
}
