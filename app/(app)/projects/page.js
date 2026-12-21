import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Archive, FolderKanban, Plus } from "lucide-react";
import { ArchiveBanner } from "@/components/archive/ArchiveBits";
import ProjectsToolbar from "@/components/projects/ProjectsToolbar";
import PinnedCarousel from "@/components/projects/PinnedCarousel";
import { PINNED_ITEM, PINNED_ROW } from "@/components/projects/pinnedRowStyles";
import { CARD_GRID, FeaturedCard, MobileProjectCard, MobileProjectList, PROJECTS_PAGE, ProjectCard, ProjectsTable } from "@/components/projects/ProjectViews";
import Fab from "@/components/ui/Fab";
import { buttonClass } from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import PageHeader from "@/components/ui/PageHeader";
import { getProjectViewer } from "@/lib/projects/access";
import { parseProjectFilters, projectFiltersQuery } from "@/lib/projects/filters";
import { loadProjectsView } from "@/lib/projects/queries";

export const metadata = {
  title: "Projects · 9Expert Studio",
};

// Top-level menu page: no breadcrumb. searchParams and the session are request-time
// data, so both are read inside <Suspense> (cacheComponents; no `dynamic` export).
export default function ProjectsPage({ searchParams }) {
  return (
    <div className={PROJECTS_PAGE}>
      <PageHeader
        title="Projects"
        inlineActions
        actions={
          <Suspense fallback={<ToolbarFallback />}>
            <ProjectsToolbar />
          </Suspense>
        }
      />
      <Suspense fallback={<ListSkeleton />}>
        <ProjectsData searchParams={searchParams} />
      </Suspense>
      {/* Round 87: the mobile "+ Create Project" (any signed-in user may create, as on desktop). */}
      <Fab href="/projects/new" label="Create Project" />
    </div>
  );
}

async function ProjectsData({ searchParams }) {
  const viewer = await getProjectViewer();
  if (!viewer) redirect("/login");

  const filters = parseProjectFilters(await searchParams);
  const { total, projects, featured, pinOrder, groups } = await loadProjectsView(viewer, filters);

  // Round 97: the Archive tab — archive projects only, grouped by year or type; read-only.
  if (filters.archive) return <ArchiveProjects total={total} groups={groups} view={filters.view} />;

  if (total === 0) {
    return (
      <Card className="flex flex-col items-center gap-3 py-16 text-center">
        <span className="flex size-12 items-center justify-center rounded-[18px] bg-accent-soft text-brand-500">
          <FolderKanban className="size-6" aria-hidden="true" />
        </span>
        <h2 className="text-lg text-fg">No projects yet</h2>
        <Link href="/projects/new" className={buttonClass("primary")}>
          <Plus className="size-4" aria-hidden="true" />
          Create project
        </Link>
      </Card>
    );
  }

  return (
    <>
      {/* Round 87: the H1's meta line below lg ("5 projects"). */}
      <p className="-mt-5 text-meta text-fg-muted lg:hidden">
        {total} {total === 1 ? "project" : "projects"}
      </p>
      {filters.view === "grid" && featured.length > 0 && (
        <section aria-label="Featured projects" aria-labelledby="pinned-projects" className="flex flex-col gap-3">
          <h2 id="pinned-projects" className="text-h2 text-fg lg:hidden">ปักหมุด</h2>
          <PinnedCarousel
            items={featured.map((p) => ({ id: p.id, node: <FeaturedCard project={p} /> }))}
            pinOrder={pinOrder}
            // Only real pins have an order: a filler card in the row turns dragging off.
            canReorder={featured.length > 1 && featured.every((p) => p.pinned)}
          />
        </section>
      )}

      <section aria-labelledby="all-projects" className="flex flex-col gap-4">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="all-projects" className="text-h2 text-fg">All Projects</h2>
          <p className="text-sm text-fg-muted">
            {projects.length} {projects.length === 1 ? "project" : "projects"}
          </p>
        </div>

        {projects.length === 0 ? (
          <Card className="flex flex-col items-center gap-3 py-12 text-center">
            <p className="text-sm text-fg-muted">No projects match these filters</p>
            <Link
              href={`/projects${projectFiltersQuery({ view: filters.view, statuses: [] })}`}
              className={buttonClass("secondary")}
            >
              Clear filters
            </Link>
          </Card>
        ) : filters.view === "list" ? (
          <>
            <div className="lg:hidden">
              <MobileProjectList projects={projects} />
            </div>
            <div className="max-lg:hidden">
              <ProjectsTable projects={projects} />
            </div>
          </>
        ) : (
          <>
            <div className="flex flex-col gap-3 lg:hidden">
              {projects.map((p) => (
                <MobileProjectCard key={p.id} project={p} />
              ))}
            </div>
            <div className={`${CARD_GRID} max-lg:hidden`}>
              {projects.map((p) => (
                <ProjectCard key={p.id} project={p} />
              ))}
            </div>
          </>
        )}

        <p className="text-sm text-fg-muted">
          Showing {projects.length} of {total} {total === 1 ? "project" : "projects"}
        </p>
      </section>
    </>
  );
}

function ArchiveProjects({ total, groups, view }) {
  if (total === 0) {
    return (
      <Card className="flex flex-col items-center gap-3 py-16 text-center">
        <span className="flex size-12 items-center justify-center rounded-[18px] bg-accent-soft text-brand-500">
          <Archive className="size-6" aria-hidden="true" />
        </span>
        <h2 className="text-lg text-fg">ยังไม่มีข้อมูล Archive</h2>
        <p className="text-sm text-fg-muted">ข้อมูลเก่าจาก AppSheet จะแสดงที่นี่หลังนำเข้า</p>
      </Card>
    );
  }
  return (
    <>
      <ArchiveBanner />
      {groups.map((g) => (
        <section key={g.key} aria-labelledby={`archive-${g.key}`} className="flex flex-col gap-4">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id={`archive-${g.key}`} className="text-h2 text-fg">{g.label}</h2>
            <p className="text-sm text-fg-muted">
              {g.projects.length} {g.projects.length === 1 ? "project" : "projects"}
            </p>
          </div>
          {view === "list" ? (
            <>
              <div className="lg:hidden">
                <MobileProjectList projects={g.projects} />
              </div>
              <div className="max-lg:hidden">
                <ProjectsTable projects={g.projects} />
              </div>
            </>
          ) : (
            <>
              <div className="flex flex-col gap-3 lg:hidden">
                {g.projects.map((p) => (
                  <MobileProjectCard key={p.id} project={p} />
                ))}
              </div>
              <div className={`${CARD_GRID} max-lg:hidden`}>
                {g.projects.map((p) => (
                  <ProjectCard key={p.id} project={p} />
                ))}
              </div>
            </>
          )}
        </section>
      ))}
    </>
  );
}

function ToolbarFallback() {
  return <div className="h-[33px] w-72 animate-pulse rounded-full bg-track" aria-hidden="true" />;
}

/**
 * Mirrors the loaded grid view (round 54): the SAME featured row / card grid as the
 * page, two ~295px featured cards, the "All Projects" heading row, and 8 ~225px
 * cards. It renders inside the page wrapper (PROJECTS_PAGE), so widths match.
 */
function ListSkeleton() {
  return (
    <>
      <div className={`${PINNED_ROW} animate-pulse`} aria-hidden="true">
        {[0, 1].map((i) => (
          <span key={i} className={`${PINNED_ITEM} block h-[295px] rounded-[24px] bg-track`} />
        ))}
      </div>
      <div className="flex animate-pulse flex-col gap-4" aria-hidden="true">
        <div className="flex items-baseline justify-between gap-3">
          <span className="block h-6 w-32 rounded bg-track" />
          <span className="block h-4 w-20 rounded bg-track" />
        </div>
        <div className={CARD_GRID}>
          {Array.from({ length: 8 }, (_, i) => (
            <span key={i} className="block h-[225px] rounded-[18px] bg-track" />
          ))}
        </div>
      </div>
    </>
  );
}
