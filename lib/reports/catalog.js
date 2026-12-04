// The Reports hub catalogue (round 78, Figma 533:267 "หน้ารวมรายงาน · C") — pure.
// Groups 01–04 and their reports. `href: null` = not built yet → "เร็วๆ นี้",
// not clickable (every report is built since round 80: Task / Work Plan / Review
// in round 79, Team Workload / Content Inventory in round 80). Platform cards (01) carry `platform`: their badge comes
// from the real connection state (lib/reports/hub.js), never from this file.
// `key` is also what "เปิดล่าสุด" remembers (components/reports/ReportsHub.jsx).

export const REPORT_GROUPS = [
  { key: "publishing", no: "01", title: "Publishing & Analytics", sub: "การเผยแพร่และผลลัพธ์บนแต่ละแพลตฟอร์ม", tone: "orange" },
  { key: "project", no: "02", title: "Project & Task", sub: "ติดตามความคืบหน้าของโปรเจกต์และงาน", tone: "blue" },
  { key: "team", no: "03", title: "Team & Productivity", sub: "เวลาทำงานและภาระงานของทีม", tone: "green" },
  { key: "quality", no: "04", title: "Content & Quality", sub: "คุณภาพงานและคลังชิ้นงาน", tone: "purple" },
];

export const REPORTS = [
  { key: "publishing", group: "publishing", title: "Publishing Report", question: "โพสต์ตามแผนครบไหม อะไรเลื่อนออกไป และติดอะไร?", href: "/reports/publishing", icon: "calendar", badge: "ทุกแพลตฟอร์ม" },
  { key: "youtube", group: "publishing", title: "YouTube", question: "ยอดวิว · Top 10 · Playlist", href: "/reports?platform=youtube", platform: "youtube" },
  { key: "tiktok", group: "publishing", title: "TikTok", question: "รอผ่าน Production review", href: "/reports?platform=tiktok", platform: "tiktok" },
  { key: "facebook-reels", group: "publishing", title: "Facebook Reels", question: "รอ admin เพจเชื่อมต่อ", href: "/reports?platform=facebook-reels", platform: "facebook-reels" },
  { key: "projects", group: "project", title: "Project Overview", question: "แต่ละโปรเจกต์คืบหน้าแค่ไหน มีอะไรค้างอยู่?", href: "/reports/projects", icon: "folder" },
  { key: "tasks", group: "project", title: "Task Report", question: "งานเสร็จกี่ชิ้น ส่งมอบทันกำหนดไหม และแต่ละประเภทใช้เวลาเท่าไหร่?", href: "/reports/tasks", icon: "check" },
  { key: "workplan", group: "team", title: "Work Plan Report", question: "วางแผนไว้กี่ชั่วโมง ใช้จริงเท่าไหร่?", href: "/reports/workplan", icon: "clock" },
  { key: "workload", group: "team", title: "Team Workload", question: "ตอนนี้ใครงานล้น ใครยังรับงานเพิ่มได้?", href: "/reports/workload", icon: "users" },
  { key: "review", group: "quality", title: "Review Report", question: "งานผ่านรีวิวรอบแรกกี่ชิ้น ต้องแก้กี่รอบ และรอตรวจนานแค่ไหน?", href: "/reports/review", icon: "eye" },
  { key: "inventory", group: "quality", title: "Content Inventory", question: "ชิ้นงานไหนเสร็จแล้วแต่ยังไม่ถูกนำไปใช้ และค้างมานานแค่ไหน?", href: "/reports/inventory", icon: "archive" },
];

export const reportByKey = (key) => REPORTS.find((r) => r.key === key) ?? null;

/** Search: name or description contains every word of `q` (case-insensitive). */
export function matchReport(r, q) {
  const words = String(q ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = `${r.title} ${r.question}`.toLowerCase();
  return words.every((w) => hay.includes(w));
}
