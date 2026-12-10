// Round 96 — a minimal, dependency-free .xlsx reader for the AppSheet import.
// An .xlsx is a zip of XML parts; this reads the zip's central directory, inflates
// the parts with node:zlib and parses the few XML shapes Excel/Google Sheets write
// (workbook, rels, sharedStrings, styles, worksheets). Read-only, no network.
//
// readWorkbook(path) → { sheets: [{ name, rows: [[cell, …], …] }] }
//   a cell is: string | number | boolean | Date (date-formatted numbers) | null
// sheetObjects(sheet) → [{ __row: <1-based sheet row>, <header>: value, … }]

import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";

// ── zip ─────────────────────────────────────────────────────────────────────
function unzip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("Not a zip file (no end-of-central-directory record).");
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const files = new Map();
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error("Corrupt zip central directory.");
    const method = buf.readUInt16LE(p + 10);
    const csize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLen);
    const lNameLen = buf.readUInt16LE(local + 26);
    const lExtraLen = buf.readUInt16LE(local + 28);
    const start = local + 30 + lNameLen + lExtraLen;
    const data = buf.subarray(start, start + csize);
    files.set(name, () => (method === 0 ? data : method === 8 ? inflateRawSync(data) : null));
    p += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

// ── XML bits ────────────────────────────────────────────────────────────────
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
export const decodeXml = (s) =>
  String(s).replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e) =>
    e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENT[e.toLowerCase()]
  );
const attrs = (tag) => {
  const out = {};
  for (const m of tag.matchAll(/([\w:]+)="([^"]*)"/g)) out[m[1]] = decodeXml(m[2]);
  return out;
};
/** Text of a <si> / <is>: every <t> outside phonetic runs, concatenated. */
const richText = (xml) =>
  [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "").matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t(?:\s[^>]*)?\/>/g)].map((m) => decodeXml(m[1] ?? "")).join("");

// ── dates ───────────────────────────────────────────────────────────────────
const BUILTIN_DATE_FMTS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);
const isDateFormat = (code) => {
  const c = String(code).replace(/"[^"]*"|\[[^\]]*\]|\\./g, "");
  return /[dmyhs]/i.test(c) && !/^[#0.,%\s]*$/.test(c);
};
/** Excel serial (1900 system) → a Date holding the same wall-clock time in UTC fields. */
export const excelSerialToDate = (n) => new Date(Math.round((n - 25569) * 86400000));

// ── workbook ────────────────────────────────────────────────────────────────
const colIndex = (ref) => {
  const letters = /^[A-Z]+/.exec(ref)[0];
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
};

export function readWorkbook(path) {
  const files = unzip(readFileSync(path));
  const text = (name) => {
    const get = files.get(name);
    const b = get?.();
    return b ? b.toString("utf8") : null;
  };
  const shared = [...(text("xl/sharedStrings.xml") ?? "").matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)].map((m) => richText(m[1] ?? ""));

  const stylesXml = text("xl/styles.xml") ?? "";
  const customFmts = new Map([...stylesXml.matchAll(/<numFmt\s[^>]*>/g)].map((m) => attrs(m[0])).map((a) => [Number(a.numFmtId), a.formatCode]));
  const xfsBlock = /<cellXfs[^>]*>([\s\S]*?)<\/cellXfs>/.exec(stylesXml)?.[1] ?? "";
  const dateStyle = [...xfsBlock.matchAll(/<xf\s[^>]*?(?:\/>|>)/g)].map((m) => {
    const id = Number(attrs(m[0]).numFmtId ?? 0);
    return BUILTIN_DATE_FMTS.has(id) || (customFmts.has(id) && isDateFormat(customFmts.get(id)));
  });

  const rels = new Map(
    [...(text("xl/_rels/workbook.xml.rels") ?? "").matchAll(/<Relationship\s[^>]*>/g)].map((m) => attrs(m[0])).map((a) => [a.Id, a.Target])
  );
  const sheets = [];
  for (const m of (text("xl/workbook.xml") ?? "").matchAll(/<sheet\s[^>]*>/g)) {
    const a = attrs(m[0]);
    let target = rels.get(a["r:id"]) ?? "";
    target = target.startsWith("/") ? target.slice(1) : `xl/${target}`;
    const xml = text(target) ?? "";
    const rows = [];
    for (const r of xml.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>|<row\b[^>]*\/>/g)) {
      const rowNum = Number(attrs(`<row ${r[1] ?? ""}>`).r) || rows.length + 1;
      const cells = [];
      for (const c of (r[2] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const ca = attrs(`<c ${c[1]}>`);
        const body = c[2] ?? "";
        const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
        let val = null;
        if (ca.t === "s") val = v == null ? null : shared[Number(v)] ?? null;
        else if (ca.t === "inlineStr") val = richText(/<is>([\s\S]*?)<\/is>/.exec(body)?.[1] ?? "");
        else if (ca.t === "str" || ca.t === "e") val = v == null ? null : decodeXml(v);
        else if (ca.t === "b") val = v === "1";
        else if (v != null) {
          const num = Number(v);
          val = dateStyle[Number(ca.s ?? 0)] ? excelSerialToDate(num) : num;
        }
        cells[ca.r ? colIndex(ca.r) : cells.length] = val;
      }
      rows[rowNum - 1] = cells;
    }
    sheets.push({ name: a.name, rows });
  }
  return { sheets };
}

/** Rows below the header row → objects keyed by the header text; empty rows dropped. */
export function sheetObjects(sheet) {
  const [head = [], ...body] = sheet.rows;
  const keys = Array.from(head, (h) => (h == null ? "" : String(h)));
  const out = [];
  body.forEach((cells, i) => {
    if (!cells || !cells.some((v) => v != null && String(v).trim() !== "")) return;
    const o = { __row: i + 2 };
    keys.forEach((k, j) => {
      if (k) o[k] = cells[j] ?? null;
    });
    out.push(o);
  });
  return out;
}
