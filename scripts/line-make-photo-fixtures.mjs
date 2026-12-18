// Make the LINE card fixtures WITH photos (lib/line/__fixtures__/studio/*.json) from Studio
// itself: photos and the ring are newer than the sandbox, whose own fixtures
// (scripts/line-make-fixtures.mjs) stay as they are. Run again only after a deliberate
// change to how photos look, and check the result on a phone.
//
// Usage:
//   node scripts/line-make-photo-fixtures.mjs
//
// The people and photo URLs are made up; LINE and the database are never called.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { buildMessage } from "../lib/line/build.js";
import { personFromUser } from "../lib/line/people.js";
import { withFromPerson, withMentionedPeople } from "../lib/line/sample.js";

const base = new URL("../lib/line/__fixtures__/", import.meta.url);
const out = new URL("studio/", base);

const person = (n, name) =>
  personFromUser({ _id: String(n).repeat(24), name, avatar: { url: `https://res.cloudinary.com/demo/image/upload/v1/9exp-studio/avatars/person-${n}.jpg` } });
const from = person(1, "Manager A");
const CASES = { TASK_ASSIGNED: [person(2, "Editor A")], REVIEW_REQUESTED: [person(3, "Reviewer A"), person(4, "Reviewer B")] };

async function write(name, event, data) {
  await writeFile(new URL(`${name}.json`, out), `${JSON.stringify({ event, data, message: buildMessage(event, data) }, null, 2)}\n`, "utf8");
  console.log(`studio/${name}.json`);
}

await mkdir(out, { recursive: true });
for (const [event, people] of Object.entries(CASES)) {
  const { data: sample } = JSON.parse(await readFile(new URL(`${event}.json`, base), "utf8"));
  const data = withFromPerson(event, withMentionedPeople(event, sample, people), from);
  await write(`${event}.photos`, event, data);
}

// Review Request with a review link (LINE-07); REVIEW_REQUESTED.photos is the one without.
const { data: request } = JSON.parse(await readFile(new URL("REVIEW_REQUESTED.photos.json", out), "utf8"));
await write("REVIEW_REQUESTED.link", "REVIEW_REQUESTED", { ...request, reviewLink: "https://example.com/review/clip?version=1#t=10" });

// Review Resubmitted with a review link (LINE-07B); REVIEW_RESUBMITTED (sandbox) is the one without.
const { data: resubmitted } = JSON.parse(await readFile(new URL("REVIEW_RESUBMITTED.json", base), "utf8"));
const again = withFromPerson("REVIEW_RESUBMITTED", withMentionedPeople("REVIEW_RESUBMITTED", resubmitted, [person(4, "Reviewer B")]), from);
await write("REVIEW_RESUBMITTED.link", "REVIEW_RESUBMITTED", { ...again, reviewLink: "https://example.com/review/clip?version=2#t=10" });

// Production: every videographer, stacked (LINE-04); the third has no photo.
const videographers = [person(5, "Videographer A"), person(6, "Videographer B"), personFromUser({ _id: "7".repeat(24), name: "Videographer C" })];
await write("TASK_ASSIGNED.production", "TASK_ASSIGNED", {
  task: { id: "task-001", name: "ถ่ายทำคอร์ส Power BI Desktop", type: "PRODUCTION", projectName: "Power BI Course Launch", dueDate: "2026-12-15T10:00:00.000Z" },
  assignedBy: from,
  assignees: videographers.map((p) => ({ ...p, label: "Videographer" })),
});
