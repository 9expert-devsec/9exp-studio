"use client";

// Review Queue verdict form, MOBILE only (round 89's sticky bottom panel, Figma
// 582:1624); the desktop pane uses components/review/SectionReviewCard.jsx.
// Calls the EXISTING round-46 action
// (app/(app)/projects/review-actions.js recordVerdictAction): it re-checks that the
// viewer is the section's reviewer or Manager / superadmin (on their behalf),
// requires a comment for ไม่ผ่าน, writes the verdict + the task's Activity, and
// moves the task when the cycle is complete. On success the queue moves to the
// next item (router.replace — the URL holds the selection).
// The choice, comment and section are form-local state (not page filters).

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, X } from "lucide-react";
import { toast } from "@/components/ui/Toast";
import { FAIL_NEEDS_FEEDBACK } from "@/lib/tasks/reviews";
import { recordVerdictAction } from "@/app/(app)/projects/review-actions";

/** The panel follows the VISUAL viewport so the on-screen keyboard never covers it. */
function useKeyboardInset() {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const v = typeof window !== "undefined" ? window.visualViewport : null;
    if (!v) return undefined;
    const update = () => setInset(Math.max(0, Math.round(window.innerHeight - v.height - v.offsetTop)));
    update();
    v.addEventListener("resize", update);
    v.addEventListener("scroll", update);
    return () => {
      v.removeEventListener("resize", update);
      v.removeEventListener("scroll", update);
    };
  }, []);
  return inset;
}

const shortName = (name = "") => {
  const parts = String(name).trim().split(/\s+/);
  return parts.length > 1 ? `${parts[0]} ${parts.at(-1)[0]}.` : parts[0] ?? "";
};

/**
 * @param {{ options: { section: string, kind: string, reviewerName: string, own: boolean }[],
 *   ids: { projectId: string, contentId: string, taskId: string, cycleId: string }, nextHref: string }} props
 *   A section selector shows when several are pending.
 */
export default function VerdictForm({ options, ids, nextHref }) {
  const inset = useKeyboardInset();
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

  const big = (key, on) =>
    `inline-flex min-h-12 items-center justify-center gap-1.5 rounded-[14px] border-2 text-base font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-brand-500 ${
      key === "pass"
        ? on
          ? "border-emerald-600 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
          : "border-line text-fg"
        : on
          ? "border-rose-600 bg-rose-500/15 text-rose-600 dark:text-rose-300"
          : "border-line text-fg"
    }`;
  return (
    <div
      role="region"
      aria-label="บันทึกผลตรวจ"
      style={{ bottom: inset }}
      className="fixed inset-x-0 z-30 flex flex-col gap-2.5 rounded-t-[20px] border-t border-line bg-card px-4 pt-3.5 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-[0_-8px_24px_rgba(0,0,0,0.18)]"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-h3 text-fg">
          บันทึกผลตรวจ
          {options.length > 1 ? (
            <select
              aria-label="ส่วนที่บันทึกผล"
              value={current.section}
              onChange={(e) => setSection(e.target.value)}
              className="min-h-8 rounded-[8px] border border-line bg-card-inset px-2 text-caption font-semibold text-fg outline-none focus:border-brand-500"
            >
              {options.map((o) => (
                <option key={o.section} value={o.section}>
                  {o.kind}
                  {o.own ? "" : ` · ${o.reviewerName}`}
                </option>
              ))}
            </select>
          ) : (
            <span className="rounded-[6px] bg-card-inset px-1.5 py-0.5 text-caption font-semibold text-fg">{current.kind}</span>
          )}
        </p>
        {!current.own && <span className="truncate text-meta text-fg-muted">ในนาม {shortName(current.reviewerName)}</span>}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" aria-pressed={verdict === "pass"} onClick={() => setVerdict("pass")} className={big("pass", verdict === "pass")}>
          <Check className="size-5" aria-hidden="true" />
          ผ่าน
        </button>
        <button type="button" aria-pressed={verdict === "fail"} onClick={() => setVerdict("fail")} className={big("fail", verdict === "fail")}>
          <X className="size-5" aria-hidden="true" />
          ไม่ผ่าน
        </button>
      </div>
      <label>
        <span className="sr-only">ความเห็นถึงผู้ส่ง</span>
        <textarea
          value={feedback}
          onChange={(e) => setFeedback(e.target.value)}
          maxLength={5000}
          rows={2}
          placeholder="ความเห็นถึงผู้ส่ง (บังคับเมื่อไม่ผ่าน)"
          aria-invalid={error === FAIL_NEEDS_FEEDBACK || undefined}
          className="w-full resize-none rounded-[12px] border border-line bg-card-inset px-3 py-2 text-input text-fg outline-none placeholder:text-fg-muted focus:border-brand-500 focus:ring-1 focus:ring-brand-500 aria-[invalid=true]:border-danger"
        />
      </label>
      {error && (
        <p role="alert" className="-mt-1 text-meta text-danger">
          {error}
        </p>
      )}
      <button
        type="button"
        onClick={save}
        disabled={pending}
        className="inline-flex min-h-12 w-full items-center justify-center gap-1.5 rounded-[12px] bg-[#ff5100] px-4 text-btn text-white hover:bg-[#e64900] disabled:opacity-60"
      >
        {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
        บันทึกผล
      </button>
    </div>
  );
}
