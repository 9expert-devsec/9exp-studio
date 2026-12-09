// Project list views: featured card, small card, and the list table. No hooks
// (server-rendered); the ⋯ menu is a client island.
//
// Card links: one full-cover <Link> per card, with the content above it set to
// pointer-events-none and the ⋯ menu re-enabled, so the menu never navigates and
// there are no nested interactive elements inside the <a>.

import Link from "next/link";
import Avatar from "@/components/ui/Avatar";
import { cardClass } from "@/components/ui/Card";
import { statusInfo } from "@/lib/projects/status";
import ProjectMenu from "./ProjectMenu";
import { AvatarStack, ProgressBar, ProjectIconTile, StatusChip, StatusDot, metaLine } from "./ProjectBits";

const dimmed = (p) => (p.status === "cancelled" ? "opacity-70" : "");

// Round 54: the /projects page and its loading skeleton share these, so the
// skeleton can never drift from the real layout again.
/** Page wrapper (w-full: never shrink to its content inside a flex parent). Round 87: FAB space below lg. */
export const PROJECTS_PAGE = "mx-auto flex w-full max-w-7xl flex-col gap-6 max-lg:pb-24";
/** The two featured (pinned) cards. Round 87: below lg a horizontal swipe row (~85% cards). */
export const FEATURED_GRID =
  "no-scrollbar grid gap-4 lg:grid-cols-2 max-lg:-mx-4 max-lg:flex max-lg:snap-x max-lg:snap-mandatory max-lg:overflow-x-auto max-lg:px-4 md:max-lg:-mx-[26px] md:max-lg:px-[26px]";

/** "Pornchon Thongdee" → "Pornchon T." (mobile owner line). */
export const shortName = (name = "") => {
  const parts = String(name).trim().split(/\s+/);
  return parts.length > 1 ? `${parts[0]} ${parts.at(-1)[0]}.` : parts[0] ?? "";
};
/** The "All Projects" card grid. */
export const CARD_GRID = "grid gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4";

function CardLink({ project, radius }) {
  return (
    <Link
      href={project.href}
      aria-label={`Open ${project.name}`}
      className={`absolute inset-0 ${radius} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500`}
    />
  );
}

export function FeaturedCard({ project }) {
  return (
    <article className={`${cardClass({ padded: false })} relative flex flex-col gap-4 p-4 transition-colors hover:border-brand-500/40 has-[[aria-expanded=true]]:z-20 max-lg:w-[85%] max-lg:shrink-0 max-lg:snap-start lg:gap-5 lg:p-5 ${dimmed(project)}`}>
      <CardLink project={project} radius="rounded-[24px]" />

      <div className="pointer-events-none relative flex gap-4">
        <ProjectIconTile icon={project.icon} size="lg" className="max-lg:size-14! max-lg:rounded-[16px]!" />
        <div className="min-w-0 flex-1 pt-1">
          <p className="text-xs text-fg-muted">{metaLine(project)}</p>
          <h3 className="mt-1 truncate text-lg font-bold leading-tight text-fg lg:text-[22px]">{project.name}</h3>
          <p className="mt-1.5 line-clamp-2 text-sm text-fg-muted">{project.description || "No description"}</p>
        </div>
        <div className="flex shrink-0 items-start gap-2">
          <ProjectMenu project={project} className="pointer-events-auto" />
        </div>
      </div>

      {/* Round 87: below lg = progress on top, then avatars · owner (short name). */}
      <div className="pointer-events-none relative grid grid-cols-2 gap-4 rounded-[16px] bg-card-inset p-4 lg:grid-cols-3">
        <div className="col-span-2 min-w-0 lg:col-span-1">
          <div className="flex items-center justify-between gap-2 text-xs">
            {/* Round 53: the status dot sits in front of "Project progress" (was top-right).
                pointer-events-auto so its tooltip shows (the panel above the card link is inert). */}
            <span className="flex items-center gap-1.5 text-fg-muted">
              <span role="img" aria-label={`Status: ${statusInfo(project.status).label}`} title={statusInfo(project.status).label} className="pointer-events-auto inline-flex">
                <StatusDot status={project.status} />
              </span>
              Project progress
            </span>
            <span className="font-semibold text-accent-fg">{project.progress}%</span>
          </div>
          <ProgressBar value={project.progress} className="mt-2.5" />
        </div>
        <div className="min-w-0">
          <p className="mb-1.5 text-xs text-fg-muted max-lg:sr-only">Team</p>
          <AvatarStack people={project.team} />
        </div>
        <div className="min-w-0 max-lg:flex max-lg:items-center max-lg:justify-end">
          <p className="mb-1.5 text-xs text-fg-muted max-lg:sr-only">Project owner</p>
          <div className="flex min-w-0 items-center gap-2">
            <Avatar name={project.owner.name} url={project.owner.avatarUrl} size={24} />
            <span className="truncate text-sm font-medium text-fg lg:hidden">{shortName(project.owner.name)}</span>
            <span className="truncate text-sm font-medium text-fg max-lg:hidden">{project.owner.name}</span>
          </div>
        </div>
      </div>
    </article>
  );
}

export function ProjectCard({ project }) {
  return (
    <article className={`${cardClass({ size: "sm", padded: false })} relative flex flex-col gap-4 p-4 transition-colors hover:border-brand-500/40 has-[[aria-expanded=true]]:z-20 ${dimmed(project)}`}>
      <CardLink project={project} radius="rounded-[18px]" />

      <div className="pointer-events-none relative flex items-center gap-3">
        <ProjectIconTile icon={project.icon} size="sm" />
        <div className="min-w-0">
          <p className="text-[11px] text-fg-muted">{metaLine(project)}</p>
          <h3 className="truncate text-sm font-bold text-fg">{project.name}</h3>
        </div>
      </div>

      <div className="pointer-events-none relative flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-xs text-fg-muted">
          <StatusDot status={project.status} />
          {statusInfo(project.status).label}
        </span>
        <ProjectMenu project={project} className="pointer-events-auto" />
      </div>

      <div className="pointer-events-none relative flex items-end justify-between gap-4">
        <div className="min-w-0 flex-1">
          <p className="mb-2 text-[11px] text-fg-muted">Project progress</p>
          <ProgressBar value={project.progress} />
        </div>
        <div className="shrink-0">
          <p className="mb-1.5 text-[11px] text-fg-muted">Team</p>
          <AvatarStack people={project.team} />
        </div>
      </div>
    </article>
  );
}

const th = "px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-fg-muted";
const td = "px-4 py-3 align-middle text-sm";

export function ProjectsTable({ projects }) {
  return (
    <div className={`${cardClass({ padded: false })} overflow-x-auto`}>
      <table className="w-full min-w-[880px]">
        <thead className="border-b border-line">
          <tr>
            <th scope="col" className={th}>Project</th>
            <th scope="col" className={th}>Status</th>
            <th scope="col" className={th}>Progress</th>
            <th scope="col" className={th}>Team</th>
            <th scope="col" className={th}>Owner</th>
            <th scope="col" className={th}>Dates</th>
            <th scope="col" className={`${th} text-right`}>
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line-subtle">
          {projects.map((p) => (
            <tr key={p.id} className={dimmed(p)}>
              <td className={td}>
                <Link
                  href={p.href}
                  className="flex min-w-0 items-center gap-3 rounded-[12px] font-semibold text-fg hover:text-accent-fg focus-visible:outline-2 focus-visible:outline-brand-500"
                >
                  <ProjectIconTile icon={p.icon} size="sm" />
                  <span className="truncate">{p.name}</span>
                </Link>
              </td>
              <td className={td}>
                <StatusChip status={p.status} />
              </td>
              <td className={td}>
                <div className="flex w-32 items-center gap-2">
                  <ProgressBar value={p.progress} />
                  <span className="text-xs font-semibold text-accent-fg">{p.progress}%</span>
                </div>
              </td>
              <td className={td}>
                <AvatarStack people={p.team} />
              </td>
              <td className={td}>
                <div className="flex items-center gap-2">
                  <Avatar name={p.owner.name} url={p.owner.avatarUrl} size={24} />
                  <span className="truncate text-fg">{p.owner.name}</span>
                </div>
              </td>
              <td className={`${td} whitespace-nowrap text-fg-muted`}>{p.datesLabel || "—"}</td>
              <td className={`${td} text-right`}>
                <ProjectMenu project={p} className="inline-block" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ── Round 87: mobile / tablet (< lg, Figma 579:591 grid / 579:897 list) ─────────

/** Compact card (All Projects, grid view): tile · meta · name · ⋯ ; status · bar · avatars. */
export function MobileProjectCard({ project }) {
  return (
    <article className={`${cardClass({ size: "sm", padded: false })} relative flex flex-col gap-3 p-3.5 has-[[aria-expanded=true]]:z-20 ${dimmed(project)}`}>
      <CardLink project={project} radius="rounded-[18px]" />
      <div className="pointer-events-none relative flex items-center gap-3">
        <ProjectIconTile icon={project.icon} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-meta text-fg-muted">{metaLine(project)}</p>
          <h3 className="truncate text-h3 text-fg">{project.name}</h3>
        </div>
        <ProjectMenu project={project} className="pointer-events-auto" />
      </div>
      <div className="pointer-events-none relative flex items-center gap-3">
        <StatusChip status={project.status} />
        <ProgressBar value={project.progress} className="min-w-0 flex-1" />
        <AvatarStack people={project.team} />
      </div>
    </article>
  );
}

/** List view: one bordered list; row = tile · name / owner · status, then bar % · avatars · ⋯. */
export function MobileProjectList({ projects }) {
  return (
    <ul className={`${cardClass({ size: "sm", padded: false })} divide-y divide-line-subtle overflow-hidden`}>
      {projects.map((p) => {
        const s = statusInfo(p.status);
        return (
          <li key={p.id} className={`relative flex flex-col gap-2.5 px-3.5 py-3 has-[[aria-expanded=true]]:z-20 ${dimmed(p)}`}>
            <Link href={p.href} aria-label={`Open ${p.name}`} className="absolute inset-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-500" />
            <div className="pointer-events-none relative flex items-center gap-3">
              <ProjectIconTile icon={p.icon} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-fg">{p.name}</p>
                <p className="truncate text-meta text-fg-muted">{p.owner.name}</p>
              </div>
              <StatusChip status={p.status} />
            </div>
            <div className="pointer-events-none relative flex items-center gap-3">
              <ProgressBar value={p.progress} className="min-w-0 flex-1" />
              <span className={`w-9 shrink-0 text-right text-meta font-semibold tabular-nums ${s.text ?? "text-accent-fg"}`}>{p.progress}%</span>
              <AvatarStack people={p.team} />
              <ProjectMenu project={p} className="pointer-events-auto" />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
