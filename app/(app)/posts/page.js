import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Megaphone } from "lucide-react";
import CreateTaskDrawer from "@/components/projects/CreateTaskDrawer";
import { NewTaskButton } from "@/components/tasks/ArticleManagement";
import TaskDetailPanel from "@/components/tasks/TaskDetailPanel";
import PageHeader from "@/components/ui/PageHeader";
import { STANDALONE_PROJECT, canCreateTask, getProjectViewer } from "@/lib/projects/access";
import { parseTaskFilters } from "@/lib/projects/filters";
import { loadManagementDrawer } from "@/lib/projects/queries";

export const metadata = {
  title: "Post Management · 9Expert Studio",
};

const NEW_POST_ID = "new-post-button";

// Post Management (round 63): a PLACEHOLDER at /posts — the title and
// "+ สร้างโพสต์", which opens the Post Create drawer standalone by default
// (?newTask=1; the สังกัด card may attach it to a project + content). Edit of a
// standalone post opens here too (?editTask=<id>), and the Task Detail panel
// (?task=<id>). The page body (calendar, table, stats) is the next round.
export default function PostsPage({ searchParams }) {
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-5">
      <PageHeader
        title="Post Management"
        actions={
          <Suspense fallback={null}>
            <CreateButton />
          </Suspense>
        }
      >
        <p className="-mt-1 text-sm text-fg-muted">โพสต์ทั้งหมด ทั้งที่อยู่ในโปรเจกต์และไม่สังกัดโปรเจกต์</p>
      </PageHeader>
      <div className="flex flex-col items-center gap-3 rounded-[16px] border border-dashed border-line px-6 py-16 text-center">
        <Megaphone className="size-8 text-fg-muted" aria-hidden="true" />
        <p className="text-base font-semibold text-fg">หน้ารวมโพสต์กำลังจะมาเร็ว ๆ นี้</p>
        <p className="max-w-md text-sm text-fg-muted">ตอนนี้สร้างโพสต์แบบไม่สังกัดโปรเจกต์ได้จากปุ่ม “สร้างโพสต์” ด้านบน และดูโพสต์ทั้งหมดได้ที่ All Tasks</p>
      </div>
      <Suspense fallback={null}>
        <TaskDetailPanel />
      </Suspense>
      <Suspense fallback={null}>
        <PostDrawer searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function CreateButton() {
  const viewer = await getProjectViewer();
  if (!viewer || !(await canCreateTask(viewer, STANDALONE_PROJECT, "post"))) return null;
  return <NewTaskButton id={NEW_POST_ID} label="สร้างโพสต์" />;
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
