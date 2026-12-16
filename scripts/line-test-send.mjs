// Send ONE sample LINE card to the test group, or check it without sending.
//
// Usage (the "--" matters: without it npm keeps the flags for itself):
//   npm run line:test -- --list
//   npm run line:test -- TASK_ASSIGNED --dry     build + LINE validate; nothing is sent
//   npm run line:test -- TASK_ASSIGNED           push (needs LINE_NOTIFICATION_MODE=test)
//   npm run line:test -- TASK_ASSIGNED --mention a@b.com[,c@d.com]
//       these Studio accounts become the people the event mentions (lib/line/sample.js); a
//       real @mention follows the card for each one bound to LINE (Team Management → Accounts)
//
// A push goes through sendLineNotification with a fresh key, so it writes one row to
// line_deliveries in the .env.local database. --dry needs no database, unless --mention is given.
// Run with --conditions=react-server (the npm script does): it makes "server-only" a no-op.

import { readFile } from "node:fs/promises";
import mongoose from "mongoose";
import dbConnect from "../lib/db.js";
import { buildMessage } from "../lib/line/build.js";
import { validateMessage } from "../lib/line/client.js";
import { lineConfig } from "../lib/line/config.js";
import { loadLineLookup } from "../lib/line/lookup.js";
import { buildMention } from "../lib/line/mentions.js";
import { withMentionedPeople } from "../lib/line/sample.js";
import { sendLineNotification } from "../lib/line/send.js";
import { listEvents } from "../lib/line/templates/index.js";
import User from "../models/User.js";

/** The fixture's data, minus its example actionUrl, so the button uses the Studio link. */
async function sampleData(event) {
  const { data } = JSON.parse(await readFile(new URL(`../lib/line/__fixtures__/${event}.json`, import.meta.url), "utf8"));
  delete data.actionUrl;
  return data;
}

/** The accounts of --mention, in the order given. Throws when one doesn't exist. */
async function loadPeople(emails) {
  await dbConnect();
  const users = await User.find({ email: { $in: emails } }).select("name email").lean();
  return emails.map((email) => {
    const u = users.find((x) => x.email === email);
    if (!u) throw new Error(`no Studio account with the email ${email}`);
    return { id: String(u._id), name: u.name };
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

async function send(event, data, lookup) {
  const res = await sendLineNotification({ event, data, dedupeKey: `cli:${event}:${Date.now()}`, lookup });
  console.log(`Status   : ${res.status}${res.httpStatus ? ` (HTTP ${res.httpStatus})` : ""}`);
  if (res.requestId) console.log(`Request  : ${res.requestId}`);
  if (res.error) console.log(`Reason   : ${res.error}`);
  return res.status === "sent";
}

async function main() {
  // "--mention a,b" and "--mention=a,b" are the same.
  const args = process.argv.slice(2).flatMap((a) => (a.startsWith("--mention=") ? ["--mention", a.slice("--mention=".length)] : [a]));
  const keys = listEvents().map((e) => e.key);
  if (args.includes("--list")) {
    console.log(keys.join("\n"));
    return true;
  }

  // "npm run line:test TASK_ASSIGNED --dry" (no "--"): npm eats the flag but leaves this.
  const dry = args.includes("--dry") || process.env.npm_config_dry_run === "true";
  const at = args.indexOf("--mention");
  const [, list = ""] = at === -1 ? [] : args.splice(at, 2);
  const emails = [...new Set(list.split(",").map((e) => e.trim().toLowerCase()).filter(Boolean))];
  // Asked for without an email, or swallowed by npm (no "--"): stop, don't send without it.
  const mentionLost = !emails.length && (at !== -1 || process.env.npm_config_mention !== undefined);
  const unknown = args.filter((a) => a.startsWith("--") && a !== "--dry");
  const [event, ...rest] = args.filter((a) => !a.startsWith("--"));
  if (!keys.includes(event) || rest.length || unknown.length || mentionLost) {
    console.error(`Usage: npm run line:test -- <EVENT_KEY> [--mention <email>[,<email2>]] [--dry]   |   --list\nEvents: ${keys.join(", ")}`);
    return false;
  }

  console.log(`Event    : ${event}`);
  console.log(`Mode     : ${lineConfig().notificationMode}`);
  let data = await sampleData(event);
  let lookup = () => null;
  if (emails.length) {
    const people = await loadPeople(emails);
    data = withMentionedPeople(event, data, people);
    lookup = await loadLineLookup(people.map((p) => p.id));
    console.log(`Mentions : ${people.map((p) => `${p.name} (${lookup(p.id) ? "bound" : "not bound"})`).join(", ")}`);
  } else {
    console.log("Mentions : none (card only; add --mention <email> for a real one)");
  }
  return dry ? dryRun(event, data, lookup) : send(event, data, lookup);
}

try {
  process.exitCode = (await main()) ? 0 : 1;
} catch (err) {
  console.error(`Error: ${err.message}`);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect().catch(() => {});
}
