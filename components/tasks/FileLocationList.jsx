"use client";

// Production File Locations editor (round 75): numbered rows 1, 2, 3… — the first
// required (once set), extras optional, no upper limit — each with its copy button
// (the shared "คัดลอกแล้ว" feedback) and "+ เพิ่ม File Location". Used by the
// ลงการ์ดแล้ว dialog and Edit Task. Ids are kept per row (lib/tasks/fileLocations.js),
// so a Clip that picked location 2 keeps it while others are added / removed.

import { Plus, X } from "lucide-react";
import { CopyIconButton } from "@/components/ui/CopyButton";
import { input } from "@/components/projects/ProjectForm";
import { LOCATION_MAX, newLocationId } from "@/lib/tasks/fileLocations";

export default function FileLocationList({ id, value, onChange, requireFirst = true, invalid = false, describedBy }) {
  const rows = value.length ? value : [{ id: newLocationId(), value: "" }];
  const set = (i, patch) => onChange(rows.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  return (
    <div className="flex flex-col gap-2">
      <ol className="flex flex-col gap-2">
        {rows.map((r, i) => (
          <li key={r.id || i} className="flex items-start gap-2">
            <span className="mt-2.5 w-5 shrink-0 text-right text-xs font-semibold text-fg-muted tabular-nums">{i + 1}</span>
            <textarea
              id={i === 0 ? id : undefined}
              rows={1}
              maxLength={LOCATION_MAX}
              value={r.value}
              onChange={(e) => set(i, { value: e.target.value })}
              placeholder={i === 0 ? "Path หรือลิงก์ของโฟลเดอร์" : "Path หรือลิงก์เพิ่มเติม (ไม่บังคับ)"}
              aria-label={`File Location ${i + 1}${i === 0 && requireFirst ? " (บังคับ)" : ""}`}
              aria-invalid={(invalid && i === 0) || undefined}
              aria-describedby={i === 0 ? describedBy : undefined}
              className={`${input} min-h-10 flex-1 resize-y font-mono text-sm`}
            />
            <span className="mt-1.5 shrink-0">{r.value.trim() ? <CopyIconButton value={r.value.trim()} label={`File Location ${i + 1}`} /> : <span className="inline-block size-7" />}</span>
            {i > 0 || !requireFirst ? (
              <button
                type="button"
                onClick={() => onChange(rows.filter((_, k) => k !== i))}
                aria-label={`ลบ File Location ${i + 1}`}
                className="mt-1.5 flex size-7 shrink-0 items-center justify-center rounded-full text-fg-muted hover:bg-card-inset hover:text-fg"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            ) : (
              <span className="inline-block size-7 shrink-0" />
            )}
          </li>
        ))}
      </ol>
      <button
        type="button"
        onClick={() => onChange([...rows, { id: newLocationId(), value: "" }])}
        className="ml-7 inline-flex w-fit items-center gap-1.5 rounded-full border border-dashed border-line px-3 py-1.5 text-sm font-semibold text-fg-muted hover:text-fg"
      >
        <Plus className="size-4" aria-hidden="true" />
        เพิ่ม File Location
      </button>
    </div>
  );
}
