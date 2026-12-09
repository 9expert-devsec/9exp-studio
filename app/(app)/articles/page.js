import { LiveRefresh } from "@/components/live/useLiveRefresh";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import CreateTaskDrawer from "@/components/projects/CreateTaskDrawer";
import PinnedShellGuard from "@/components/shell/PinnedShellGuard";
import { ArticleManagementSkeleton, ArticleTable, ArticleToolbar, NEW_ARTICLE_ID, NewArticleButton } from "@/components/tasks/ArticleManagement";
import TaskDetailPanel from "@/components/tasks/TaskDetailPanel";
import PageHeader from "@/components/ui/PageHeader";
import { STANDALONE_PROJECT, canCreateTask, getProjectViewer } from "@/lib/projects/access";
import { parseTaskFilters } from "@/lib/projects/filters";
import { loadManagementDrawer } from "@/lib/projects/queries";
import { parseArticleFilters } from "@/lib/tasks/articleFilters";
import { loadArticleManagement } from "@/lib/tasks/articles";

export const metadata = {
  title: "Article Management · 9Expert Studio",
};

// Article Management (round 63, Figma 456:2095) at /articles: every Article —
// in projects (the All Tasks visibility rule) and standalone (everyone). Table
// only, grouped by status. "+ สร้างบทความ" opens the Create drawer standalone by
// default (?newTask=1; the สังกัด card may attach it to a project + content);
// Edit of a STANDALONE article opens here too (?editTask=<id>). A row opens the
// Task Detail panel on this page (?task=<id>).
//
// Pinned shell (rounds 52 / 62.1): header + toolbar never scroll; the table card
// fills the rest and scrolls inside itself. Filters live in the URL
// (lib/tasks/articleFilters.js); the panel mounts before the drawer so an Edit
// opened from it stacks on top.
export default function ArticlesPage({ searchParams }) {
  return (
    <div data-pinned-shell data-pinned-root className="mx-auto flex w-full max-w-7xl flex-col gap-5 max-lg:pb-24 lg:min-h-0 lg:flex-1">
      <PinnedShellGuard />
      <div className="shrink-0">
        <PageHeader
          title="Article Management"
          actions={
            <Suspense fallback={null}>
              <CreateButton />
            </Suspense>
          }
        >
          <p className="-mt-1 text-sm text-fg-muted">บทความทั้งหมด ทั้งที่อยู่ในโปรเจกต์และไม่สังกัดโปรเจกต์</p>
        </PageHeader>
      </div>
      <Suspense fallback={null}>
        <TaskDetailPanel />
        {/* Round 75: other people's changes show up within ~12 s (components/live). */}
        <LiveRefresh scope="global" />
      </Suspense>
      <Suspense fallback={<ArticleManagementSkeleton />}>
        <ArticlesData searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

/** The header button, only for a viewer whose role can do Article. */
async function CreateButton() {
  const viewer = await getProjectViewer();
  if (!viewer || !(await canCreateTask(viewer, STANDALONE_PROJECT, "article"))) return null;
  return <NewArticleButton />;
}

async function ArticlesData({ searchParams }) {
  const viewer = await getProjectViewer();
  if (!viewer) redirect("/login");
  const sp = await searchParams;
  const tf = parseTaskFilters(sp);
  const [data, drawer, allowed] = await Promise.all([
    loadArticleManagement(viewer, parseArticleFilters(sp)),
    tf.newTask || tf.editTask ? loadManagementDrawer(viewer, "article", tf) : null,
    canCreateTask(viewer, STANDALONE_PROJECT, "article"),
  ]);
  return (
    <>
      <div className="shrink-0">
        <ArticleToolbar options={data.options} />
      </div>
      <ArticleTable data={data} />
      {(allowed || drawer?.mode === "edit") && (
        <CreateTaskDrawer
          drawer={drawer}
          projectId=""
          contentId=""
          projectName=""
          contentName=""
          allowedTypes={allowed ? ["article"] : []}
          returnFocusId={NEW_ARTICLE_ID}
          pageLabel="Article Management"
          fixedType="article"
        />
      )}
    </>
  );
}
