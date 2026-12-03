// Share-link constants safe for the client (round 68): the dialog's expiry options.
// lib/share/rules.js (server, node:crypto) re-exports them.

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
export const MAX_CUSTOM_DAYS = 90;
export const EXPIRY_PRESETS = [
  { key: "24h", label: "24 ชั่วโมง", ms: DAY },
  { key: "7d", label: "7 วัน", ms: 7 * DAY },
  { key: "30d", label: "30 วัน", ms: 30 * DAY },
  { key: "custom", label: "กำหนดเอง", ms: null },
];
export const DEFAULT_EXPIRY = "7d";
