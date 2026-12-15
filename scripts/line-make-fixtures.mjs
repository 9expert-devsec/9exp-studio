// Make the LINE card fixtures (lib/line/__fixtures__/*.json) from the SANDBOX, which is the
// approved design: lib/line/cards.test.mjs checks that Studio builds exactly the same JSON.
// Run again only after a redesign in the sandbox.
//
// Usage:
//   node scripts/line-make-fixtures.mjs
//
// Needs ../studio-line-sandbox next to this repo (read only: nothing there is changed, its
// .env is not loaded, and LINE is never called). Every payload has an explicit actionUrl,
// so the two apps' different default links don't matter here.

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sandbox = path.resolve(root, "../studio-line-sandbox/src");
const outDir = path.join(root, "lib/line/__fixtures__");
const load = (file) => import(pathToFileURL(path.join(sandbox, file)).href);

const { buildMessage } = await load("notifications/build.js");
const { getMockData, reviewRequestData, reviewResubmittedData, reviewResultData } = await load("mocks/events.js");
const { listEvents } = await load("templates/index.js");

const ACTION_URL = "https://example.com/line-fixture";
const LONG_THAI = "ตัดต่อคลิปโปรโมท Powerverse ฉบับเต็มสำหรับเปิดตัวคอร์สใหม่ พร้อมใส่ซับไตเติลภาษาไทยและอังกฤษ ปรับโทนสีให้ตรงกับแบรนด์ และทำเวอร์ชันสั้นสำหรับโซเชียลมีเดียทุกช่องทาง ";

const edit = (data, fn) => {
  fn(data);
  return data;
};

/** 8 members × 4 unsorted slots = 32 rows: over the card's row limit ("+12 more"). */
function manyPlans() {
  const slots = [["15:00", "17:00"], ["08:00", "09:30"], ["13:00", "14:30"], ["10:00", "12:00"]];
  const plans = [1, 2, 3, 4, 5, 6, 7, 8].flatMap((m) =>
    slots.map(([startTime, endTime]) => ({ memberId: `member-x${m}`, memberName: `Member ${m}`, taskName: `งานตัวอย่าง ${m} (${startTime})`, startTime, endTime }))
  );
  return { date: "2026-12-09", plans };
}

// "<EVENT>" = the sandbox's own mock; "<EVENT>.<variant>" = an edge case.
const cases = [
  ...listEvents().map(({ key }) => ({ name: key, event: key, data: getMockData(key) })),
  // Repeated so the alt text also passes LINE's 400 characters and ends with "…".
  { name: "TASK_ASSIGNED.long-thai-name", event: "TASK_ASSIGNED", data: edit(getMockData("TASK_ASSIGNED"), (d) => { d.task.name = LONG_THAI.repeat(4); }) },
  { name: "DAILY_WORK_PLAN.many-rows", event: "DAILY_WORK_PLAN", data: manyPlans() },
  { name: "DAILY_WORK_PLAN.no-plans", event: "DAILY_WORK_PLAN", data: { date: "2026-12-09", plans: [] } },
  { name: "REVIEW_REQUESTED.graphic", event: "REVIEW_REQUESTED", data: reviewRequestData("review-002") },
  { name: "REVIEW_RESUBMITTED.graphic-v2", event: "REVIEW_RESUBMITTED", data: edit(reviewResubmittedData("review-002"), (d) => { d.version = 2; }) },
  { name: "REVIEW_RESUBMITTED.both-sections", event: "REVIEW_RESUBMITTED", data: edit(getMockData("REVIEW_RESUBMITTED"), (d) => { d.sections[0].status = "PENDING"; }) },
  { name: "REVISION_REQUIRED.graphic", event: "REVISION_REQUIRED", data: edit(reviewResultData("review-002"), (d) => { d.sections[0].status = "REVISE"; }) },
];

await mkdir(outDir, { recursive: true });
for (const { name, event, data } of cases) {
  const payload = { ...data, actionUrl: ACTION_URL };
  const json = `${JSON.stringify({ event, data: payload, message: buildMessage(event, payload) }, null, 2)}\n`;
  if (/[UCR][0-9a-f]{32}/.test(json)) throw new Error(`${name}: a LINE ID is in the fixture; not written`);
  await writeFile(path.join(outDir, `${name}.json`), json, "utf8");
  console.log(`${name}.json`);
}
