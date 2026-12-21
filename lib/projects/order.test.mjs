// Pinned projects order (pins have no number). Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { appendedSortOrder, sortByOrder, validateReorder } from "./order.js";

const ids = (pins) => sortByOrder(pins).map((p) => p.project);

test("pins: createdAt order, then a reorder, then a new pin goes last", () => {
  let pins = ["a", "b", "c"].map((project) => ({ project })); // as queried: createdAt ascending
  assert.deepEqual(ids(pins), ["a", "b", "c"]);

  // Never reordered: a new pin has no sortOrder and stays last by createdAt.
  assert.equal(appendedSortOrder(pins), undefined);

  const check = validateReorder(pins.map((p) => p.project), ["c", "a", "b"]);
  assert.equal(check.ok, true);
  pins = pins.map((p) => ({ ...p, sortOrder: check.ids.indexOf(p.project) + 1 }));
  assert.deepEqual(ids(pins), ["c", "a", "b"]);

  pins = [...pins, { project: "d", sortOrder: appendedSortOrder(pins) }];
  assert.deepEqual(ids(pins), ["c", "a", "b", "d"]);
});
