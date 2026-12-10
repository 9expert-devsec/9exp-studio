// Round 97 — Task Detail "ข้อมูลเดิมจาก AppSheet": the useful raw fields of an
// imported task (Task.legacy = { source: "appsheet", sheet, id, raw, unmatchedPeople? }),
// as a plain key–value list. Empty fields are hidden. Pure (node-tested).

const text = (v) => (v == null ? "" : typeof v === "boolean" ? "" : String(v)).trim();

// [label, column names to try in order]. Sheets differ; the first non-empty wins.
const FIELDS = [
  ["สถานะเดิม", ["StatusLabel", "สถานะ"]],
  ["VDO Type", ["VDO Type"]],
  ["Graphic Type", ["Graphic Type"]],
  ["Photo Type", ["Photo Type"]],
  ["ประเภทโพสต์เดิม", ["ประเภทโพส"]],
  ["กลุ่มหลักสูตรเดิม", ["กลุ่มหลักสูตรที่เกี่ยวข้อง", "เกี่ยวกับ"]],
  ["ผู้ตัดต่อ (Edit)", ["Edit"]],
  ["รหัสชิ้นงานที่ใช้", ["รหัสคลิป[ID]"]],
  ["ที่อยู่ไฟล์เดิม", ["ที่อยู่ไฟล์VDO", "ที่อยู่ไฟล์กราฟิก", "ที่อยู่ไฟล์"]],
  ["ลิงก์ดาวน์โหลด", ["ลิงก์ดาวน์โหลด", "ลิงก์ดาวน์โหลด2"]],
  ["ลิงก์บทความ", ["Path"]],
  ["Thumbnail เดิม", ["Thumbnail"]],
  ["ไฟล์วิดีโอเดิม", ["Video"]],
  ["หมายเหตุเดิม", ["หมายเหตุ", "หมายเหตุ "]],
];

/**
 * @param {{ sheet?: string, raw?: Record<string, unknown>, unmatchedPeople?: string[] } | null | undefined} legacy
 * @returns {Array<{ label: string, value: string }>}
 */
export function legacyFields(legacy) {
  if (!legacy || typeof legacy !== "object") return [];
  const raw = legacy.raw && typeof legacy.raw === "object" ? legacy.raw : {};
  const out = [];
  if (text(legacy.sheet)) out.push({ label: "ชีตต้นทาง", value: text(legacy.sheet) });
  for (const [label, cols] of FIELDS) {
    const value = cols.map((c) => text(raw[c])).find(Boolean);
    if (value) out.push({ label, value });
  }
  // People the import could not match to a Studio account (names as written in AppSheet).
  const people = (Array.isArray(legacy.unmatchedPeople) ? legacy.unmatchedPeople : []).map(text).filter(Boolean);
  if (people.length) out.push({ label: "ชื่อผู้รับผิดชอบเดิม", value: [...new Set(people)].join(", ") });
  return out;
}
