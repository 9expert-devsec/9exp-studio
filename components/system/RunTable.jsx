// Sync history table (round 71): the ระบบ & API page's latest runs and the full
// history page share it. Server-rendered.

import { durationLabel } from "@/lib/integrations/quota";

const RESULT = {
  success: { text: "สำเร็จ", cls: "text-emerald-700 dark:text-emerald-300", dot: "bg-emerald-500" },
  failed: { text: "ล้มเหลว", cls: "text-rose-600 dark:text-rose-300", dot: "bg-rose-500" },
  skipped: { text: "ข้าม", cls: "text-fg-muted", dot: "bg-fg-muted" },
  running: { text: "กำลังทำงาน", cls: "text-amber-700 dark:text-amber-300", dot: "bg-amber-500" },
};

export default function RunTable({ rows }) {
  if (!rows.length) return <p className="py-8 text-center text-sm text-fg-muted">ยังไม่มีประวัติการ Sync</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm max-lg:[&_tr>*:first-child]:sticky max-lg:[&_tr>*:first-child]:left-0 max-lg:[&_tr>*:first-child]:z-[1] max-lg:[&_tr>*:first-child]:bg-card relative">
        <thead>
          <tr className="border-b border-line text-left text-xs text-fg-muted">
            <th scope="col" className="py-2 pr-3 font-medium">เวลา</th>
            <th scope="col" className="py-2 pr-3 font-medium">เริ่มโดย</th>
            <th scope="col" className="py-2 pr-3 text-right font-medium">ใช้เวลา</th>
            <th scope="col" className="py-2 pr-3 text-right font-medium">units</th>
            <th scope="col" className="py-2 pr-3 text-right font-medium">Analytics</th>
            <th scope="col" className="py-2 font-medium">ผล</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const res = RESULT[r.status] ?? RESULT.skipped;
            return (
              <tr key={r.id} className="border-b border-line-subtle">
                <td className="py-2 pr-3 whitespace-nowrap text-fg">{r.at}</td>
                <td className="py-2 pr-3 text-fg-muted">{r.by}</td>
                <td className="py-2 pr-3 text-right font-mono text-fg tabular-nums">{r.status === "skipped" ? "—" : durationLabel(r.durationMs)}</td>
                <td className="py-2 pr-3 text-right text-fg tabular-nums">{r.units.toLocaleString("en-US")}</td>
                <td className="py-2 pr-3 text-right text-fg tabular-nums">{r.analytics.toLocaleString("en-US")}</td>
                <td className="py-2">
                  <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${res.cls}`}>
                    <span className={`size-1.5 rounded-full ${res.dot}`} aria-hidden="true" />
                    {res.text}
                  </span>
                  {r.error && r.status !== "success" && <span className="ml-1.5 text-xs text-fg-muted">· {r.error}</span>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
