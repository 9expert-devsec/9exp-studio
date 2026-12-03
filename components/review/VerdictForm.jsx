"use client";

// Review Queue verdict form (round 70). Calls the EXISTING round-46 action
// (app/(app)/projects/review-actions.js recordVerdictAction): it re-checks that the
// viewer is the section's reviewer or Manager / superadmin (on their behalf),
// requires a comment for ไม่ผ่าน, writes the verdict + the task's Activity, and
// moves the task when the cycle is complete. On success the queue moves to the
// next item (router.replace — the URL holds the selection).
// The choice, comment and "บันทึกในนาม" are form-local state (not page filters).

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, X } from "lucide-react";
import { toast } from "@/components/ui/Toast";
import { FAIL_NEEDS_FEEDBACK } from "@/lib/tasks/reviews";
import { recordVerdictAction } from "@/app/(app)/projects/review-actions";

/**
 * @param {{ options: { section: string, kind: string, reviewerName: string, own: boolean }[],
 *   ids: { projectId: string, contentId: string, taskId: string, cycleId: string },
 *   nextHref: string, nextTitle: string | null, canPickReviewer: boolean }} props
 */
export default function VerdictForm({ options, ids, nextHref, nextTitle, canPickReviewer }) {
  const router = useRouter();
  const [section, setSection] = useState(options[0]?.section ?? "");
  const [verdict, setVerdict] = useState("");
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const current = options.find((o) => o.section === section) ?? options[0];
  if (!current) return null;

  const save = () => {
    setError("");
    if (!verdict) return setError("เลือกผลตรวจ: ผ่าน หรือ ไม่ผ่าน");
    if (verdict === "fail" && !feedback.trim()) return setError(FAIL_NEEDS_FEEDBACK);
    const fd = new FormData();
    Object.entries(ids).forEach(([k, v]) => fd.set(k, v));
    fd.set("section", current.section);
    fd.set("verdict", verdict);
    fd.set("feedback", feedback);
    startTransition(async () => {
      const res = await recordVerdictAction(fd);
      if (!res?.ok) {
        setError(res?.error ?? "บันทึกผลไม่สำเร็จ");
        return;
      }
      toast(`บันทึกผล ${current.kind}: ${verdict === "pass" ? "ผ่าน" : "ไม่ผ่าน"}${current.own ? "" : ` ในนาม ${current.reviewerName}`} แล้ว`);
      router.replace(nextHref, { scroll: false });
    });
  };

  const choice = (key, on) =>
    `inline-flex min-h-10 items-center gap-1.5 rounded-[12px] border px-3.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-brand-500 ${
      key === "pass"
        ? on
          ? "border-emerald-600 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
          : "border-emerald-600/60 text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-300"
        : on
          ? "border-rose-600 bg-rose-500/15 text-rose-600 dark:text-rose-300"
          : "border-rose-600/60 text-rose-600 hover:bg-rose-500/10 dark:text-rose-300"
    }`;

  return (
    <div className="flex flex-col gap-2.5 border-t border-line bg-card pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-semibold text-fg">
          บันทึกผลตรวจ
          <span className="rounded-[6px] bg-card-inset px-1.5 py-0.5 text-[11px] font-semibold text-fg">{current.kind}</span>
        </p>
        <label className="flex items-center gap-1.5 text-xs text-fg-muted">
          บันทึกในนาม:
          {canPickReviewer && options.length > 1 ? (
            <select
              value={current.section}
              onChange={(e) => setSection(e.target.value)}
              className="min-h-8 rounded-[10px] border border-line bg-card px-2 text-xs font-semibold text-fg outline-none focus:border-brand-500"
            >
              {options.map((o) => (
                <option key={o.section} value={o.section}>
                  {o.reviewerName}
                  {o.own ? " (คุณ)" : ""} · {o.kind}
                </option>
              ))}
            </select>
          ) : (
            <span className="font-semibold text-fg">
              {current.reviewerName}
              {current.own ? " (คุณ)" : ""}
            </span>
          )}
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" aria-pressed={verdict === "pass"} onClick={() => setVerdict("pass")} className={choice("pass", verdict === "pass")}>
          <Check className="size-4" aria-hidden="true" />
          ผ่าน
        </button>
        <button type="button" aria-pressed={verdict === "fail"} onClick={() => setVerdict("fail")} className={choice("fail", verdict === "fail")}>
          <X className="size-4" aria-hidden="true" />
          ไม่ผ่าน
        </button>
        <label className="min-w-48 flex-1">
          <span className="sr-only">ความเห็นถึงผู้ส่ง</span>
          <input
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            maxLength={5000}
            placeholder="ความเห็นถึงผู้ส่ง (บังคับเมื่อไม่ผ่าน)"
            aria-invalid={error === FAIL_NEEDS_FEEDBACK || undefined}
            className="min-h-10 w-full rounded-[12px] border border-line bg-card-inset px-3 text-sm text-fg outline-none placeholder:text-fg-muted focus:border-brand-500 focus:ring-1 focus:ring-brand-500"
          />
        </label>
        <button
          type="button"
          onClick={save}
          disabled={pending}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-[12px] bg-[#ff5100] px-4 text-sm font-semibold text-white hover:bg-[#e64900] disabled:opacity-60"
        >
          {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          บันทึกผล
        </button>
      </div>
      <p role="alert" className="min-h-4 text-xs text-danger">{error}</p>
      <p className="-mt-1 text-xs text-fg-muted">
        {nextTitle ? `บันทึกแล้วเลื่อนไปงานถัดไป (${nextTitle})` : "บันทึกแล้วจะไม่มีงานรอตรวจถัดไป"} · ผลจะขึ้นใน Activity ของ Task
      </p>
    </div>
  );
}
