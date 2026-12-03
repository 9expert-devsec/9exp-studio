"use client";

// "เวลา Sync อัตโนมัติ" (round 71, superadmin). Edits a DRAFT of the schedule
// (form-local state, saved with "บันทึกเวลา Sync"; "ยกเลิก" restores the saved one).
// Bangkok hours, ≤ 4, each runs at HH:10; the cron reads the saved schedule every
// hour, so no redeploy is needed. Rules: lib/integrations/quota.js.

import { useEffect, useRef, useState, useTransition } from "react";
import { Loader2, Plus, X } from "lucide-react";
import { toast } from "@/components/ui/Toast";
import { MAX_SLOTS, nextRun, projectedUnits } from "@/lib/integrations/quota";
import { saveSyncScheduleAction } from "@/app/(app)/system/actions";

const hh = (h) => String(h).padStart(2, "0");

export default function ScheduleCard({ saved, avgPerRun, quota }) {
  const [enabled, setEnabled] = useState(saved.enabled);
  const [hours, setHours] = useState(saved.hours);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const [now] = useState(() => new Date());
  const pickRef = useRef(null);

  useEffect(() => {
    if (!picking) return;
    const close = (e) => {
      if (e.type === "keydown" ? e.key === "Escape" : !pickRef.current?.contains(e.target)) setPicking(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [picking]);

  const dirty = enabled !== saved.enabled || hours.join(",") !== saved.hours.join(",");
  const next = nextRun({ enabled, hours }, now);
  const proj = projectedUnits(avgPerRun, enabled ? hours.length : 0);
  const sorted = [...hours].sort((a, b) => a - b);

  const save = () => {
    setError("");
    startTransition(async () => {
      const res = await saveSyncScheduleAction({ enabled, hours: sorted });
      if (res?.ok) toast("บันทึกเวลา Sync แล้ว — มีผลตั้งแต่ชั่วโมงถัดไป");
      else setError(res?.error ?? "บันทึกไม่สำเร็จ");
    });
  };

  return (
    <section className="flex flex-col gap-4 rounded-[20px] border border-line bg-card p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-fg">เวลา Sync อัตโนมัติ</h2>
          <p className="mt-0.5 text-xs text-fg-muted">เวลาไทย (Asia/Bangkok) · เลือกได้ทีละชั่วโมง สูงสุด {MAX_SLOTS} รอบ/วัน</p>
        </div>
        <button type="button" role="switch" aria-checked={enabled} onClick={() => setEnabled((v) => !v)} className="flex items-center gap-2 text-sm text-fg">
          เปิดใช้งาน
          <span className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${enabled ? "bg-[#ff5100]" : "bg-track"}`} aria-hidden="true">
            <span className={`size-4 rounded-full bg-white shadow transition-transform ${enabled ? "translate-x-4.5" : "translate-x-0.5"}`} />
          </span>
        </button>
      </div>

      <ul className={`flex flex-col gap-2 ${enabled ? "" : "opacity-50"}`}>
        {sorted.map((h, i) => (
          <li key={h} className="flex items-center gap-3 rounded-[14px] border border-line px-3 py-2">
            <span className="rounded-[10px] bg-card-inset px-2.5 py-1 font-mono text-lg font-bold text-fg tabular-nums">{hh(h)}:10</span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-fg">ทุกวัน</span>
              <span className="block truncate text-xs text-fg-muted">{i === 0 ? "รอบหลัก · ดึงย้อนหลัง 7 วัน" : "อัปเดตยอดวิวสะสม + playlist"}</span>
            </span>
            <button
              type="button"
              onClick={() => setHours((list) => list.filter((x) => x !== h))}
              aria-label={`ลบเวลา ${hh(h)}:10`}
              className="flex size-8 items-center justify-center rounded-full text-fg-muted hover:bg-card-inset hover:text-fg"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>

      {hours.length < MAX_SLOTS && (
        <div ref={pickRef} className="relative">
          <button
            type="button"
            onClick={() => setPicking((v) => !v)}
            aria-expanded={picking}
            className="flex w-full items-center justify-center gap-1.5 rounded-[14px] border border-dashed border-line py-2.5 text-sm font-semibold text-fg-muted hover:text-fg"
          >
            <Plus className="size-4" aria-hidden="true" />
            เพิ่มเวลา Sync
          </button>
          {picking && (
            <ul className="absolute inset-x-0 z-20 mt-1.5 grid max-h-48 grid-cols-4 gap-1 overflow-y-auto rounded-[14px] border border-line bg-card p-2 shadow-xl [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {Array.from({ length: 24 }, (_, h) => h)
                .filter((h) => !hours.includes(h))
                .map((h) => (
                  <li key={h}>
                    <button
                      type="button"
                      onClick={() => {
                        setHours((list) => [...list, h]);
                        setPicking(false);
                      }}
                      className="w-full rounded-[8px] py-1.5 font-mono text-sm text-fg hover:bg-card-inset"
                    >
                      {hh(h)}:10
                    </button>
                  </li>
                ))}
            </ul>
          )}
        </div>
      )}

      <div className="rounded-[14px] bg-card-inset px-3 py-2.5 text-sm">
        <p className="text-fg">
          รอบถัดไป: <span className="font-semibold">{next ? `${next.day === "today" ? "วันนี้" : "พรุ่งนี้"} ${hh(next.hour)}:10` : "— (ปิดอยู่)"}</span>
        </p>
        <p className="mt-0.5 text-xs text-fg-muted">
          ประมาณการหลังเปลี่ยน: ~{proj.units.toLocaleString("en-US")} units/วัน ({proj.pct.toFixed(1)}% ของโควตา {quota.toLocaleString("en-US")})
          {!avgPerRun && " · ยังไม่มีรอบที่สำเร็จให้คำนวณ"}
        </p>
      </div>

      <p role="alert" className="min-h-4 text-xs text-danger">{error}</p>
      <div className="-mt-2 flex justify-end gap-2">
        <button
          type="button"
          disabled={!dirty || pending}
          onClick={() => {
            setEnabled(saved.enabled);
            setHours(saved.hours);
            setError("");
          }}
          className="min-h-10 rounded-[12px] border border-line px-4 text-sm font-semibold text-fg hover:bg-card-inset disabled:opacity-50"
        >
          ยกเลิก
        </button>
        <button
          type="button"
          disabled={!dirty || pending}
          onClick={save}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-[12px] bg-[#ff5100] px-4 text-sm font-semibold text-white hover:bg-[#e64900] disabled:opacity-50"
        >
          {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          บันทึกเวลา Sync
        </button>
      </div>
    </section>
  );
}
