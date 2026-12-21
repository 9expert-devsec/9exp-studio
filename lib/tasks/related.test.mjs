// A new Clip's Related follows its Production until the user picks one. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { clipRelatedAfterProductionChange as next } from "./related.js";

const A = { kind: "public_course", refId: "1", name: "A" };
const B = { kind: "skill", refId: "2", name: "B" };
const PICKED = { kind: "program", refId: "1", name: "Mine" }; // same refId as A, other kind

test("empty: takes the Production's Related (or stays empty)", () => {
  assert.equal(next(null, null, A), A);
  assert.equal(next(null, A, null), null);
});

test("inherited: follows the new Production", () => {
  assert.equal(next({ ...A }, A, B), B);
  assert.equal(next({ ...A }, A, null), null); // new one has none
});

test("Production removed: an inherited value is cleared", () => {
  assert.equal(next({ ...A }, A, undefined), null);
});

test("picked by the user: kept", () => {
  assert.equal(next(PICKED, A, B), PICKED);
  assert.equal(next(PICKED, A, null), PICKED);
  assert.equal(next(PICKED, null, B), PICKED);
});
