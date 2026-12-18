// Send ONE sample LINE card to the test group, or check it without sending.
//
// Usage (the "--" matters: without it npm keeps the flags for itself):
//   npm run line:test -- --list
//   npm run line:test -- TASK_ASSIGNED --dry     build + LINE validate; nothing is sent
//   npm run line:test -- TASK_ASSIGNED           push (needs LINE_NOTIFICATION_MODE=test)
//   npm run line:test -- TASK_ASSIGNED --mention a@b.com[,c@d.com]
//       these Studio accounts become the people the event mentions (lib/line/sample.js); a
//       real @mention follows the card for each one bound to LINE (Team Management → Accounts)
//   npm run line:test -- TASK_ASSIGNED --from boss@b.com --mention a@b.com
//       --from: the one who assigned / reassigned / unassigned / submitted; never mentioned
//   npm run line:test -- REVIEW_REQUESTED --review-link "https://..."   (REVIEW_RESUBMITTED too)
//       the card with the "Open Review Link" button; without the option, the card without it
//   npm run line:test -- TASK_ASSIGNED --no-row  push, but write nothing to line_deliveries
// People given by email appear with their Studio name and account photo.
//
// A push goes through sendLineNotification with a fresh key, so it writes one row to
// line_deliveries in the .env.local database (not with --no-row). --dry needs no database, unless --mention or --from is given.
// Run with --conditions=react-server (the npm script does): it makes "server-only" a no-op.

import { readFile } from "node:fs/promises";
import mongoose from "mongoose";
import dbConnect from "../lib/db.js";
import { buildMessage } from "../lib/line/build.js";
import { validateMessage } from "../lib/line/client.js";
import { lineConfig } from "../lib/line/config.js";
import { loadLineLookup } from "../lib/line/lookup.js";
import { buildMention } from "../lib/line/mentions.js";
import { personFromUser } from "../lib/line/people.js";
import { withFromPerson, withMentionedPeople } from "../lib/line/sample.js";
import { sendLineNotification, sendLineTest } from "../lib/line/send.js";
import { listEvents } from "../lib/line/templates/index.js";
import User from "../models/User.js";

/** The fixture's data, minus its example actionUrl, so the button uses the Studio link. */
async function sampleData(event) {
  const { data } = JSON.parse(await readFile(new URL(`../lib/line/__fixtures__/${event}.json`, import.meta.url), "utf8"));
  delete data.actionUrl;
  return data;
}

/** Take "--name value" out of args. lost = asked for without a value, or swallowed by npm (no "--"). */
function takeOption(args, name) {
  const at = args.indexOf(`--${name}`);
  const given = at !== -1 && args[at + 1] && !args[at + 1].startsWith("--");
  const value = given ? args.splice(at, 2)[1] : "";
  const emails = [...new Set(value.split(",").map((e) => e.trim().toLowerCase()).filter(Boolean))];
  return { value, emails, lost: !emails.length && (at !== -1 || process.env[`npm_config_${name.replaceAll("-", "_")}`] !== undefined) };
}

const photo = (person) => (person.avatarUrl ? "photo" : "no photo");

/** The accounts with these emails, in the order given. Throws when one doesn't exist. */
async function loadPeople(emails) {
  await dbConnect();
  const users = await User.find({ email: { $in: emails } }).select("name email avatar.url").lean();
  return emails.map((email) => {
    const u = users.find((x) => x.email === email);
    if (!u) throw new Error(`no Studio account with the email ${email}`);
    return personFromUser(u);
  });
}

async function dryRun(event, data, lookup) {
  const message = buildMessage(event, data);
  const mention = buildMention(event, data, { lookup }).message;
  console.log(`Alt text : ${message.altText}`);
  console.log(`Bubble   : ${Buffer.byteLength(JSON.stringify(message.contents), "utf8")} bytes (max 30000)`);
  const res = await validateMessage(mention ? [message, mention] : [message]);
  if (res.local) console.log(`Validate : not run — ${res.error.message}`);
  else console.log(`Validate : ${res.ok ? "OK" : "FAILED"} (HTTP ${res.status})${res.ok ? "" : ` ${JSON.stringify(res.error)}`}`);
  console.log("Dry run  : nothing was sent.");
  return res.ok;
}

async function send(event, data, lookup, noRow) {
  const res = noRow ? await sendLineTest({ event, data, lookup }) : await sendLineNotification({ event, data, dedupeKey: `cli:${event}:${Date.now()}`, lookup });
  console.log(`Status   : ${res.status}${res.httpStatus ? ` (HTTP ${res.httpStatus})` : ""}`);
  if (res.requestId) console.log(`Request  : ${res.requestId}`);
  if (res.error) console.log(`Reason   : ${res.error}`);
  return res.status === "sent";
}

async function main() {
  // "--mention a,b" and "--mention=a,b" are the same (the other options with a value too).
  const args = process.argv.slice(2).flatMap((a) => {
    const m = /^(--(?:mention|from|review-link))=(.*)$/.exec(a);
    return m ? [m[1], m[2]] : [a];
  });
  const keys = listEvents().map((e) => e.key);
  if (args.includes("--list")) {
    console.log(keys.join("\n"));
    return true;
  }

  // "npm run line:test TASK_ASSIGNED --dry" (no "--"): npm eats the flag but leaves this.
  const dry = args.includes("--dry") || process.env.npm_config_dry_run === "true";
  const mention = takeOption(args, "mention");
  const from = takeOption(args, "from");
  const reviewLink = takeOption(args, "review-link");
  // npm turns a swallowed "--no-row" into row=false (an empty variable).
  const noRow = args.includes("--no-row") || process.env.npm_config_row !== undefined;
  const badOption = mention.lost || from.lost || from.emails.length > 1 || reviewLink.lost; // stop, don't send without it
  const unknown = args.filter((a) => a.startsWith("--") && a !== "--dry" && a !== "--no-row");
  const [event, ...rest] = args.filter((a) => !a.startsWith("--"));
  if (!keys.includes(event) || rest.length || unknown.length || badOption) {
    console.error(`Usage: npm run line:test -- <EVENT_KEY> [--from <email>] [--mention <email>[,<email2>]] [--review-link <url>] [--no-row] [--dry]   |   --list\nEvents: ${keys.join(", ")}`);
    return false;
  }

  console.log(`Event    : ${event}`);
  console.log(`Mode     : ${lineConfig().notificationMode}`);
  let data = await sampleData(event);
  if (reviewLink.value) {
    if (event !== "REVIEW_REQUESTED" && event !== "REVIEW_RESUBMITTED") throw new Error("--review-link is for REVIEW_REQUESTED and REVIEW_RESUBMITTED only");
    data.reviewLink = reviewLink.value;
  }
  let lookup = () => null;
  if (from.emails.length) {
    const [person] = await loadPeople(from.emails);
    data = withFromPerson(event, data, person);
    console.log(`From     : ${person.name} (${photo(person)})`);
  }
  if (mention.emails.length) {
    const people = await loadPeople(mention.emails);
    data = withMentionedPeople(event, data, people);
    lookup = await loadLineLookup(people.map((p) => p.id));
    console.log(`Mentions : ${people.map((p) => `${p.name} (${photo(p)}, ${lookup(p.id) ? "bound" : "not bound"})`).join(", ")}`);
  } else {
    console.log("Mentions : none (card only; add --mention <email> for a real one)");
  }
  return dry ? dryRun(event, data, lookup) : send(event, data, lookup, noRow);
}

try {
  process.exitCode = (await main()) ? 0 : 1;
} catch (err) {
  console.error(`Error: ${err.message}`);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect().catch(() => {});
}
