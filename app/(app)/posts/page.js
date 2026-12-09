import { LiveRefresh } from "@/components/live/useLiveRefresh";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import CreateTaskDrawer from "@/components/projects/CreateTaskDrawer";
import PinnedShellGuard from "@/components/shell/PinnedShellGuard";
import { NewTaskButton } from "@/components/tasks/ManagementTable";
import { NEW_POST_ID, PostCalendar, PostCalendarSkeleton, PostTable, PostTableSkeleton } from "@/components/tasks/PostManagement";
import TaskDetailPanel from "@/components/tasks/TaskDetailPanel";
import PageHeader from "@/components/ui/PageHeader";
import { STANDALONE_PROJECT, canCreateTask, getProjectViewer } from "@/lib/projects/access";
import { parseTaskFilters } from "@/lib/projects/filters";
import { loadManagementDrawer } from "@/lib/projects/queries";
import { POST_VIEWS, parsePostFilters } from "@/lib/tasks/postFilters";
import { loadPostCalendar, loadPostTable, postsToday } from "@/lib/tasks/posts";

export const metadata = {
  title: "Post Management · 9Expert Studio",
};

// Post Management (round 64, Figma 456:1793 month / 456:2305 table) at /posts:
// every Post — in projects (the All Tasks visibility rule) and standalone
// (everyone). ?view=month (default) | week | table; the period and every filter
// live in the URL (lib/tasks/postFilters.js). "+ สร้างโพสต์" opens the Create
// drawer standalone by default (round 63); a post opens the Task Detail panel
// here (?task=<id>).
//
// Pinned shell (rounds 52 / 62.1): header, stat cards, nav and filters never
// scroll; the calendar / table card fills the rest and scrolls inside itself.
// The data boundary is keyed by the view, so switching views shows that view's
// skeleton; within a view, URL changes keep the current one on screen
// (router transitions). The panel mounts before the drawer so an Edit opened
// from it stacks on top.
export default function PostsPage({ searchParams }) {
  return (
    <div data-pinned-shell data-pinned-root className="mx-auto flex w-full max-w-7xl flex-col gap-5 max-lg:pb-24 lg:min-h-0 lg:flex-1">
      <PinnedShellGuard />
      <div className="shrink-0">
        <PageHeader
          title="Post Management"
          actions={
            <Suspense fallback={null}>
              <CreateButton />
            </Suspense>
          }
        >
          <p className="-mt-1 text-sm text-fg-muted">โพสต์ทั้งหมด ทั้งที่อยู่ในโปรเจกต์และไม่สังกัดโปรเจกต์ · วันเวลาโพสต์ = Due ของ task</p>
        </PageHeader>
      </div>
      <Suspense fallback={null}>
        <TaskDetailPanel />
        {/* Round 75: other people's changes show up within ~12 s (components/live). */}
        <LiveRefresh scope="global" />
      </Suspense>
      <Suspense fallback={<PostCalendarSkeleton />}>
        <PostsBody searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={null}>
        <PostDrawer searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

/** The header button, only for a viewer whose role can do Post. */
async function CreateButton() {
  const viewer = await getProjectViewer();
  if (!viewer || !(await canCreateTask(viewer, STANDALONE_PROJECT, "post"))) return null;
  return <NewTaskButton id={NEW_POST_ID} label="สร้างโพสต์" />;
}

const first = (v) => (Array.isArray(v) ? v[0] : v);

/** Picks the skeleton of the requested view, then loads it. */
async function PostsBody({ searchParams }) {
  const sp = await searchParams;
  const view = POST_VIEWS.includes(first(sp.view)) ? first(sp.view) : "month";
  return (
    <Suspense key={view} fallback={view === "table" ? <PostTableSkeleton /> : <PostCalendarSkeleton week={view === "week"} />}>
      <PostsData sp={sp} />
    </Suspense>
  );
}

async function PostsData({ sp }) {
  const viewer = await getProjectViewer();
  if (!viewer) redirect("/login");
  const todayKey = await postsToday();
  const f = parsePostFilters(sp, todayKey);
  if (f.view === "table") return <PostTable data={await loadPostTable(viewer, f)} todayKey={todayKey} />;
  return <PostCalendar data={await loadPostCalendar(viewer, f, todayKey)} />;
}

async function PostDrawer({ searchParams }) {
  const viewer = await getProjectViewer();
  if (!viewer) redirect("/login");
  const tf = parseTaskFilters(await searchParams);
  const [drawer, allowed] = await Promise.all([
    tf.newTask || tf.editTask ? loadManagementDrawer(viewer, "post", tf) : null,
    canCreateTask(viewer, STANDALONE_PROJECT, "post"),
  ]);
  if (!allowed && drawer?.mode !== "edit") return null;
  return (
    <CreateTaskDrawer
      drawer={drawer}
      projectId=""
      contentId=""
      projectName=""
      contentName=""
      allowedTypes={allowed ? ["post"] : []}
      returnFocusId={NEW_POST_ID}
      pageLabel="Post Management"
      fixedType="post"
    />
  );
}
