import { Suspense } from "react";
import { redirect } from "next/navigation";
import { LiveRefresh } from "@/components/live/useLiveRefresh";
import Dashboard, { DashboardSkeleton } from "@/components/dashboard/Dashboard";
import TaskDetailPanel from "@/components/tasks/TaskDetailPanel";
import { getProjectViewer } from "@/lib/projects/access";
import { loadDashboard } from "@/lib/dashboard/load";
import { parseWeek } from "@/lib/dashboard/week";

export const metadata = {
  title: "Dashboard · 9Expert Studio",
};

// Dashboard (round 76, Figma 509:96 "A · Week grid" + 512:490 day modal): the
// selected week (?week=prev = สัปดาห์ก่อน, round 85 ?week=all = ทั้งหมด) across ALL projects and standalone tasks,
// for everyone who can sign in. One server read (lib/dashboard/load.js) feeds every
// section; the skeleton has the same blocks at the same heights. Rows open the
// Task Detail panel here (?task=<id>). Round 75 live refresh keeps it current.
export default function DashboardPage({ searchParams }) {
  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-5">
      <Suspense fallback={<DashboardSkeleton />}>
        <DashboardData searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={null}>
        <TaskDetailPanel />
        <LiveRefresh scope="global" />
      </Suspense>
    </div>
  );
}

async function DashboardData({ searchParams }) {
  const viewer = await getProjectViewer();
  if (!viewer) redirect("/login");
  const data = await loadDashboard(parseWeek((await searchParams)?.week));
  return <Dashboard data={data} />;
}
