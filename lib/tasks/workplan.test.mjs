// Work Plan write rights (lib/tasks/workplan.js canWriteFor). Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { canWriteFor } from "./workplan.js";

const EDITOR = "a".repeat(24); // a current Work Plan person
const OTHER = "b".repeat(24); // another current Work Plan person
const FORMER = "c".repeat(24); // former person (handover)
const CREATOR = "d".repeat(24); // task.createdBy
const MANAGER = "e".repeat(24);
const MEMBER = "f".repeat(24); // project member, neither person nor creator

const ctx = (viewerId, more = {}) => ({ viewerId, people: [EDITOR, OTHER], formers: [FORMER], creatorId: CREATOR, ...more });

test("self: plans + logs, not on behalf", () => {
  assert.deepEqual(canWriteFor(EDITOR, ctx(EDITOR)), { ok: true, onBehalf: false, former: false, planOnly: false });
});

test("Manager on behalf of a current person: plans + logs", () => {
  assert.deepEqual(canWriteFor(EDITOR, ctx(MANAGER, { fullAccess: true })), { ok: true, onBehalf: true, former: false, planOnly: false });
});

test("Manager on a former person: edit / delete only, plans + logs", () => {
  assert.deepEqual(canWriteFor(FORMER, ctx(MANAGER, { fullAccess: true })), { ok: true, onBehalf: true, former: true, planOnly: false });
});

test("task creator on behalf of a current person: plans only", () => {
  for (const person of [EDITOR, OTHER]) {
    assert.deepEqual(canWriteFor(person, ctx(CREATOR)), { ok: true, onBehalf: true, former: false, planOnly: true }, person);
  }
});

test("task creator on a former person: nothing", () => {
  assert.deepEqual(canWriteFor(FORMER, ctx(CREATOR)), { ok: false });
});

test("task creator on someone who is not a Work Plan person: nothing", () => {
  assert.deepEqual(canWriteFor(MEMBER, ctx(CREATOR)), { ok: false });
});

test("project member who is neither the person nor the creator: nothing", () => {
  assert.deepEqual(canWriteFor(EDITOR, ctx(MEMBER)), { ok: false });
  assert.deepEqual(canWriteFor(FORMER, ctx(MEMBER)), { ok: false });
});

test("creator who is also the person: full rights on their own entries", () => {
  assert.deepEqual(canWriteFor(EDITOR, ctx(EDITOR, { creatorId: EDITOR })), { ok: true, onBehalf: false, former: false, planOnly: false });
});

test("creator who is also a Manager: full access wins (logs too)", () => {
  assert.deepEqual(canWriteFor(EDITOR, ctx(CREATOR, { fullAccess: true })), { ok: true, onBehalf: true, former: false, planOnly: false });
});

test("no creator known: an empty creatorId never matches", () => {
  assert.deepEqual(canWriteFor(EDITOR, ctx("", { creatorId: "" })), { ok: false });
});
