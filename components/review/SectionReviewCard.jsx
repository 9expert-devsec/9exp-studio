"use client";

// THE review section card + its verdict form, shared by Task Detail → Reviews
// (components/tasks/ReviewsTab.jsx) and the desktop Review Queue
// (components/review/QueueSections.jsx). A section the viewer may decide
// (`s.decide`) carries the form: ไม่ผ่าน / ผ่าน save at once through
// review-actions.js recordVerdictAction, which re-checks everything. The two
// screens differ only in `onSaved`.
// `s` = one entry of lib/tasks/reviewSectionView.js sectionViews().

import { useState, useTransition } from "react";
import { Info, Loader2, MessageSquareText } from "lucide-react";
import { recordVerdictAction } from "@/app/(app)/projects/review-actions";
import { SECTION_ICON } from "@/components/tasks/ReviewDialog";
import Avatar from "@/components/ui/Avatar";
import { buttonClass } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toast";
import { FAIL_NEEDS_FEEDBACK } from "@/lib/tasks/reviews";

export const VERDICT_CHIP = {
  pass: { text: "✓ ผ่าน", tone: "bg-success/15 text-success" },
  fail: { text: "✕ ไม่ผ่าน", tone: "bg-warning/15 text-warning" },
  pending: { text: "🕒 รอตรวจ", tone: "bg-track text-fg-muted" },
};

const CARRIED_CHIP = { text: "ผ่านจากรอบก่อน", tone: "bg-track text-fg-muted" };

export const Chip = ({ c, className = "" }) => (
  <span className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${c.tone} ${className}`}>{c.text}</span>
);

/**
 * @param {{ s: object, total: number, interactive?: boolean, idPrefix?: string,
 *   ids: { projectId: string, contentId: string, taskId: string, cycleId: string },
 *   onSaved?: (result: { section: string, outcome: string | null }) => void }} props
 *   total: the cycle's section count · interactive: the current cycle (verdict forms)
 *   idPrefix: DOM id prefix — Task Detail can be open on top of the queue page, so
 *   each screen needs its own · onSaved: after a successful save, before the toast
 */
export default function SectionReviewCard({ s, total, ids, interactive = false, idPrefix = "review", onSaved }) {
  const Icon = SECTION_ICON[s.key] ?? Info;
  const deciding = interactive && !!s.decide;
  const border = deciding ? "border-brand-500" : s.verdict === "fail" ? "border-warning" : "border-line";
  const when =
    s.verdict === "pending" ? (s.assignedAtLabel ? `มอบหมาย ${s.assignedAtLabel}` : "") : s.decidedAtLabel ? `ตรวจเมื่อ ${s.decidedAtLabel}` : "";
  const round = s.carriedOver && s.decidedRound ? ` · รอบ ${s.decidedRound}` : "";
  return (
    <section id={interactive ? `${idPrefix}-card-${s.key}` : undefined} aria-label={`${s.label} review`} className={`rounded-[14px] border-2 p-3.5 ${border}`}>
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-card-inset text-fg-muted">
          <Icon className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-fg">
            {s.label}
            {deciding && (
              <span className="rounded-full bg-brand-500/15 px-2 py-0.5 text-[10px] font-semibold text-accent-fg">
                {s.decide === "own" ? "ส่วนของคุณ" : "ตรวจแทน"}
              </span>
            )}
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-fg-muted">
            {s.reviewer && <Avatar name={s.reviewer.name} url={s.reviewer.avatarUrl} size={18} />}
            <span>{s.reviewer?.name ?? "ไม่มี Reviewer"}</span>
            {when && (
              <span>
                · {when}
                {round}
              </span>
            )}
            {s.onBehalf && s.decidedByName && <span>(ตรวจแทนโดย {s.decidedByName})</span>}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5 max-sm:flex-col-reverse max-sm:items-end">
          {s.carriedOver && <Chip c={CARRIED_CHIP} />}
          <Chip c={VERDICT_CHIP[s.verdict] ?? VERDICT_CHIP.pending} />
        </div>
      </div>
      {s.feedback && (
        <div className={`mt-3 rounded-[10px] px-3 py-2.5 ${s.verdict === "fail" ? "bg-warning/10" : "bg-card-inset"}`}>
          <p className={`flex items-center gap-1.5 text-xs font-semibold ${s.verdict === "fail" ? "text-warning" : "text-fg-muted"}`}>
            <MessageSquareText className="size-3.5" aria-hidden="true" />
            Feedback
          </p>
          <p className="mt-1 whitespace-pre-line break-words text-sm text-fg">{s.feedback}</p>
        </div>
      )}
      {deciding && <SectionVerdictForm s={s} total={total} ids={ids} fieldId={`${idPrefix}-feedback-${s.key}`} onSaved={onSaved} />}
    </section>
  );
}

function SectionVerdictForm({ s, total, ids, fieldId, onSaved }) {
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const save = (verdict) => {
    setError("");
    if (verdict === "fail" && !feedback.trim()) {
      setError(FAIL_NEEDS_FEEDBACK);
      document.getElementById(fieldId)?.focus();
      return;
    }
    const fd = new FormData();
    fd.set("projectId", ids.projectId);
    fd.set("contentId", ids.contentId);
    fd.set("taskId", ids.taskId);
    fd.set("cycleId", ids.cycleId);
    fd.set("section", s.key);
    fd.set("verdict", verdict);
    fd.set("feedback", feedback);
    startTransition(async () => {
      const res = await recordVerdictAction(fd);
      if (res?.ok) {
        onSaved?.({ section: s.key, outcome: res.outcome ?? null });
        toast(verdict === "pass" ? `${s.label}: ผ่าน` : `${s.label}: ไม่ผ่าน`);
      } else setError(res?.fieldErrors?.feedback ?? res?.error ?? "Something went wrong.");
    });
  };
  return (
    <div className="mt-3 flex flex-col gap-2">
      <label htmlFor={fieldId} className="text-xs font-semibold text-fg-muted">Feedback · ไม่บังคับ</label>
      <textarea
        id={fieldId}
        rows={3}
        value={feedback}
        onChange={(e) => {
          setFeedback(e.target.value);
          if (error) setError("");
        }}
        placeholder="ความเห็นเพิ่มเติม (ถ้ามี)"
        aria-invalid={!!error || undefined}
        aria-describedby={`${fieldId}-error`}
        className="min-h-20 w-full resize-y rounded-[12px] border border-line bg-card px-3 py-2 text-sm text-fg outline-none placeholder:text-fg-muted focus:border-brand-500 focus:ring-1 focus:ring-brand-500"
      />
      <p id={`${fieldId}-error`} role="alert" className="min-h-4 text-xs text-danger">{error}</p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-fg-muted">เลือกผลตรวจ · สรุปสถานะ Task เมื่อครบ {total} ส่วน</p>
        <div className="flex gap-2">
          <button type="button" disabled={pending} onClick={() => save("fail")} className={buttonClass("outline", "min-h-9")}>
            ไม่ผ่าน
          </button>
          <button type="button" disabled={pending} onClick={() => save("pass")} className={buttonClass("primary", "min-h-9")}>
            {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
            ผ่าน
          </button>
        </div>
      </div>
    </div>
  );
}
