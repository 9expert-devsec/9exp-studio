"use client";

// Reports header refresh (round 67): runs the same sync as "Sync ตอนนี้" on Team
// Management → การเชื่อมต่อ (that server action re-checks full access itself, then
// refresh()es the page) and reports the result as a toast.

import { useTransition } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { toast } from "@/components/ui/Toast";
import { syncYoutubeNowAction } from "@/app/(app)/team/integrations/actions";

export default function RefreshButton() {
  const [pending, startTransition] = useTransition();

  const run = () => {
    toast("กำลัง Sync ข้อมูลจาก YouTube…");
    startTransition(async () => {
      const res = await syncYoutubeNowAction("header-button");
      if (res?.ok) toast(res.message);
      else toast(res?.error ?? "Sync ไม่สำเร็จ", { tone: "error" });
    });
  };

  const Icon = pending ? Loader2 : RefreshCw;
  return (
    <button
      type="button"
      onClick={run}
      disabled={pending}
      aria-label={pending ? "กำลัง Sync ข้อมูล YouTube" : "Sync ข้อมูล YouTube ตอนนี้"}
      title="Sync ข้อมูล YouTube ตอนนี้"
      className="inline-flex size-11 shrink-0 items-center justify-center rounded-[14px] border border-line bg-card text-fg-muted transition-colors hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:cursor-wait"
    >
      <Icon className={`size-[18px] ${pending ? "animate-spin" : ""}`} aria-hidden="true" />
    </button>
  );
}
