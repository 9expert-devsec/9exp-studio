// Duration texts: hours-only entries and the report helpers. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { entryLabel } from "./workplan.js";
import { compareDuration, durationParts, signedDuration } from "../reports/common.js";

test("entryLabel: hours-only entries read as hours + minutes", () => {
  for (const [minutes, text] of [[102, "1 ชม. 42 น."], [105, "1 ชม. 45 น."], [120, "2 ชม."], [45, "45 น."]]) {
    assert.equal(entryLabel({ mode: "hours", minutes }), text);
  }
  assert.equal(entryLabel({ mode: "range", start: "10:00", end: "12:00" }), "10:00–12:00");
});

test("report durations: KPI parts, signed difference, comparison", () => {
  assert.deepEqual(durationParts(750), [{ value: "12", unit: "ชม." }, { value: "30", unit: "น." }]);
  assert.deepEqual(durationParts(0), [{ value: "0", unit: "น." }]);
  assert.deepEqual([90, -45, 0].map(signedDuration), ["+1 ชม. 30 น.", "−45 น.", "0 น."]);
  assert.deepEqual(compareDuration(60, 165, "down"), { diff: -105, tone: "good", text: "▼ 1 ชม. 45 น. เทียบช่วงก่อน" });
  assert.equal(compareDuration(null, 60).tone, "flat");
});
