// Puts real people into a sample card's data, for `npm run line:test` (--mention, --from).
// Pure. Which people an event mentions is decided in mentions.js; this only fills seats.
// A person is what personFromUser (people.js) returns: { id, name, avatarUrl }.

const field = (name) => (data) => (person) => {
  data[name] = person;
};
const assignee = (data) => [field('assignee')(data)];
const reviewers = (wanted) => (data) =>
  data.sections.filter(wanted).map((section) => (person) => {
    section.reviewer = person;
  });

// --mention, per event: the seats in order, and the fewest people that make sense (default 1).
const MENTIONED = {
  TASK_ASSIGNED: { seats: assignee },
  TASK_REASSIGNED: { seats: (d) => [field('previousAssignee')(d), field('newAssignee')(d)], min: 2 },
  REVIEW_REQUESTED: { seats: reviewers(() => true) },
  REVIEW_RESUBMITTED: { seats: reviewers((s) => s.status === 'PENDING') },
  REVIEW_APPROVED: { seats: assignee },
  REVISION_REQUIRED: { seats: assignee },
  SHOOT_NOTICE: { seats: (d) => d.videographers.map((_, i) => (person) => { d.videographers[i] = person; }) },
};

// --from, per event: who did it. Never mentioned. The other events have no such person:
// Daily Work Plan lists plans only, and the two result cards don't show the reviewers.
const FROM = {
  TASK_ASSIGNED: 'assignedBy',
  TASK_REASSIGNED: 'reassignedBy', // shown as a name in the footnote, without a picture
  TASK_UNASSIGNED: 'unassignedBy', // same
  REVIEW_REQUESTED: 'submittedBy',
  REVIEW_RESUBMITTED: 'submittedBy',
};

/**
 * @param {string} event
 * @param {object} data the event's sample data (not changed)
 * @param {{ id: string, name: string, avatarUrl: string | null }[]} people in the order given on the command line
 * @returns {object} a copy of `data` with them as the people the event mentions
 */
export function withMentionedPeople(event, data, people) {
  const rule = MENTIONED[event];
  if (!rule) throw new Error(`${event} mentions nobody; run it without --mention`);
  const copy = structuredClone(data);
  const seats = rule.seats(copy);
  const min = rule.min ?? 1;
  if (people.length < min || people.length > seats.length) {
    throw new Error(`${event} takes ${min === seats.length ? min : `${min}–${seats.length}`} email(s) after --mention, got ${people.length}`);
  }
  people.forEach((person, i) => seats[i](person));
  return copy;
}

/** A copy of `data` with `person` as the one who assigned / reassigned / unassigned / submitted. */
export function withFromPerson(event, data, person) {
  const seat = FROM[event];
  if (!seat) throw new Error(`the ${event} card shows nobody as the sender; run it without --from`);
  return { ...structuredClone(data), [seat]: person };
}
