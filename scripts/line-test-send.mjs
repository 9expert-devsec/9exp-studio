// Send ONE sample LINE card to the test group, or check it without sending.
//
// Usage (the "--" matters: without it npm keeps the flags for itself):
//   npm run line:test -- --list
//   npm run line:test -- TASK_ASSIGNED --dry     build + LINE validate; nothing is sent
//   npm run line:test -- TASK_ASSIGNED           push (needs LINE_NOTIFICATION_MODE=test)
//
// A push goes through sendLineNotification with a fresh key, so it writes one row to
// line_deliveries in the .env.local database. --dry needs no database.
// Run with --conditions=react-server (the npm script does): it makes "server-only" a no-op.

import { readFile } from "node:fs/promises";
import mongoose from "mongoose";
import { buildMessage } from "../lib/line/build.js";
import { validateMessage } from "../lib/line/client.js";
import { lineConfig } from "../lib/line/config.js";
import { sendLineNotification } from "../lib/line/send.js";
import { listEvents } from "../lib/line/templates/index.js";

const lookup = () => null; // no member ↔ LINE user bindings exist yet

/** The fixture's data, minus its example actionUrl, so the button uses the Studio link. */
async function sampleData(event) {
  const { data } = JSON.parse(await readFile(new URL(`../lib/line/__fixtures__/${event}.json`, import.meta.url), "utf8"));
  delete data.actionUrl;
  return data;
}

async function dryRun(event, data) {
  const message = buildMessage(event, data);
  console.log(`Alt text : ${message.altText}`);
  console.log(`Bubble   : ${Buffer.byteLength(JSON.stringify(message.contents), "utf8")} bytes (max 30000)`);
  const res = await validateMessage([message]);
  if (res.local) console.log(`Validate : not run — ${res.error.message}`);
  else console.log(`Validate : ${res.ok ? "OK" : "FAILED"} (HTTP ${res.status})${res.ok ? "" : ` ${JSON.stringify(res.error)}`}`);
  console.log("Dry run  : nothing was sent.");
  return res.ok;
}

async function send(event, data) {
  const res = await sendLineNotification({ event, data, dedupeKey: `cli:${event}:${Date.now()}`, lookup });
  console.log(`Status   : ${res.status}${res.httpStatus ? ` (HTTP ${res.httpStatus})` : ""}`);
  if (res.requestId) console.log(`Request  : ${res.requestId}`);
  if (res.error) console.log(`Reason   : ${res.error}`);
  return res.status === "sent";
}

async function main() {
  const args = process.argv.slice(2);
  const keys = listEvents().map((e) => e.key);
  if (args.includes("--list")) {
    console.log(keys.join("\n"));
    return true;
  }

  // "npm run line:test TASK_ASSIGNED --dry" (no "--"): npm eats the flag but leaves this.
  const dry = args.includes("--dry") || process.env.npm_config_dry_run === "true";
  const unknown = args.filter((a) => a.startsWith("--") && a !== "--dry");
  const [event, ...rest] = args.filter((a) => !a.startsWith("--"));
  if (!keys.includes(event) || rest.length || unknown.length) {
    console.error(`Usage: npm run line:test -- <EVENT_KEY> [--dry]   |   --list\nEvents: ${keys.join(", ")}`);
    return false;
  }

  console.log(`Event    : ${event}`);
  console.log(`Mode     : ${lineConfig().notificationMode}`);
  console.log("Mentions : none — no LINE users are bound to members yet (card only)");
  const data = await sampleData(event);
  return dry ? dryRun(event, data) : send(event, data);
}

try {
  process.exitCode = (await main()) ? 0 : 1;
} catch (err) {
  console.error(`Error: ${err.message}`);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect().catch(() => {});
}
