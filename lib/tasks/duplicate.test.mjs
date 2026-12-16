// Duplicate task: the people who do the work are cleared, everything else is as it was.
//   npm test

import assert from "node:assert/strict";
import { test } from "node:test";
import { buildTaskCopy } from "./duplicate.js";

const WHEN = new Date("2026-12-16T03:00:00Z");
const presenters = [{ kind: "user", id: "presenter" }, { kind: "external", id: "guest" }];

// type → its first status, the details that must stay, and the ones that change on a copy.
const CASES = {
  clip: { status: "waiting_source", keep: { videoType: "v", platforms: ["p"], relatedProductionId: "prod", contentReviewer: "r1", videoReviewer: "r2" } },
  graphic: { status: "not_started", folderId: "2612-001G", keep: { platform: "p", items: 2, contentReviewer: "r1", designReviewer: "r2" }, was: { photos: [{ publicId: "x" }] }, now: { photos: [] } },
  article: { status: "not_started", keep: { articleType: "a", relatedAssets: ["t1"] } },
  post: { status: "drafting", keep: { platform: "p", caption: "hello", relatedAssets: ["t1"] } },
  production: {
    status: "not_started",
    keep: { presenters, presentersSecondary: [{ kind: "user", id: "co" }], locations: ["Studio"], scriptUrl: "https://example.com" },
    was: { videographers: ["v1", "v2"], shootSessions: [{ date: "2026-12-20" }], shoot: { date: "2026-12-20" } },
    now: { videographers: [] },
  },
  photo: { status: "not_started", folderId: "2612-002P", keep: { photoType: "p", related: { refId: "c" } }, was: { editor: "e1" }, now: { editor: null } },
};

for (const [type, { status, folderId, keep, was = {}, now = {} }] of Object.entries(CASES)) {
  test(`copy of a ${type}: no work people, the rest as before`, () => {
    const task = {
      _id: "t", number: 4, sortOrder: 2, project: "pr", content: "co", title: "Job", type, status: "anything", statusBeforeHold: "x",
      assignee: "worker", startAt: WHEN, dueAt: WHEN, description: "d", createdBy: "a", updatedBy: "b", ...(folderId ? { folderId } : {}),
      details: { ...keep, ...was },
    };
    const original = structuredClone(task);
    assert.deepEqual(buildTaskCopy(task, { createdBy: "me" }), {
      project: "pr", content: "co", title: "Job (copy)", type, status, statusBeforeHold: null, assetStatus: null,
      assignee: null, startAt: null, dueAt: null, description: "d", details: { ...keep, ...now }, ...(folderId ? { folderId } : {}),
      createdBy: "me", updatedBy: "me",
    });
    assert.deepEqual(task, original); // the original keeps its people
  });
}

test("a task without details gets no new keys", () => {
  assert.deepEqual(buildTaskCopy({ title: "Job", type: "photo", details: {} }, { createdBy: "me" }).details, {});
});
