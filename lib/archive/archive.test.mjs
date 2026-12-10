// Round 97 — Archive mode pure helpers (node --test).
import { test } from "node:test";
import assert from "node:assert/strict";
import { ARCHIVE_READ_ONLY, ArchivedError, andLive, archivedMessage, assertNotArchived, isArchived, legacyBadge, liveFilter } from "./scope.js";
import { legacyFields } from "./legacyView.js";
import { canDeleteTaskRule } from "../tasks/deleteRules.js";
import { canDeleteProject } from "../projects/deleteRules.js";

test("live filter is { archive: { $ne: true } } — docs without the field stay live", () => {
  assert.deepEqual(liveFilter(), { archive: { $ne: true } });
  assert.notEqual(liveFilter(), liveFilter()); // a fresh object each call
  assert.deepEqual(andLive({ type: "post" }), { $and: [{ type: "post" }, { archive: { $ne: true } }] });
  assert.deepEqual(andLive({}), { archive: { $ne: true } });
});

test("isArchived / assertNotArchived / archivedMessage", () => {
  assert.equal(isArchived({ archive: true }), true);
  assert.equal(isArchived({}), false);
  assert.equal(isArchived(null), false);
  assert.doesNotThrow(() => assertNotArchived({}, null, { archive: false }));
  assert.throws(() => assertNotArchived({}, { archive: true }), (e) => e instanceof ArchivedError && e.message === "งาน Archive เป็นข้อมูลอ่านอย่างเดียว");
  assert.equal(archivedMessage({ archive: true }), ARCHIVE_READ_ONLY);
  assert.equal(archivedMessage({}), null);
});

test("legacy badge (D8)", () => {
  assert.equal(legacyBadge({ legacy: { source: "appsheet", id: "2401-006Y" } }), "AppSheet 2401-006Y");
  assert.equal(legacyBadge({ legacy: { source: "other", id: "x" } }), null);
  assert.equal(legacyBadge({}), null);
});

test("legacy fields: useful raw fields, empty ones hidden", () => {
  const rows = legacyFields({
    source: "appsheet",
    sheet: " VDO YouTube",
    id: "2401-006Y",
    raw: { StatusLabel: "เสร็จสมบูรณ์", "VDO Type": "Production", "กลุ่มหลักสูตรที่เกี่ยวข้อง": "", "ที่อยู่ไฟล์VDO": "\\\\nas\\a", Thumbnail: "VDO_YouTube_Images/x.png", Video: null, ซิงค์ไฟล์: true },
    unmatchedPeople: ["panupong", "panupong"],
  });
  assert.deepEqual(rows, [
    { label: "ชีตต้นทาง", value: "VDO YouTube" },
    { label: "สถานะเดิม", value: "เสร็จสมบูรณ์" },
    { label: "VDO Type", value: "Production" },
    { label: "ที่อยู่ไฟล์เดิม", value: "\\\\nas\\a" },
    { label: "Thumbnail เดิม", value: "VDO_YouTube_Images/x.png" },
    { label: "ชื่อผู้รับผิดชอบเดิม", value: "panupong" },
  ]);
  const post = legacyFields({ sheet: "PublishingPlan", raw: { สถานะ: "สำเร็จ", ประเภทโพส: "FB Reels A.", Edit: "pavin.k@9expert.co.th", "หมายเหตุ ": "x" } });
  assert.deepEqual(post.map((r) => r.label), ["ชีตต้นทาง", "สถานะเดิม", "ประเภทโพสต์เดิม", "ผู้ตัดต่อ (Edit)", "หมายเหตุเดิม"]);
  assert.deepEqual(legacyFields(null), []);
});

test("delete rules: never an archive task or project, even for superadmin", () => {
  const admin = { id: "u1", isAdmin: true };
  const live = { _id: "p1", owner: "u1", status: "open" };
  assert.equal(canDeleteTaskRule(admin, live, { createdBy: "u1" }), true);
  assert.equal(canDeleteTaskRule(admin, { ...live, archive: true }, { createdBy: "u1" }), false);
  assert.equal(canDeleteTaskRule(admin, live, { createdBy: "u1", archive: true }), false);
  assert.equal(canDeleteProject(admin, live), true);
  assert.equal(canDeleteProject(admin, { ...live, archive: true }), false);
});
