// Present mode + Export rules (round 72) — pure (no DB, no React): highlights,
// slide / page lists, the URLs that carry the page's filters, and CSV writing.
// Shared by the present / print pages, the CSV route, the Export menu and node checks.

import { deltaPct, formatDelta, reportQuery } from "./range.js";

const int = (n) => Math.round(Number(n) || 0).toLocaleString("en-US");
const TYPE_TH = { video: "คลิปยาว", short: "Shorts", live: "Live" };

// ─── sections / slides ───────────────────────────────────────────────────────
/** The report sections that exist today (Pull/Push/Sell, team and weekly plan are not built). */
export const SECTIONS = [
  { key: "overview", label: "ภาพรวม", hint: "KPI + ไฮไลต์" },
  { key: "chart", label: "กราฟรายวัน", hint: "ยอดวิวรายวันแยกประเภท" },
  { key: "top10", label: "Top 10", hint: "คลิปเด่นของช่วงนี้" },
  { key: "categories", label: "หมวดหมู่", hint: "ยอดวิวตาม Playlist" },
];
export const SECTION_KEYS = SECTIONS.map((s) => s.key);

/** Present mode: slide 1 = ภาพรวม with the daily chart, then Top 10, then หมวดหมู่. */
export const PRESENT_SLIDES = [
  { key: "overview", label: "ภาพรวม" },
  { key: "top10", label: "Top 10" },
  { key: "categories", label: "หมวดหมู่" },
];

/** Requested sections (comma list) → known keys in report order; empty / junk → all. */
export function parseSections(raw) {
  const want = new Set(String(Array.isArray(raw) ? raw[0] : raw ?? "").split(",").map((s) => s.trim()));
  const keys = SECTION_KEYS.filter((k) => want.has(k));
  return keys.length ? keys : [...SECTION_KEYS];
}

/** Pages of the PDF: slides = one section per page; A4 = two sections per page. */
export const pageCount = (format, sections) => (format === "slides" ? sections.length : Math.max(1, Math.ceil(sections.length / 2)));

// ─── URLs (the page's filters, from its URL) ─────────────────────────────────
const tail = (q) => (q === "?" ? "" : q);
/** /reports/present with the same period / compare / type / top. */
export const presentHref = (p, slide = 0) => {
  const q = tail(reportQuery(p));
  return `/reports/present${q}${slide ? `${q ? "&" : "?"}s=${slide}` : ""}`;
};
/** The report itself (exit from present mode). */
export const reportHref = (p) => `/reports${tail(reportQuery(p))}`;
/** /reports/print with the same filters + format / sections / light. */
export function printHref(p, { format = "a4", sections = SECTION_KEYS, light = true } = {}) {
  const qs = new URLSearchParams(tail(reportQuery(p)).replace(/^\?/, ""));
  qs.set("format", format === "slides" ? "slides" : "a4");
  qs.set("sections", sections.join(","));
  if (!light) qs.set("light", "0");
  return `/reports/print?${qs}`;
}
/** The CSV route with the same filters. */
export const csvHref = (p) => `/api/reports/export${tail(reportQuery(p))}`;

// ─── highlights ──────────────────────────────────────────────────────────────
/**
 * "ไฮไลต์ของช่วงนี้": up to 3 one-line bullets, each from real numbers; a bullet
 * whose data is missing is skipped (no AI, no filler).
 * @param {object} a
 * @param {{ title: string, views: number|null } | null} a.top   the range's #1 clip
 * @param {number} a.totalViews  views of the range (for the type filter)
 * @param {{ key: string, views: number }[] | null} a.mix      per-type views now (byType); null = no split
 * @param {{ key: string, views: number }[] | null} a.mixPrev  same for the previous period
 * @param {boolean} a.compare
 * @param {number | null} a.subs  net subscribers of the range
 * @returns {{ tone: "orange" | "violet" | "teal", text: string }[]}
 */
export function buildHighlights({ top = null, totalViews = 0, mix = null, mixPrev = null, compare = true, subs = null }) {
  const out = [];
  if (top?.title && top.views > 0 && totalViews > 0) {
    out.push({ tone: "orange", text: `“${top.title}” ได้ ${int(top.views)} วิว คิดเป็น ${((top.views / totalViews) * 100).toFixed(1)}% ของยอดวิวช่วงนี้` });
  }
  const types = (mix ?? []).filter((r) => TYPE_TH[r.key]);
  const total = types.reduce((s, r) => s + r.views, 0);
  if (types.length && total > 0) {
    const prev = new Map((mixPrev ?? []).map((r) => [r.key, r.views]));
    const moves = compare
      ? types.map((r) => ({ ...r, d: deltaPct(r.views, prev.get(r.key) ?? 0) })).filter((r) => r.d != null && r.views + (prev.get(r.key) ?? 0) > 0)
      : [];
    if (compare && moves.length) {
      const big = moves.sort((a, b) => Math.abs(b.d) - Math.abs(a.d))[0];
      out.push({
        tone: "violet",
        text: `${TYPE_TH[big.key]} ${big.d >= 0 ? "โตขึ้น" : "ลดลง"} ${formatDelta(big.d).replace(/^[+−]/, "")} เทียบช่วงก่อนหน้า (${int(big.views)} วิว)`,
      });
    } else if (!compare) {
      const big = [...types].sort((a, b) => b.views - a.views)[0];
      out.push({ tone: "violet", text: `${TYPE_TH[big.key]} เป็นสัดส่วนใหญ่สุด ${((big.views / total) * 100).toFixed(0)}% ของยอดวิว` });
    }
  }
  if (Number.isFinite(subs)) {
    out.push({
      tone: "teal",
      text: subs > 0 ? `ได้ผู้ติดตามเพิ่มสุทธิ ${int(subs)} คนในช่วงนี้` : subs === 0 ? "ผู้ติดตามทรงตัวในช่วงนี้ (สุทธิ 0 คน)" : `ผู้ติดตามสุทธิลดลง ${int(-subs)} คนในช่วงนี้`,
    });
  }
  return out.slice(0, 3);
}

// ─── CSV ─────────────────────────────────────────────────────────────────────
export const CSV_BOM = "﻿";
export const CSV_COLUMNS = [
  "section",
  "date",
  "views",
  "views_long",
  "views_shorts",
  "views_live",
  "watch_hours",
  "subs_gained",
  "subs_lost",
  "rank",
  "video_id",
  "title",
  "type",
  "published",
  "views_in_range",
  "lifetime_views",
  "primary_playlist",
  "youtube_url",
];

/**
 * One CSV cell: quoted when it holds a comma, quote, newline or edge spaces (quotes
 * doubled). Text that a spreadsheet would run as a formula (= + - @ at the start, and
 * not a plain number) gets a leading ' so a video title can never become a formula.
 */
export function csvCell(v) {
  if (v == null) return "";
  let s = String(v);
  if (typeof v !== "number" && /^[=+\-@\t\r]/.test(s) && !/^[+-]?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\r\n]|^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** UTF-8 CSV text WITH a BOM (Excel opens Thai correctly), CRLF line ends. */
export function toCsv(rows, columns = CSV_COLUMNS) {
  const lines = [columns.join(","), ...rows.map((r) => columns.map((c) => csvCell(r[c])).join(","))];
  return CSV_BOM + lines.join("\r\n") + "\r\n";
}

/** "report-youtube-2026-11-03-2026-11-30" (+ .csv / .png by the caller). */
export const exportFileBase = (p) => `report-youtube-${p.start}-${p.end}`;
