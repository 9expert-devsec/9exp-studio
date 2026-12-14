// Review sections — Graphic reviews Content then Design; Clip unchanged.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildCycle, cycleOutcome, reviewAction, reviewSections, validateSubmission } from "./reviews.js";

const sec = (key, verdict, extra = {}) => ({ key, reviewerId: `u-${key}`, verdict, feedback: verdict === "fail" ? "x" : "", ...extra });
const LINK = "https://example.com/review";

test("graphic: Content then Design; clip unchanged", () => {
  assert.deepEqual(
    reviewSections("graphic").map((s) => [s.key, s.label, s.reviewerField, s.roleLabel]),
    [
      ["content", "Content", "contentReviewer", "Content review"],
      ["design", "Design", "designReviewer", "Design review"],
    ]
  );
  assert.deepEqual(reviewSections("clip").map((s) => s.key), ["present", "video"]);
});

test("graphic: a new submission needs both reviewers, each eligible", () => {
  const eligible = { content: new Set(["c1"]), design: new Set(["d1"]) };
  const missing = validateSubmission("graphic", { link: LINK, reviewers: { design: "d1" } }, { eligible });
  assert.equal(missing.errors.reviewer_content, "เลือก Reviewer ส่วน Content");
  assert.equal(missing.errors.reviewer_design, undefined);
  const wrong = validateSubmission("graphic", { link: LINK, reviewers: { content: "d1", design: "d1" } }, { eligible });
  assert.equal(wrong.errors.reviewer_content, "คนนี้ตรวจส่วน Content ไม่ได้");
  const ok = validateSubmission("graphic", { link: LINK, reviewers: { content: "c1", design: "d1" } }, { eligible });
  assert.deepEqual(ok.values.reviewers, { content: "c1", design: "d1" });
});

test("graphic: done only when both pass; either failing → revising", () => {
  const cycle = (c, d) => ({ status: "open", sections: [sec("content", c), sec("design", d)] });
  assert.equal(cycleOutcome(cycle("pass", "pending")).decided, false);
  assert.equal(cycleOutcome(cycle("pending", "pass")).decided, false);
  assert.deepEqual([cycleOutcome(cycle("pass", "pass")).result, cycleOutcome(cycle("pass", "pass")).to], ["passed", "done"]);
  assert.equal(cycleOutcome(cycle("fail", "pass")).to, "revising");
  assert.equal(cycleOutcome(cycle("pass", "fail")).to, "revising");
});

test("an old Design-only cycle still decides on Design alone", () => {
  assert.equal(cycleOutcome({ status: "open", sections: [sec("design", "pass")] }).to, "done");
});

test("resubmit from a Design-only revision: Content new + pending, a passed Design carried over", () => {
  const passedDesign = { cycleNo: 3, status: "revision", link: LINK, sections: [sec("design", "pass")] };
  // Only Content needs (and accepts) a reviewer; Design is locked.
  const v = validateSubmission("graphic", { link: LINK, reviewers: {} }, { latest: passedDesign, eligible: { content: new Set(["c1"]) } });
  assert.ok(v.errors.reviewer_content);
  assert.equal(v.errors.reviewer_design, undefined);
  const c = buildCycle("graphic", { latest: passedDesign, link: LINK, note: "", reviewers: { content: "c1" }, submittedBy: "me" });
  assert.equal(c.cycleNo, 4);
  assert.equal(c.resubmit, true);
  assert.deepEqual(c.sections.map((s) => [s.key, s.verdict, s.carriedOver, String(s.reviewerId)]), [
    ["content", "pending", false, "c1"],
    ["design", "pass", true, "u-design"],
  ]);

  // A failed Design comes back pending next to the new Content.
  const failedDesign = { cycleNo: 3, status: "revision", link: LINK, sections: [sec("design", "fail")] };
  const c2 = buildCycle("graphic", { latest: failedDesign, link: LINK, note: "", reviewers: { content: "c1", design: "d1" }, submittedBy: "me" });
  assert.deepEqual(c2.sections.map((s) => [s.key, s.verdict, s.carriedOver]), [
    ["content", "pending", false],
    ["design", "pending", false],
  ]);
});

test("resubmit hint names the new Content section too", () => {
  const base = { status: "revision", sections: [sec("design", "pass")] };
  const a = reviewAction("graphic", { status: "revising", base, canSubmit: true });
  assert.equal(a.helper, "ส่งตรวจใหม่เฉพาะ: Content · Design ผ่านแล้ว");
  // Clip: unchanged (the failed sections only).
  const clip = reviewAction("clip", { status: "revising", base: { status: "revision", sections: [sec("present", "pass"), sec("video", "fail")] }, canSubmit: true });
  assert.equal(clip.helper, "ส่งตรวจใหม่เฉพาะ: Video · Present ผ่านแล้ว");
});

test("waiting review: the viewer gets the button for their own section", () => {
  const open = { status: "open", sections: [sec("content", "pending"), sec("design", "pending")] };
  const a = reviewAction("graphic", { status: "waiting_review", open, viewerId: "u-design" });
  assert.deepEqual(a.button, { kind: "review", label: "Review Design", section: "design" });
  const b = reviewAction("graphic", { status: "waiting_review", open, viewerId: "someone" });
  assert.equal(b.helper, "รอ Reviewer ตรวจ: Content, Design");
});
