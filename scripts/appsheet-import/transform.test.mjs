// Round 96 — unit tests for the AppSheet → Studio transforms (node --test).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  STOCK_SHEETS,
  bkk,
  extractAssetIds,
  mapStatus,
  matchRelated,
  normEmail,
  normalizeStockId,
  postKind,
  transformPostRow,
  transformStockRow,
  workLevel,
} from "./transform.mjs";
import { peopleResolver, titleLegacyId } from "./plan.mjs";
import { main } from "./index.mjs";
import { assertWritableTarget, roleForAppsheet, rollupStatus, textToHtml, uriHostOf } from "./apply.mjs";

const D = (s) => new Date(`${s}T00:00:00.000Z`); // how the xlsx reader returns a date cell
const T = (hhmm) => new Date(`1899-12-30T${hhmm}:00.000Z`); // a time-of-day cell
const def = (key) => STOCK_SHEETS.find((d) => d.key === key);
const refs = [
  { kind: "program", msdbId: "p-excel", code: "EX", name: "Microsoft Excel", iconUrl: null },
  { kind: "program", msdbId: "p-pbi", code: "PBI", name: "Power BI", iconUrl: null },
  { kind: "skill", msdbId: "s-ai", code: "", name: "AI", iconUrl: null },
];
const studioUsers = [{ _id: "u1", email: "pavin.k@9expert.co.th", name: "Pavin", isActive: true }];
const usersSheet = [
  { Email: "pavin.k@9expert.co.th", FullName: "ปวิน", Nickname: "วิน", Active: true },
  { Email: "nampumaya@9expert.co.th ", FullName: "น้ำ", Nickname: "", Active: false },
];
const ctx = () => ({ refs, people: peopleResolver(usersSheet, studioUsers).resolve });

test("work level: 0/blank → none, 1–2 easy, 3 normal, 4–5 hard, '5.0' ok", () => {
  assert.equal(workLevel(null), null);
  assert.equal(workLevel(0), null);
  assert.equal(workLevel("2"), "easy");
  assert.equal(workLevel(3), "normal");
  assert.equal(workLevel("5.0"), "hard");
});

test("emails are trimmed, lower-cased, and the 9exert typo fixed; names are not emails", () => {
  assert.equal(normEmail(" Supatus.p@9expert.co.th "), "supatus.p@9expert.co.th");
  assert.equal(normEmail("saksit.j@9exert.co.th"), "saksit.j@9expert.co.th");
  assert.equal(normEmail("nampumaya"), "");
});

test("stock IDs: repairs and skips", () => {
  assert.deepEqual(normalizeStockId("2401-013Y ", "Y"), { id: "2401-013Y", fix: "trimmed / upper-cased" });
  assert.equal(normalizeStockId("2408-01P", "P").id, "2408-001P");
  assert.equal(normalizeStockId("2502-001", "P").id, "2502-001P");
  assert.equal(normalizeStockId("2506-0015G", "G").id, "2506-015G");
  assert.equal(normalizeStockId("2602-016G 2510-002Y", "G").id, "2602-016G");
  assert.equal(normalizeStockId("2604-010G_V-1", "G").id, "2604-010G");
  assert.match(normalizeStockId("2603-001Y_test", "Y").skip, /test/);
  assert.match(normalizeStockId("2602-002CO", "G").skip, /type letter CO/);
  assert.match(normalizeStockId("9999-9999G", "G").skip, /invalid month/);
  assert.match(normalizeStockId(null, "G").skip, /blank/);
});

test("post asset cells: every ID token, lenient", () => {
  assert.deepEqual(extractAssetIds("2507-037G 2506-005Y"), ["2507-037G", "2506-005Y"]);
  assert.deepEqual(extractAssetIds("2507-018s"), ["2507-018S"]);
  assert.deepEqual(extractAssetIds("2512049G"), ["2512-049G"]);
  assert.deepEqual(extractAssetIds("2505-032G-[2505-003Y]"), ["2505-032G", "2505-003Y"]);
  assert.deepEqual(extractAssetIds("2507"), []);
});

test("status maps incl. inferred blanks", () => {
  assert.deepEqual(mapStatus("clip", "พักไว้ก่อน"), { status: "paused", inferred: false });
  assert.equal(mapStatus("graphic", "ดำเนินการแก้ไข").status, "revising");
  assert.deepEqual(mapStatus("graphic", null, { year: 2023 }), { status: "done", inferred: true });
  assert.equal(mapStatus("graphic", null, { year: 2025 }).status, null);
  assert.deepEqual(mapStatus("photo", "", { year: 2025 }), { status: "ready", inferred: true });
  assert.equal(mapStatus("article", "Publish").status, "published");
  assert.equal(mapStatus("post", "ตั้งเวลา").status, "scheduled");
  assert.equal(mapStatus("post", "Edit").status, "drafting");
  assert.equal(mapStatus("clip", null).status, null);
});

test("Related: exact, alias, category, unmatched, first match of a list", () => {
  assert.equal(matchRelated("Power BI", refs).related.refId, "p-pbi");
  assert.equal(matchRelated("Excel", refs).related.refId, "p-excel");
  assert.equal(matchRelated("โปรโมทคอร์ส, AI", refs).related.refId, "s-ai");
  assert.equal(matchRelated("Community", refs).status, "not_course");
  assert.equal(matchRelated("Drupal", refs).status, "unmatched");
  assert.equal(matchRelated(null, refs).status, "empty");
});

test("post types → platform + Studio post type", () => {
  assert.deepEqual(postKind("FB VDO"), { platform: "Facebook", postType: "FB Video" });
  assert.deepEqual(postKind("FB Reels A."), { platform: "Facebook", postType: "FB Reels" });
  assert.deepEqual(postKind("YT Shorts"), { platform: "YouTube", postType: "YT Shorts" });
  assert.deepEqual(postKind("Article"), { platform: "9Expert Training", postType: "Article" });
});

test("VDO YouTube row → clip in Archive · VDO YouTube 2024", () => {
  const row = {
    __row: 7, "Clip ID": "2401-013Y ", "ชื่อคลิป YouTube": "Power BI DirectQuery", "กลุ่มหลักสูตรที่เกี่ยวข้อง": "Power BI",
    "VDO Type": "Production", "Work Level": "4", Edit1: "Pavin.K@9expert.co.th", "%": 1, StatusLabel: "เสร็จสมบูรณ์",
    "วันที่ถ่าย": D("2024-01-18"), "วันที่ Output": D("2024-02-28"), Thumbnail: "VDO_YouTube_Images/2401-013Y.Thumbnail.063528.png",
  };
  const { key, record, issues } = transformStockRow(def("youtube"), row, ctx());
  assert.equal(key, "youtube:2401-013Y");
  assert.equal(record.archiveProject, "Archive · VDO YouTube 2024");
  assert.equal(record.type, "clip");
  assert.equal(record.status, "done");
  assert.equal(record.details.workLevel, "hard");
  assert.equal(record.details.related.refId, "p-pbi");
  assert.equal(record.assignee.user.id, "u1");
  assert.deepEqual(record.options, { video_type: "Long Video", platforms: ["YouTube"] }); // D4: VDO Type → legacy only
  assert.equal(record.archive, true);
  assert.equal(record.contentKey, "youtube:2401-013Y");
  assert.equal(record.startAt.toISOString(), bkk("2024-01-18", "09:00").toISOString());
  assert.equal(record.flow.doneAt.toISOString(), "2024-02-28T11:00:00.000Z"); // 18:00 Bangkok
  assert.equal(record.legacy.source, "appsheet");
  assert.equal(record.legacy.sheet, " VDO YouTube");
  assert.equal(record.legacy.id, "2401-013Y");
  assert.equal(record.legacy.raw["Clip ID"], "2401-013Y ");
  assert.equal(record.legacy.raw["วันที่ถ่าย"], "2024-01-18T00:00:00.000Z");
  assert.equal("__row" in record.legacy.raw, false);
  assert.ok(issues.some((i) => i.kind === "id_fixed"));
});

test("VDO Short row: platforms from the tick-boxes", () => {
  const row = { __row: 9, "Clip ID": "2401-011S", "คลิปสั้น": "สูตร Excel", StatusLabel: "เสร็จสมบูรณ์", TikTok: false, Reels: false, "Reels A.": true, YouTube: true, Shopee: false };
  const { record } = transformStockRow(def("short"), row, ctx());
  assert.deepEqual(record.options.platforms, ["Facebook", "YouTube"]);
  assert.equal(record.options.video_type, "Short Video");
});

test("Graphic rows: platform + work type derivation; blank 2023 status inferred done", () => {
  const a = transformStockRow(def("graphic"), { __row: 3, "Clip ID": "2402-009G", "ชื่อกราฟฟิก": "ปก", "Graphic Type": "ปกคลิป YouTube", StatusLabel: "เสร็จสมบูรณ์" }, ctx());
  assert.deepEqual(a.record.options, { work_type: "Thumbnail", platform: "YouTube" });
  const b = transformStockRow(def("graphic"), { __row: 4, "Clip ID": "2301-006G", "ชื่อกราฟฟิก": "MVP", "Graphic Type": "Line", "Assigned Date": D("2023-01-01"), "Completed Date": "" }, ctx());
  assert.equal(b.record.status, "done");
  assert.equal(b.record.statusInferred, true);
  assert.equal(b.record.options.platform, "LINE");
  assert.equal(b.record.archiveProject, "Archive · Graphic 2023");
});

test("Photo row: Camera man = assignee, Edit1 = editor, type alias", () => {
  const { record } = transformStockRow(def("photo"), { __row: 5, "Clip ID": "2508-002P", "ชื่อรูปถ่าย": "อบรม", "Photo Type": "บรรยากาศอบรม", "Camera man": "pavin.k@9expert.co.th", Edit1: "x@9expert.co.th", StatusLabel: "แต่งรูปเสร็จแล้ว", "Completed Date": D("2025-08-21") }, ctx());
  assert.equal(record.options.photo_type, "บรรยากาศ");
  assert.equal(record.assignee.user.id, "u1");
  assert.equal(record.editor.user, null);
  assert.equal(record.status, "ready");
  assert.ok(record.flow.readyAt);
});

test("Article row: short name resolved through the Users sheet; type บทความ; year from 15xx", () => {
  const { record } = transformStockRow(def("article"), { __row: 7, "Clip ID": "1511-006A", "ชื่อบทความ": "ภาษา SQL คืออะไร", "กลุ่มหลักสูตรที่เกี่ยวข้อง": "SQL Server", Edit1: "nampumaya", StatusLabel: "Publish", "Completed Date": D("2015-11-16"), Path: "https://www.9experttraining.com/articles/x" }, ctx());
  assert.equal(record.archiveProject, "Archive · Article 2015");
  assert.equal(record.options.article_type, "บทความ");
  assert.equal(record.assignee.email, "nampumaya@9expert.co.th");
  assert.equal(record.assignee.source, "users_sheet_shortname");
  assert.equal(record.assignee.user, null);
  assert.equal(record.status, "published");
  assert.equal(record.articleUrl, "https://www.9experttraining.com/articles/x");
});

test("PublishingPlan row → post with schedule, link, YouTube id, asset IDs", () => {
  const row = {
    __row: 7, ID: "206909d7", "สถานะ": "สำเร็จ", "ประเภทโพส": "YT Shorts", "เกี่ยวกับ": "Excel", "Start Date": D("2025-09-05"),
    "รหัสคลิป[ID]": "2507-002S", "เนื้อหา 📑🖼️": "สูตรลับ Excel\n#9Expert", "เวลาโพส 🕗": T("18:30"), "ผู้โพสโดย": "pavin.k@9expert.co.th",
    "ลิงก์ยืนยันโพสสำเร็จ✅": "https://youtube.com/shorts/abcdefghijk?si=x", "หมายเหตุ ": "note",
  };
  const { key, record } = transformPostRow(row, { ...ctx(), todayKey: "2026-12-10" });
  assert.equal(key, "post:206909d7");
  assert.equal(record.archiveProject, "Archive · Posts 2025");
  assert.equal(record.status, "published");
  assert.equal(record.dueAt.toISOString(), "2025-09-05T11:30:00.000Z");
  assert.deepEqual(record.options, { platform: "YouTube", post_type: "YT Shorts" });
  assert.equal(record.youtube.id, "abcdefghijk");
  assert.deepEqual(record.assetIds, ["2507-002S"]);
  assert.equal(record.title, "สูตรลับ Excel");
  assert.equal(record.description, "note");
  // D3: archive posts → one Content per month.
  assert.equal(record.archive, true);
  assert.equal(record.contentName, "Posts 2025-09");
  assert.equal(record.contentKey, "post-month:2025-09");
});

test("D12: not published + scheduled today or later → LIVE standalone post", () => {
  const base = { __row: 9, ID: "abc", "ประเภทโพส": "FB Image", "เนื้อหา 📑🖼️": "x", "เวลาโพส 🕗": T("10:00") };
  const live = transformPostRow({ ...base, "สถานะ": "รอโพสต์", "Start Date": D("2026-12-10") }, { ...ctx(), todayKey: "2026-12-10" }).record;
  assert.equal(live.archive, false);
  assert.equal(live.archiveProject, null);
  assert.equal(live.contentName, null);
  const past = transformPostRow({ ...base, "สถานะ": "รอโพสต์", "Start Date": D("2026-12-09") }, { ...ctx(), todayKey: "2026-12-10" }).record;
  assert.equal(past.archive, true);
  const published = transformPostRow({ ...base, "สถานะ": "สำเร็จ", "Start Date": D("2026-12-20") }, { ...ctx(), todayKey: "2026-12-10" }).record;
  assert.equal(published.archive, true);
  assert.equal(published.archiveProject, "Archive · Posts 2026");
});

test("D10: Graphic 2606-011G with a blank status → done (inferred)", () => {
  const { record } = transformStockRow(def("graphic"), { __row: 738, "Clip ID": "2606-011G", "ชื่อกราฟฟิก": "x" }, ctx());
  assert.equal(record.status, "done");
  assert.equal(record.statusInferred, true);
});

test("D1: an email without a Studio account is planned as an account; a bare name stays in legacy", () => {
  const a = transformStockRow(def("article"), { __row: 3, "Clip ID": "1511-007A", "ชื่อบทความ": "x", Edit1: "panupong", StatusLabel: "Publish" }, ctx());
  assert.deepEqual(a.record.legacy.unmatchedPeople, ["panupong"]);
  const b = transformStockRow(def("article"), { __row: 4, "Clip ID": "1511-008A", "ชื่อบทความ": "y", Edit1: "nampumaya", StatusLabel: "Publish" }, ctx());
  assert.equal(b.record.legacy.unmatchedPeople, undefined);
  assert.ok(b.issues.some((i) => i.kind === "person_new_account" && i.detail === "nampumaya@9expert.co.th"));
});

test("production guard: --i-mean-production AND the production host, nothing else", async () => {
  const PROD = "cluster0.qylk3eo.mongodb.net";
  // No flag → refused, whatever the host.
  assert.throws(() => assertWritableTarget("9exp_studio_db"), /without --i-mean-production/);
  assert.throws(() => assertWritableTarget("9exp_studio_db", { uriHost: PROD }), /without --i-mean-production/);
  // Flag but another host (local copy, another cluster, no URI) → refused.
  assert.throws(() => assertWritableTarget("9exp_studio_db", { iMeanProduction: true, uriHost: "127.0.0.1" }), /needs the production host/);
  assert.throws(() => assertWritableTarget("9exp_studio_db", { iMeanProduction: true, uriHost: "cluster0.other.mongodb.net" }), /needs the production host/);
  assert.throws(() => assertWritableTarget("9exp_studio_db", { iMeanProduction: true }), /needs the production host/);
  // Flag + production host → allowed.
  assert.equal(assertWritableTarget("9exp_studio_db", { iMeanProduction: true, uriHost: PROD }), "production");
  // The flag is refused for any other database; without it a test DB is fine.
  assert.throws(() => assertWritableTarget("9exp_studio_db_importtest", { iMeanProduction: true, uriHost: PROD }), /only for "9exp_studio_db"/);
  assert.equal(assertWritableTarget("9exp_studio_db_importtest"), "non-production");
  // The host is the SRV name written in the URI (credentials never matter).
  assert.equal(uriHostOf("mongodb+srv://u:p@Cluster0.qylk3eo.mongodb.net/x?retryWrites=true"), PROD);
  assert.equal(uriHostOf("mongodb://127.0.0.1:27117/"), "127.0.0.1");
  // CLI: refused before connecting; --i-mean-production only with --apply.
  await assert.rejects(() => main(["--apply", "--db", "9exp_studio_db"]), /without --i-mean-production/);
  await assert.rejects(() => main(["--apply", "--db", "9exp_studio_db", "--i-mean-production"]), /needs the production host/);
  await assert.rejects(() => main(["--dry-run", "--i-mean-production"]), /only valid together with --apply/);
  await assert.rejects(() => main(["--check", "--i-mean-production"]), /only valid together with --apply/);
});

test("apply helpers: roles for inactive accounts, wording HTML, roll-up status", () => {
  assert.equal(roleForAppsheet("Manager"), "manager");
  assert.equal(roleForAppsheet("Creator,Planner"), "publisher");
  assert.equal(roleForAppsheet(null), "writer");
  assert.equal(textToHtml("สูตร <Excel>\n#9Expert"), "<p>สูตร &lt;Excel&gt;</p><p>#9Expert</p>");
  assert.equal(textToHtml(""), "");
  assert.equal(rollupStatus([{ type: "graphic", status: "done" }, { type: "graphic", status: "cancelled" }]), "completed");
  assert.equal(rollupStatus([{ type: "post", status: "published" }, { type: "post", status: "drafting" }]), "in_progress");
  assert.equal(rollupStatus([{ type: "post", status: "drafting" }]), "open");
  assert.equal(rollupStatus([]), "open");
});

test("D2 by title: a Studio task named with the AppSheet ID", () => {
  assert.equal(titleLegacyId("2611-007Y Claude Code สร้างแอป 102"), "2611-007Y");
  assert.equal(titleLegacyId("  2611-031s คลิปสั้น"), "2611-031S");
  assert.equal(titleLegacyId("Claude Code 2611-007Y"), null);
  assert.equal(titleLegacyId("2611-007YXZ"), null); // suffix is 1–2 letters (Y, S, CO…)
});
