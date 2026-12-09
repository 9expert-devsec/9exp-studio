// Round 85 — OT split rules (lib/tasks/overtime.js). Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { splitEntry, splitRange } from "./overtime.js";

// 2026-12-08 = Tuesday · 2026-12-09 = Wednesday · 2026-12-12 = Saturday · 2026-12-13 = Sunday · 2026-12-14 = Monday
const pick = (r) => ({ normal: r.normalMinutes, ot: r.otMinutes });

test("weekday 09:00–17:00 → no OT", () => {
  assert.deepEqual(pick(splitRange("2026-12-09", "09:00", "17:00")), { normal: 480, ot: 0 });
});

test("weekday 17:00–19:00 → 60 OT", () => {
  assert.deepEqual(pick(splitRange("2026-12-09", "17:00", "19:00")), { normal: 60, ot: 60 });
});

test("weekday 18:00–21:00 → 180 OT", () => {
  assert.deepEqual(pick(splitRange("2026-12-09", "18:00", "21:00")), { normal: 0, ot: 180 });
});

test("weekday 16:00–20:30 → 2 h normal + 2 h 30 OT", () => {
  assert.deepEqual(pick(splitRange("2026-12-09", "16:00", "20:30")), { normal: 120, ot: 150 });
});

test("Saturday 10:00–12:00 → 120 OT", () => {
  assert.deepEqual(pick(splitRange("2026-12-12", "10:00", "12:00")), { normal: 0, ot: 120 });
});

test("Sunday 23:00 – Monday 01:00 → 60 OT Sunday + 0 OT Monday", () => {
  const r = splitRange("2026-12-13", "23:00", "01:00");
  assert.deepEqual(r.days, [
    { date: "2026-12-13", normalMinutes: 0, otMinutes: 60 },
    { date: "2026-12-14", normalMinutes: 60, otMinutes: 0 },
  ]);
  assert.deepEqual(pick(r), { normal: 60, ot: 60 });
});

test("Tuesday 23:00 – Wednesday 01:00 → Tue 60 OT; Wed 60 normal", () => {
  const r = splitRange("2026-12-08", "23:00", "01:00");
  assert.deepEqual(r.days, [
    { date: "2026-12-08", normalMinutes: 0, otMinutes: 60 },
    { date: "2026-12-09", normalMinutes: 60, otMinutes: 0 },
  ]);
});

test("24:00 end = end of the same day", () => {
  assert.deepEqual(pick(splitRange("2026-12-09", "17:00", "24:00")), { normal: 60, ot: 360 });
});

test("hours-only entries: weekend all OT, weekday normal + untimed", () => {
  assert.deepEqual(splitEntry({ date: "2026-12-12", mode: "hours", minutes: 90 }), { normalMinutes: 0, otMinutes: 90, untimed: false });
  assert.deepEqual(splitEntry({ date: "2026-12-09", mode: "hours", minutes: 90 }), { normalMinutes: 90, otMinutes: 0, untimed: true });
});
