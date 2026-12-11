// Round 99 — archive images: path matching, public ids, images only, production guard.
import { test } from "node:test";
import assert from "node:assert/strict";
import { caseInsensitiveIndex, imageRefs, imagesMain, matchFile, mergeIndexes, normalizeRef, publicIdFor } from "./images.mjs";

test("normalizeRef: AppSheet paths only", () => {
  assert.equal(normalizeRef("Graphic_Images/2608-001G.Thumbnail.070513.png"), "Graphic_Images/2608-001G.Thumbnail.070513.png");
  assert.equal(normalizeRef(" \\Graphic_Images\\x.png "), "Graphic_Images/x.png");
  assert.equal(normalizeRef("Article_Images/%E0%B8%81.png"), "Article_Images/ก.png");
  assert.equal(normalizeRef("#filename=2504-004Y.mp4"), "");
  assert.equal(normalizeRef("https://drive.google.com/x"), "");
  assert.equal(normalizeRef("1a-DOUD0Q-76LXL9MgD5CPY_byoDN2U0R"), ""); // a Drive file id is not a path
  assert.equal(normalizeRef(null), "");
});

test("imageRefs: Thumbnail + an image path in Video; never a video; deduped", () => {
  assert.deepEqual(imageRefs({ Thumbnail: "Graphic_Images/a.png" }), ["Graphic_Images/a.png"]);
  assert.deepEqual(imageRefs({ Thumbnail: "VDO_YouTube_Images/b.jpg", Video: "VDO_YouTube_Files_/b.Video.mp4" }), ["VDO_YouTube_Images/b.jpg"]);
  assert.deepEqual(imageRefs({ Video: "VDO_YouTube_Images/2407-036Y.Thumbnail.111605.png" }), ["VDO_YouTube_Images/2407-036Y.Thumbnail.111605.png"]);
  assert.deepEqual(imageRefs({ Thumbnail: "X/a.PNG", Video: "x/A.png" }), ["X/a.PNG"]);
  assert.deepEqual(imageRefs({ Thumbnail: "Users/a.webp" }), ["Users/a.webp"]);
  assert.deepEqual(imageRefs({ Thumbnail: "x/a.mov" }), []);
  assert.deepEqual(imageRefs({}), []);
});

test("matchFile: case-insensitive against the Drive index", () => {
  const files = new Map([["Graphic_Images/2608-001G.Thumbnail.070513.png", { size: 10, full: "D:/f/a.png" }]]);
  const idx = caseInsensitiveIndex(files);
  assert.equal(matchFile(idx, "graphic_images/2608-001g.thumbnail.070513.PNG").rel, "Graphic_Images/2608-001G.Thumbnail.070513.png");
  assert.equal(matchFile(idx, "Graphic_Images/2608-002G.Thumbnail.070513.png"), null);
});

test("publicIdFor: deterministic studio/legacy/<type>/<FolderID>/<stem>", () => {
  assert.equal(publicIdFor({ type: "graphic", folderId: "2608-001G" }, "Graphic_Images/2608-001G.Thumbnail.070513.png"), "studio/legacy/graphic/2608-001G/2608-001G.Thumbnail.070513");
  // Articles have no Folder ID → the legacy code.
  assert.equal(publicIdFor({ type: "article", legacy: { id: "2507-001A" } }, "Article_Images/2507-001A.Thumbnail.105807.png"), "studio/legacy/article/2507-001A/2507-001A.Thumbnail.105807");
  assert.equal(publicIdFor({ type: "photo", folderId: "2508-002P" }, "Photos_Images/my file (1).jpg"), "studio/legacy/photo/2508-002P/my_file__1_");
});

test("production guard: --apply needs --upload; production needs the flag and the host", async () => {
  const saved = { uri: process.env.MONGODB_URI, db: process.env.MONGODB_DB_NAME };
  process.env.MONGODB_URI = "mongodb://127.0.0.1:1/";
  process.env.MONGODB_DB_NAME = "x";
  try {
    await assert.rejects(() => imagesMain(["--apply"]), /needs --upload/);
    await assert.rejects(() => imagesMain(["--i-mean-production"]), /only valid together with --apply/);
    await assert.rejects(() => imagesMain(["--upload", "--apply", "--db", "9exp_studio_db"]), /without --i-mean-production/);
    await assert.rejects(() => imagesMain(["--upload", "--apply", "--db", "9exp_studio_db", "--i-mean-production"]), /needs the production host/);
    await assert.rejects(() => imagesMain(["--upload", "--apply", "--db", "other_db", "--i-mean-production"]), /only for "9exp_studio_db"/);
  } finally {
    process.env.MONGODB_URI = saved.uri;
    process.env.MONGODB_DB_NAME = saved.db;
    if (saved.uri === undefined) delete process.env.MONGODB_URI;
    if (saved.db === undefined) delete process.env.MONGODB_DB_NAME;
  }
});

test("mergeIndexes (round 99B): several image roots, the first root wins a path", () => {
  const a = { provided: true, parts: ["P-002"], files: new Map([["Graphic_Images/a.png", { size: 1, full: "D:/old/a.png" }]]) };
  const b = { provided: true, parts: ["N-001"], files: new Map([["Graphic_Images/a.png", { size: 2, full: "D:/new/a.png" }], ["Photos_Images/b.jpg", { size: 3, full: "D:/new/b.jpg" }]]) };
  const m = mergeIndexes([a, b]);
  assert.deepEqual(m.parts, ["P-002", "N-001"]);
  assert.equal(m.files.size, 2);
  assert.equal(m.files.get("Graphic_Images/a.png").full, "D:/old/a.png");
  assert.equal(matchFile(caseInsensitiveIndex(m.files), "photos_images/B.JPG").full, "D:/new/b.jpg");
  assert.equal(mergeIndexes([{ provided: false, parts: [], files: new Map() }]).provided, false);
});

test("--images-dir needs a value", async () => {
  await assert.rejects(() => imagesMain(["--images-dir"]), /--images-dir needs a value/);
  await assert.rejects(() => imagesMain(["--images-dir", "--upload"]), /--images-dir needs a value/);
});
