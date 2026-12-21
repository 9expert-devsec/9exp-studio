import { Suspense } from "react";
import { notFound } from "next/navigation";
import ContentToolbar from "@/components/projects/ContentToolbar";
import { ContentCard, NoContent, NoContentMatches } from "@/components/projects/ContentViews";
import SortableBoard from "@/components/projects/SortableBoard";
import { ContentListSkeleton } from "@/components/projects/Skeletons";
import TaskDetailPanel from "@/components/tasks/TaskDetailPanel";
import Fab from "@/components/ui/Fab";
import { contentFiltersQuery, parseContentFilters } from "@/lib/projects/filters";
import { loadContentList, loadProjectContext } from "@/lib/projects/queries";

export const metadata = {
  title: "Project · 9Expert Studio",
};

// Content tab (the default tab of a project). ?q= and ?status= are parsed from
// searchParams on every render; params/searchParams/session read inside <Suspense>.
export default function ProjectContentPage({ params, searchParams }) {
  return (
    <Suspense fallback={<ContentListSkeleton />}>
      <ContentTab params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function ContentTab({ params, searchParams }) {
  const { id } = await params;
  const ctx = await loadProjectContext(id);
  if (!ctx) notFound();

  // ?task= is the Task Detail panel's own state (TaskDetailPanel reads it on the
  // client and loads the data itself); this server render ignores it, so no link
  // rendered here ever carries a stale ?task=.
  const filters = { ...parseContentFilters(await searchParams), task: "" };
  const { total, items: loaded, canAdd, canAddTask, canReorder, reorderBlocked } = await loadContentList(ctx, filters);
  const href = `/projects/${ctx.project._id}`;
  const addHref = canAdd ? `${href}/content/new` : null;

  // Task cards open the panel (TaskOpenLink); the href (new tab) keeps the filters.
  const taskHref = (taskId) => `${href}${contentFiltersQuery({ ...filters, task: taskId })}`;
  const items = loaded.map((c) => ({
    ...c,
    stats: { ...c.stats, recentTasks: c.stats.recentTasks.map((t) => ({ ...t, openHref: taskHref(t.id) })) },
  }));

  return (
    <section aria-labelledby="content-heading" className="flex flex-col gap-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <h2 id="content-heading" className="text-h2 text-fg lg:text-xl">Content</h2>
            <span className="rounded-full bg-track px-2.5 py-0.5 text-xs font-medium text-fg-muted">
              {items.length} {items.length === 1 ? "content" : "contents"}
            </span>
          </div>
          <p className="mt-1 text-sm text-fg-muted">Manage briefs and tasks for each deliverable.</p>
        </div>
        <ContentToolbar basePath={href} filters={filters} addHref={addHref} />
      </div>

      {total === 0 ? (
        <NoContent addHref={addHref} />
      ) : items.length === 0 ? (
        <NoContentMatches clearHref={href} />
      ) : (
        // Drag to reorder the content cards (manual order; numbers never change).
        <SortableBoard
          kind="content"
          layout="list"
          label="Content"
          projectId={ctx.project._id.toString()}
          // Round 87: below lg the first card starts open, the rest folded; touch drags only from a card header.
          items={items.map((c, i) => ({ id: c.id, node: <ContentCard content={c} canAddTask={canAddTask} defaultOpen={i === 0} /> }))}
          touchHandle
          canReorder={canReorder}
          blockedReason={reorderBlocked ? "Clear filters to reorder" : null}
        />
      )}

      <TaskDetailPanel />
      {addHref && <Fab href={addHref} label="Add Content" />}
    </section>
  );
}
