"use client";

// Review Queue (desktop) → "ผู้ตรวจในงานนี้": the Task Detail section cards. After a
// verdict: another section here this viewer can still decide → stay on the item
// (the action's refresh() redraws it); otherwise on to the next item. The URL holds
// the selection, so both are a router.replace.

import { useRouter } from "next/navigation";
import SectionReviewCard from "@/components/review/SectionReviewCard";
import { staysOnItem } from "@/lib/tasks/reviewQueue";

/**
 * @param {{ sections: object[], ids: { projectId: string, contentId: string, taskId: string, cycleId: string },
 *   stayHref: string, nextHref: string, nextTitle: string | null }} props
 */
export default function QueueSections({ sections, ids, stayHref, nextHref, nextTitle }) {
  const router = useRouter();
  const onSaved = (result) => router.replace(staysOnItem(sections, result) ? stayHref : nextHref, { scroll: false });
  return (
    <>
      <ul className="flex flex-col gap-3">
        {sections.map((s) => (
          <li key={s.key}>
            <SectionReviewCard s={s} total={sections.length} ids={ids} interactive idPrefix="queue-review" onSaved={onSaved} />
          </li>
        ))}
      </ul>
      {sections.some((s) => s.decide) && (
        <p className="text-xs text-fg-muted">
          {nextTitle ? `บันทึกแล้วเลื่อนไปงานถัดไป (${nextTitle})` : "บันทึกแล้วจะไม่มีงานรอตรวจถัดไป"} · ผลจะขึ้นใน Activity ของ Task
        </p>
      )}
    </>
  );
}
