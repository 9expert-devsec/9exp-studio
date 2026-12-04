// Content Inventory data (round 80, Figma 541:427) — server only, full report access
// only. "ชิ้นงานไหนเสร็จแล้วแต่ยังไม่ถูกนำไปใช้ และค้างมานานแค่ไหน?" — the state AS OF
// TODAY (no period).
//
// Items = the Content Library (lib/library/loader.js, the same rules): Clip / Graphic
// at เสร็จสมบูรณ์, Photo at พร้อมใช้งาน, Article at เผยแพร่แล้ว.
// Filters: ?type= · ?rel= (Course / Program / Skill refId) · ?project= (id | none).
//   ใช้แล้ว       linked as a Related Asset of a Post / Article that is เผยแพร่แล้ว
//                (Figma 541:427's footnote rule). Articles follow the SAME rule — the
//                design counts Articles as used AND unused ("7 / 23", an Article row in
//                the unused table), so being published itself does not make one used;
//                the count of library Articles is reported on its own line.
//   age          days since the item reached its final status (the library's done
//                time), Bangkok days: 0–30 · 31–90 · 90+
//   table        unused items, longest wait first; "สร้างโพสต์" opens the Post create
//                drawer prefilled with the item (lib/projects/queries.js prefill)
// ONE read: the library items + the published Posts / Articles' asset ids.

import "server-only";
import { connection } from "next/server";
import dbConnect from "@/lib/db";
import { loadLibraryItems } from "@/lib/library/loader";
import { LIBRARY_TYPES, NO_PROJECT, TYPE_LABEL } from "@/lib/library/rules";
import { formatThaiDateTime, formatThaiDay } from "@/lib/projects/format";
import { requireFullReport } from "@/lib/reports/access";
import { filterMenus, idParam, oneOfParam } from "@/lib/reports/common";
import { percent, reportUrl } from "@/lib/reports/period";
import { bkkDayKey, daysBetween } from "@/lib/tasks/allTasksFilters";
import Task from "@/models/Task";

export const INVENTORY_BASE = "/reports/inventory";
export const STALE_DAYS = 30;
const one = (v) => (Array.isArray(v) ? v[0] : v);
const AS_OF = { period: "30d" }; // filter links carry no period (as-of-today report)

export function parseInventoryFilters(sp) {
  const rel = String(one(sp?.rel) ?? "").slice(0, 80);
  return { type: oneOfParam(sp, "type", LIBRARY_TYPES), rel, project: idParam(sp, "project", [NO_PROJECT]) };
}

export async function loadInventory(f) {
  await requireFullReport();
  await connection();
  await dbConnect();
  const now = new Date();
  const todayKey = bkkDayKey(now);

  const [all, users] = await Promise.all([
    loadLibraryItems(),
    Task.find({ type: { $in: ["post", "article"] }, status: "published", "details.relatedAssets.0": { $exists: true } })
      .select("details.relatedAssets")
      .lean(),
  ]);
  const usedIds = new Set(users.flatMap((t) => (t.details?.relatedAssets ?? []).map(String)));

  const items = all
    .filter((i) => (!f.type || i.type === f.type) && (!f.rel || i.related?.refId === f.rel) && (!f.project || (f.project === NO_PROJECT ? !i.projectId : i.projectId === f.project)))
    .map((i) => {
      const ageDays = i.doneTs ? Math.max(0, daysBetween(bkkDayKey(i.doneTs), todayKey)) : null;
      return { ...i, used: usedIds.has(i.id), ageDays };
    });
  const unused = items.filter((i) => !i.used);
  const stale = unused.filter((i) => i.ageDays != null && i.ageDays > STALE_DAYS);

  const kpis = [
    { key: "total", label: "ชิ้นงานในคลัง", value: items.length, unit: "ชิ้น" },
    { key: "used", label: "ใช้แล้ว", value: items.length - unused.length, unit: "ชิ้น", note: `${percent(items.length - unused.length, items.length) ?? 0}% ของคลัง` },
    { key: "unused", label: "ยังไม่ใช้", value: unused.length, unit: "ชิ้น", note: `${percent(unused.length, items.length) ?? 0}% ของคลัง` },
    { key: "stale", label: `ยังไม่ใช้เกิน ${STALE_DAYS} วัน`, value: stale.length, unit: "ชิ้น", note: "ควรหยิบมาใช้ก่อน", warn: true },
  ];

  const byType = LIBRARY_TYPES.map((type) => {
    const list = items.filter((i) => i.type === type);
    const notUsed = list.filter((i) => !i.used).length;
    return { key: type, type, total: list.length, used: list.length - notUsed, unused: notUsed };
  }).filter((r) => r.total);

  const ages = [
    { key: "0", label: "0–30 วัน", value: unused.filter((i) => (i.ageDays ?? 0) <= 30).length, color: "var(--color-fg-muted)" },
    { key: "31", label: "31–90 วัน", value: unused.filter((i) => i.ageDays > 30 && i.ageDays <= 90).length, color: "#ff6b00" },
    { key: "90", label: "90+ วัน", value: unused.filter((i) => i.ageDays > 90).length, color: "#c2410c" },
  ];

  const filters = { ...f };
  const rows = [...unused]
    .sort((a, b) => (a.doneTs || Infinity) - (b.doneTs || Infinity) || a.title.localeCompare(b.title))
    .map((i) => ({
      id: i.id,
      title: i.title,
      type: i.type,
      folderId: i.folderId || "",
      related: i.related ? i.related.name || i.related.code : "",
      doneLabel: i.doneTs ? formatThaiDay(bkkDayKey(i.doneTs), { weekday: false, year: true }) : "—",
      ageDays: i.ageDays,
      cover: i.cover ?? null,
      href: reportUrl(INVENTORY_BASE, AS_OF, filters, { task: i.id }),
      createHref: reportUrl(INVENTORY_BASE, AS_OF, filters, { newTask: "1", fromAsset: i.id }),
    }));

  const relList = new Map();
  const projList = new Map();
  for (const i of all) {
    if (i.related) relList.set(i.related.refId, `${i.related.typeLabel} · ${i.related.name || i.related.code}`);
    projList.set(i.projectId || NO_PROJECT, i.projectName);
  }
  const sorted = (m) => [...m].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label, "th"));

  return {
    filters,
    filterMenus: filterMenus(INVENTORY_BASE, AS_OF, filters, [
      { key: "type", label: "Task type", allLabel: "ทุกประเภท", list: LIBRARY_TYPES.map((t) => ({ value: t, label: TYPE_LABEL[t] })) },
      { key: "rel", label: "Course / Program / Skill", allLabel: "ทั้งหมด", list: sorted(relList) },
      { key: "project", label: "โปรเจกต์", allLabel: "ทุกโปรเจกต์", list: sorted(projList).sort((a, b) => Number(a.value === NO_PROJECT) - Number(b.value === NO_PROJECT)) },
    ]),
    statusLine: `สถานะ ณ วันนี้ ${formatThaiDay(todayKey, { weekday: false, year: true })} · ชิ้นงานทั้งหมดใน Content Library`,
    kpis,
    byType,
    ages,
    unusedTotal: unused.length,
    articles: { total: items.filter((i) => i.type === "article").length, used: items.filter((i) => i.type === "article" && i.used).length },
    rows,
    asOf: formatThaiDateTime(now),
    exportData: {
      file: `content-inventory_${todayKey}`,
      columns: ["item", "type", "folder_id", "course_program_skill", "done", "days_waiting"],
      rows: rows.map((r) => ({ item: r.title, type: TYPE_LABEL[r.type] ?? r.type, folder_id: r.folderId, course_program_skill: r.related, done: r.doneLabel, days_waiting: r.ageDays ?? "" })),
    },
  };
}
