// Review Queue — per-section `decide`, and where the queue goes after a verdict.
import { test } from "node:test";
import assert from "node:assert/strict";
import { heldItem, nextCycleItemId, nextNote, pendingForMe, selectItemId, staysOnItem } from "./reviewQueue.js";
import { pendingForViewer } from "./reviews.js";
import { sectionViews } from "./reviewSectionView.js";

const A = "a".repeat(24);
const B = "b".repeat(24);
const C = "c".repeat(24);
const sec = (key, reviewerId, verdict = "pending", extra = {}) => ({ key, reviewerId, verdict, feedback: "", ...extra });
const cycle = (_id, sections, status = "open") => ({ _id, status, sections });
const person = (id) => (id ? { name: `name-${id}`, avatarUrl: null } : null);
const views = (c, viewerId, fullAccess) => sectionViews(c, "graphic", { mine: pendingForViewer(c, { viewerId, fullAccess }), viewerId, person });
const decide = (c, viewerId, fullAccess = false) => views(c, viewerId, fullAccess).map((s) => [s.key, s.decide]);

test("decide: own section, on behalf for full access, null otherwise", () => {
  const c = cycle(A, [sec("content", "me"), sec("design", "other")]);
  assert.deepEqual(decide(c, "me"), [["content", "own"], ["design", null]]);
  assert.deepEqual(decide(c, "me", true), [["content", "own"], ["design", "behalf"]]);
  assert.deepEqual(decide(c, "stranger"), [["content", null], ["design", null]]);
});

test("decide: never on a decided section or a closed round", () => {
  assert.deepEqual(decide(cycle(A, [sec("content", "me", "pass"), sec("design", "me")]), "me"), [["design", "own"], ["content", null]]);
  assert.deepEqual(decide(cycle(A, [sec("content", "me"), sec("design", "me")], "withdrawn"), "me", true), [["content", null], ["design", null]]);
});

test("card data: label, reviewer, who decided on behalf; failed first, then the viewer's", () => {
  const c = cycle(A, [sec("content", "me"), sec("design", "other", "fail", { feedback: "x", onBehalf: true, decidedBy: "boss", decidedAt: "2026-12-15T02:00:00Z" })]);
  const [design, content] = views(c, "me", false);
  assert.deepEqual([design.key, design.label, design.reviewer.name, design.decidedByName, design.feedback], ["design", "Design", "name-other", "name-boss", "x"]);
  assert.ok(design.decidedAtLabel);
  assert.equal(content.decide, "own");
});

test("carried-over pass: passed through, with the round it was decided in", () => {
  const at = { decidedAt: "2026-12-10T02:00:00Z" };
  const r1 = { ...cycle(A, [sec("content", "me", "pass", at), sec("design", "other", "fail", at)], "revision"), cycleNo: 1 };
  const r2 = { ...cycle(B, [sec("content", "me", "pass", { ...at, carriedOver: true }), sec("design", "other", "fail", at)], "revision"), cycleNo: 2 };
  const r3 = { ...cycle(C, [sec("content", "me", "pass", { ...at, carriedOver: true }), sec("design", "other")]), cycleNo: 3 };
  const content = (c, cycles) => {
    const s = sectionViews(c, "graphic", { viewerId: "me", person, cycles }).find((x) => x.key === "content");
    return [s.carriedOver, s.decidedRound];
  };
  assert.deepEqual(content(r3, [r3, r2, r1]), [true, 1]); // carried twice: still round 1
  assert.deepEqual(content(r2, [r3, r2, r1]), [true, 1]); // a history cycle
  assert.deepEqual(content(r1, [r3, r2, r1]), [false, null]);
  assert.deepEqual(content(r3), [true, null]); // unknown → the card keeps the plain time
});

test("note: says where the next save leads", () => {
  const two = views(cycle(A, [sec("content", "me"), sec("design", "other")]), "me", true);
  assert.equal(nextNote(two, "T2"), "ตรวจครบทุกส่วนของคุณแล้วจะเลื่อนไปงานถัดไป");
  assert.equal(nextNote(two, null), "ตรวจครบทุกส่วนของคุณแล้วจะเลื่อนไปงานถัดไป");
  const one = views(cycle(A, [sec("content", "me"), sec("design", "other")]), "me", false);
  assert.equal(nextNote(one, "T2"), "บันทึกแล้วเลื่อนไปงานถัดไป (T2)");
  assert.equal(nextNote(one, null), "บันทึกแล้วจะไม่มีงานรอตรวจถัดไป");
  assert.equal(nextNote(views(cycle(A, [sec("content", "me"), sec("design", "other")]), "stranger", false), "T2"), "");
});

test("after a verdict: stay while another section is decidable, else move on", () => {
  const manager = views(cycle(A, [sec("content", "me"), sec("design", "other")]), "me", true);
  assert.equal(staysOnItem(manager, { section: "content", outcome: null }), true);
  assert.equal(staysOnItem(manager, { section: "content", outcome: "passed" }), false); // closed meanwhile
  const reviewer = views(cycle(A, [sec("content", "me"), sec("design", "other")]), "me", false);
  assert.equal(staysOnItem(reviewer, { section: "content", outcome: null }), false);
  const last = views(cycle(A, [sec("content", "me", "pass"), sec("design", "other")]), "me", true);
  assert.equal(staysOnItem(last, { section: "design", outcome: "passed" }), false);
});

test("selection: the row, else the same round's other row, else the first", () => {
  const ids = [`${A}.content`, `${B}.design`];
  assert.equal(selectItemId(ids, `${B}.design`), `${B}.design`);
  assert.equal(selectItemId(ids, `${B}.content`), `${B}.design`);
  assert.equal(selectItemId(ids, `${C}.design`), `${A}.content`);
  assert.equal(selectItemId(ids, ""), `${A}.content`);
  assert.equal(selectItemId([], `${A}.content`), null);
});

test("next item skips the same round's other row", () => {
  const ids = [`${A}.content`, `${A}.design`, `${B}.design`];
  assert.equal(nextCycleItemId(ids, `${A}.content`), `${B}.design`);
  assert.equal(nextCycleItemId(ids, `${B}.design`), `${A}.design`);
  assert.equal(nextCycleItemId([`${A}.content`, `${A}.design`], `${A}.content`), null);
});

test("held round: a Manager's own section is decided, the rest still pending", () => {
  const cycles = [cycle(A, [sec("content", "me", "pass"), sec("design", "other")]), cycle(B, [sec("content", "me"), sec("design", "other")])];
  const rows = pendingForMe(cycles, "me");
  const param = `${A}.content`;
  assert.deepEqual(rows.map((r) => r.itemId), [`${B}.content`]);
  assert.deepEqual(heldItem(param, rows, cycles, { fullAccess: true }), { itemId: param, cycle: cycles[0], section: null });
  assert.equal(heldItem(param, rows, cycles), null); // no full access → the next item
  assert.equal(heldItem(`${B}.design`, rows, cycles, { fullAccess: true }), null); // the round has a row
  assert.equal(heldItem("", rows, cycles, { fullAccess: true }), null);
  const closed = [cycle(A, [sec("content", "me", "pass"), sec("design", "other", "pass")], "passed")];
  assert.equal(heldItem(param, [], closed, { fullAccess: true }), null);
});
