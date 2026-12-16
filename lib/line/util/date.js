const TZ = 'Asia/Bangkok';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const partsFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: TZ,
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  calendar: 'gregory',
});

/** Strict "YYYY-MM-DD" that is a real calendar date → { y, m, d } (m is 1-12), else null. */
export function parseIsoDate(str) {
  if (typeof str !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str.trim());
  if (!match) return null;
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const check = new Date(Date.UTC(y, m - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) return null;
  return { y, m, d };
}

export const isIsoDate = (str) => parseIsoDate(str) !== null;

/**
 * Calendar parts in Asia/Bangkok. A plain "YYYY-MM-DD" string is taken as a Bangkok
 * calendar date as-is (no timezone shift). Returns null for empty/invalid input.
 */
function toParts(input) {
  if (input === null || input === undefined || input === '') return null;
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.trim())) return parseIsoDate(input);

  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return null;
  const p = Object.fromEntries(partsFmt.formatToParts(date).map((x) => [x.type, x.value]));
  return { y: Number(p.year), m: Number(p.month), d: Number(p.day) };
}

/** "D MMM YYYY", e.g. "15 Dec 2026" (English months, Christian year, Asia/Bangkok). */
export function formatDate(input) {
  const p = toParts(input);
  return p ? `${p.d} ${MONTHS[p.m - 1]} ${p.y}` : null;
}

/** "Wednesday, 9 December 2026" (English weekday + month, Christian year, Asia/Bangkok). */
export function formatLongDate(input) {
  const p = toParts(input);
  if (!p) return null;
  const weekday = WEEKDAYS[new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay()];
  return `${weekday}, ${p.d} ${MONTHS_LONG[p.m - 1]} ${p.y}`;
}

/** "Wed 16 Dec" (no year, Asia/Bangkok). */
export function formatShortDay(input) {
  const p = toParts(input);
  if (!p) return null;
  const weekday = WEEKDAYS[new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay()];
  return `${weekday.slice(0, 3)} ${p.d} ${MONTHS[p.m - 1]}`;
}
