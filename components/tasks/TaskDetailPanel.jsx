"use client";

// Task Detail panel (Figma 172:368) — a wide slide-over opened by ?task=<id> on the
// project Content tab and the Content detail page. The task id lives ONLY in the
// URL; the host below reads it with useSearchParams and loads the data itself
// (round 35: no page re-render per open/close — see the host's comment).
//
// Read-only mode (`panel.readOnly`, round 34; round 76.1: ANY task of a project
// the viewer isn't a member of — e.g. opened from the Dashboard) — no ⋯ menu /
// Edit / status dropdown / Work Plan or review writes, Project + Content as plain
// text, a quiet "ดูอย่างเดียว" note; copy buttons still work. The server decides
// (lib/projects/access.js taskReadAccess); the write actions re-check anyway.
//
// Left column: type + ID chips, title, description, the info rows that apply to
// the task's type. Right column: Status & Progress (stepper, current status with
// an inline change, Post asset status, progress) and the tabs — Activity · Work
// Plan · Reviews (round 46: Reviews for Clip / Graphic; round 47: Work Plan, every
// type — components/tasks/WorkPlanTab.jsx; round 53: the Comments tab was removed).
// Round 53 (lg+): the left card is its own scroll container (themed app-scrollbar
// inside its border); stacked below lg, the panel body scrolls as a whole.
// Clip (round 45, Figma 341:*): its own left column (ClipInfoColumn, with the
// Related Production card) and, under the 5-step stepper, the Current Status
// card with ONE primary action (lib/tasks/clipFlow.js clipPrimaryAction).
// Each column scrolls on its own (≥ lg); below that the body scrolls as one.

import { ArchiveBanner, LegacyBadge } from "@/components/archive/ArchiveBits";
import useLiveRefresh from "@/components/live/useLiveRefresh";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  ArrowRightLeft,
  BarChart3,
  Camera,
  CalendarClock,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  CircleCheck,
  Clapperboard,
  Clock,
  Hourglass,
  ExternalLink,
  Eye,
  FileText,
  Filter,
  FolderKanban,
  FolderOpen,
  HardDrive,
  Hash,
  Images,
  Layers,
  Lightbulb,
  Link2,
  MapPin,
  ListChecks,
  Loader2,
  Lock,
  Mic,
  MonitorSmartphone,
  PauseCircle,
  Pencil,
  PlayCircle,
  Plus,
  RefreshCw,
  Send,
  Shapes,
  Target,
  Timer,
  TriangleAlert,
  UserCheck,
  UserRound,
  Video,
  X,
  XCircle,
} from "lucide-react";
import { changeTaskStatusAction, loadTaskActivityAction, loadTaskPanelAction } from "@/app/(app)/projects/task-actions";
import StatusMoveForm from "@/components/tasks/StatusMoveForm";
import ReviewDialog from "@/components/tasks/ReviewDialog";
import ReviewsTab from "@/components/tasks/ReviewsTab";
import WorkPlanTab from "@/components/tasks/WorkPlanTab";
import BriefRefTab from "@/components/tasks/BriefRefTab";
import { CopyIconButton, CopyTextButton } from "@/components/ui/CopyButton";
import TypeStatusCard, { ShootDialog } from "@/components/tasks/TypeStatusCard";
import Modal from "@/components/ui/Modal";
import {
  getCachedPanel,
  invalidateTaskPanel,
  panelCacheVersion,
  setCachedPanel,
  subscribePanelCache,
} from "@/components/tasks/panelCache";
import TaskOpenLink, { closeTaskPanel } from "@/components/tasks/TaskOpenLink";
import { createLatestGuard, taskPanelUrl, validTaskId, withSearchParams } from "@/lib/tasks/panelUrl";
import { MANAGEMENT_PAGES } from "@/lib/tasks/standalone";
import { TaskMenu } from "@/components/projects/ProjectMenu";
import TypeCapsule from "@/components/tasks/TypeCapsule";
import { StatusChip } from "@/components/projects/ProjectBits";
import AssetStatusChip from "@/components/tasks/AssetStatusChip";
import MsdbIcon from "@/components/tasks/MsdbIcon";
import PlatformIcon from "@/components/tasks/PlatformIcon";
import { AssetRow } from "@/components/tasks/RelatedAssetsCard";
import { RelatedBadge } from "@/components/tasks/RelatedPicker";
import Avatar from "@/components/ui/Avatar";
import { buttonClass } from "@/components/ui/Button";
import Drawer, { useDrawerClose } from "@/components/ui/Drawer";
import { toast } from "@/components/ui/Toast";
import { getTaskType } from "@/lib/tasks/types";
import { tagsText } from "@/lib/tasks/postWording";
import LightboxImage from "@/components/ui/LightboxImage";
import { useIsMobile } from "@/components/ui/useMediaQuery";
import { ActionButton } from "@/components/tasks/TypeStatusCard";
import { statusInfo as groupInfo } from "@/lib/projects/status";

const TITLE_ID = "task-detail-title";

/**
 * The panel host (one per page). Open state = `?task=` in the URL, read with
 * useSearchParams and nothing else (no local "isOpen"). Opening pushes the URL
 * (TaskOpenLink / openTaskPanel); every close (×, Escape, backdrop, after delete)
 * replaces it without `task` (closeTaskPanel); Back pops the push. Both use the
 * native History API, so the page itself is never re-rendered for the panel.
 *
 * Data: loadTaskPanelAction(id) on the client, keyed by id. Cached in memory
 * (panelCache.js): a cached task shows at once and refreshes in the background;
 * an uncached one shows the skeleton. Only the latest request may set state
 * (createLatestGuard), so a slow answer for a previous id is dropped. Writes call
 * invalidateTaskPanel() → the open panel refetches.
 */
export default function TaskDetailPanel() {
  const raw = useSearchParams().get("task");
  const open = raw != null;
  const taskId = validTaskId(raw);
  const version = useSyncExternalStore(subscribePanelCache, panelCacheVersion, () => 0);
  // Round 75: someone else changing this task (status, edit, review…) refreshes the open
  // panel and the page under it within ~12 s (components/live/useLiveRefresh.js).
  useLiveRefresh(taskId ? `task:${taskId}` : null);
  const [guard] = useState(createLatestGuard);
  const [result, setResult] = useState({ id: "", panel: null, error: false });

  // (Re)load on open, on a switch to another id, and after an invalidation
  // (`version`). The cached copy keeps showing meanwhile.
  useEffect(() => {
    if (!taskId) return;
    const token = guard.begin();
    loadTaskPanelAction(taskId)
      .then((res) => {
        if (!guard.isCurrent(token)) return; // stale: the panel moved on / closed
        if (!res?.ok) {
          setResult({ id: taskId, panel: null, error: true });
          return;
        }
        setCachedPanel(taskId, res.panel);
        setResult({ id: taskId, panel: res.panel, error: false });
      })
      .catch(() => {
        if (guard.isCurrent(token)) setResult({ id: taskId, panel: null, error: true });
      });
    return guard.cancel;
  }, [taskId, version, guard]);

  // What to show for the CURRENT id only: its latest answer, else its cached copy,
  // else the skeleton. A result for another id is never shown.
  const fresh = result.id === taskId && !result.error ? { panel: result.panel } : null;
  const shown = taskId ? (fresh ?? getCachedPanel(taskId)) : { panel: null };
  const panel = shown?.panel ?? null;
  // Round 88: below lg a loaded task brings its own compact header (MobileTaskDetail).
  const mobile = useIsMobile();
  let body;
  if (shown) body = panel ? <PanelBody key={panel.id} panel={panel} /> : <NotFound />;
  else if (result.id === taskId && result.error) body = <NotFound failed />;
  else body = <PanelSkeleton />;

  // Swapped to another task (a Related Asset row): the clicked row is gone, so
  // put focus back on the (stable) close button instead of losing it.
  const closeRef = useRef(null);
  useEffect(() => {
    if (taskId) closeRef.current?.focus({ preventScroll: true });
  }, [taskId]);

  return (
    <Drawer open={open} size="wide" closeOnBackdrop labelledBy={TITLE_ID} onClose={closeTaskPanel}>
      {/* The header stays mounted across skeleton → data → another task, so the
          close button (initial focus) never loses focus. */}
      {!(mobile && panel) && <Header closeRef={closeRef}>{panel && <HeaderActions key={panel.id} panel={panel} />}</Header>}
      {body}
    </Drawer>
  );
}

/** Instant placeholder while an uncached task loads: the two columns. */
function PanelSkeleton() {
  const bar = "animate-pulse rounded-full bg-track";
  return (
    <>
      <div
        aria-busy="true"
        aria-label="Loading task"
        className="min-h-0 flex-1 overflow-hidden bg-card-inset/40 p-3 sm:p-4 lg:grid lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-4"
      >
        <div className="flex flex-col gap-4 rounded-[16px] border border-line bg-card p-4 sm:p-5">
          <div className="flex gap-2">
            <span className={`h-6 w-20 ${bar}`} />
            <span className={`h-6 w-24 ${bar}`} />
          </div>
          <span className={`h-7 w-3/4 ${bar}`} />
          <span className={`h-4 w-full ${bar}`} />
          <span className={`h-4 w-2/3 ${bar}`} />
          <div className="mt-2 flex flex-col gap-3">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <span key={i} className={`h-5 w-full ${bar}`} />
            ))}
          </div>
        </div>
        <div className="mt-3 flex flex-col gap-3 lg:mt-0">
          <div className="flex flex-col gap-4 rounded-[16px] border border-line bg-card p-4 sm:p-5">
            <span className={`h-6 w-40 ${bar}`} />
            <span className={`h-10 w-full ${bar}`} />
            <div className="grid gap-3 sm:grid-cols-2">
              <span className="h-20 animate-pulse rounded-[14px] bg-card-inset" />
              <span className="h-20 animate-pulse rounded-[14px] bg-card-inset" />
            </div>
          </div>
          <div className="flex flex-col gap-3 rounded-[16px] border border-line bg-card p-4 sm:p-5">
            <span className={`h-8 w-full ${bar}`} />
            {[0, 1, 2].map((i) => (
              <span key={i} className={`h-12 w-full ${bar}`} />
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

function Header({ closeRef, children }) {
  const close = useDrawerClose();
  return (
    <header className="flex shrink-0 items-center gap-3 border-b border-line px-4 py-3 sm:px-6 sm:py-4">
      <button
        ref={closeRef}
        type="button"
        onClick={close}
        aria-label="Close task detail"
        data-autofocus
        className="flex size-10 shrink-0 items-center justify-center rounded-[12px] border border-line text-fg-muted transition-colors hover:bg-card-inset hover:text-fg focus-visible:outline-2 focus-visible:outline-brand-500"
      >
        <X className="size-5" aria-hidden="true" />
      </button>
      <h2 id={TITLE_ID} className="min-w-0 flex-1 truncate text-xl font-bold text-fg sm:text-2xl">
        Task Detail
      </h2>
      {children}
    </header>
  );
}

function NotFound({ failed = false }) {
  const close = useDrawerClose();
  return (
    <>
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
        <ListChecks className="size-8 text-fg-muted" aria-hidden="true" />
        <p className="text-lg font-semibold text-fg">{failed ? "Couldn't load this task" : "Task not found"}</p>
        <p className="max-w-sm text-sm text-fg-muted">
          {failed ? "Check your connection, then close and open it again." : "It may have been deleted, or you don't have access to its project."}
        </p>
        <button type="button" onClick={close} className={buttonClass("secondary")}>
          Close
        </button>
      </div>
    </>
  );
}

/**
 * Round 63: a standalone task's Edit opens its management page's drawer — on
 * THAT page (opened from it) with every current param kept (filters, ?task=).
 */
function useEditHref(panel) {
  const pathname = usePathname();
  const sp = useSearchParams();
  if (!panel.standalone || !panel.editHref || !panel.editHref.startsWith(`${pathname}?`)) return panel.editHref;
  return `${pathname}${withSearchParams(sp.toString(), { task: panel.id, editTask: panel.id, newTask: null })}`;
}

/** ⋯ menu + Edit Task (none when read-only). */
function HeaderActions({ panel }) {
  const close = useDrawerClose();
  const editHref = useEditHref(panel);
  // Round 48: ⋯ → "เลื่อนวันนัดถ่าย" (Production / Photo; same right as Change status).
  const [reschedule, setReschedule] = useState(false);
  const canReschedule = !!panel.statusView?.canReschedule && panel.canChangeStatus;
  return (
    <>
      {panel.menuTask && (
        <TaskMenu task={panel.menuTask} onDeleted={close} onReschedule={canReschedule ? () => setReschedule(true) : undefined} />
      )}
      {canReschedule && reschedule && <ShootDialog panel={panel} open onClose={() => setReschedule(false)} />}
      {editHref && (
        <Link href={editHref} scroll={false} className={buttonClass("primary", "min-h-10")}>
          <Pencil className="size-4" aria-hidden="true" />
          Edit Task
        </Link>
      )}
    </>
  );
}

function PanelBody({ panel }) {
  const mobile = useIsMobile();
  if (mobile) return <MobileTaskDetail panel={panel} />;
  return (
    <>
      {panel.archive && <ArchiveBanner className="mx-4 mt-2 shrink-0 sm:mx-6" />}
      {panel.readOnly && (
        // Round 76.1: any task of a project the viewer isn't a member of.
        <p className="flex shrink-0 items-center gap-2 border-b border-line-subtle px-4 py-2 text-xs text-fg-muted sm:px-6">
          <Eye className="size-3.5 shrink-0" aria-hidden="true" />
          ดูอย่างเดียว · คุณไม่ได้อยู่ในโปรเจกต์นี้
        </p>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-card-inset/40 p-3 sm:p-4 lg:grid lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:grid-rows-[minmax(0,1fr)] lg:gap-4 lg:overflow-hidden">
        {/* Round 53: the column is a plain full-height box; its CARD scrolls (INFO_CARD). */}
        <div className="relative min-h-0 lg:flex lg:flex-col">
          <InfoColumn panel={panel} />
        </div>
        {/* Round 62.1: from lg the column is a bounded flex column — Status & Progress
            and the tab bar stay put; only the tab panel scrolls (TAB_PANEL). Below lg
            the columns stack and the body above is the one normal scroll. */}
        <div className="relative mt-3 min-h-0 lg:mt-0 lg:flex lg:flex-col">
          <StatusColumn panel={panel} />
        </div>
      </div>
    </>
  );
}

// ── Left column ───────────────────────────────────────────────────────────

/** Round 57.1: the shared copy behaviour (components/ui/CopyButton.jsx). */
function CopyButton({ value, label }) {
  return <CopyIconButton value={value} label={label} />;
}

function Row({ icon: Icon, label, children }) {
  return (
    <div className="grid grid-cols-[8.5rem_minmax(0,1fr)] items-start gap-3 py-2.5 text-sm">
      <dt className="flex items-center gap-2.5 text-fg-muted">
        <Icon className="size-4 shrink-0" aria-hidden="true" />
        {label}
      </dt>
      <dd className="min-w-0 break-words text-fg">{children}</dd>
    </div>
  );
}

/** The real URL of another task's panel on this page (for new-tab clicks). Client only. */
const assetHref = (taskId) => (typeof window === "undefined" ? "#" : taskPanelUrl(window.location, taskId));

/** A link when there's an href; plain text otherwise (read-only viewers). */
/**
 * Round 63 — the Project row of a standalone Post / Article: a grey
 * "ไม่สังกัดโปรเจกต์" chip linking to its parent — the management page the panel
 * was opened from, else the one of its type.
 */
function ProjectValue({ project }) {
  const pathname = usePathname();
  if (!project.standalone) return <MaybeLink href={project.href}>{project.name}</MaybeLink>;
  const here = Object.values(MANAGEMENT_PAGES).find((m) => m.href === pathname);
  const href = here?.href ?? project.href;
  const chip = "inline-flex items-center rounded-full bg-track px-2.5 py-0.5 text-xs font-semibold text-fg-muted";
  if (!href) return <span className={chip}>{project.name}</span>;
  return (
    <Link
      href={href}
      title={`กลับไป ${here?.label ?? project.parentLabel ?? ""}`.trim()}
      className={`${chip} hover:text-fg focus-visible:outline-2 focus-visible:outline-brand-500`}
    >
      {project.name}
    </Link>
  );
}

function MaybeLink({ href, children }) {
  if (!href) return <span>{children}</span>;
  return (
    <Link href={href} className="rounded hover:text-accent-fg hover:underline focus-visible:outline-2 focus-visible:outline-brand-500">
      {children}
    </Link>
  );
}

function PersonValue({ person }) {
  if (!person) return <span className="text-fg-muted">Unassigned</span>;
  return (
    <span className="flex min-w-0 items-center gap-2">
      <Avatar name={person.name} url={person.avatarUrl} size={24} />
      <span className="truncate">{person.name}</span>
    </span>
  );
}

/** Production people: accounts with avatars; external presenters with initials + "External". */
function PeopleList({ people, empty }) {
  if (!people.length) return <span className="text-fg-muted">{empty}</span>;
  return (
    <ul className="flex flex-col gap-1.5">
      {people.map((p, i) => (
        <li key={`${p.external ? "x" : "u"}:${p.id}:${i}`} className="flex min-w-0 items-center gap-2">
          {p.external ? (
            <span aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center rounded-full bg-track text-[10px] font-semibold text-fg-muted">
              {initials(p.name)}
            </span>
          ) : (
            <Avatar name={p.name} url={p.avatarUrl} size={24} />
          )}
          <span className="truncate">{p.name}</span>
          {p.external && <span className="shrink-0 rounded-full bg-track px-2 py-0.5 text-[10px] font-semibold text-fg-muted">External</span>}
        </li>
      ))}
    </ul>
  );
}

const initials = (name) =>
  String(name ?? "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0] ?? "")
    .join("")
    .toUpperCase() || "?";

/** An http(s) link that opens in a new tab. */
function ExternalUrl({ href }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex max-w-full items-center gap-1.5 rounded break-all text-accent-fg hover:underline focus-visible:outline-2 focus-visible:outline-brand-500"
    >
      <span className="min-w-0">{href}</span>
      <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />
      <span className="sr-only">(opens in a new tab)</span>
    </a>
  );
}

function Description({ text }) {
  const [expanded, setExpanded] = useState(false);
  const long = text.length > 220 || text.split("\n").length > 3;
  return (
    <div className="mt-2">
      <p className={`whitespace-pre-line break-words text-sm leading-relaxed text-fg-muted ${expanded ? "" : "line-clamp-3"}`}>{text}</p>
      {long && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="mt-1 rounded text-xs font-semibold text-accent-fg hover:underline focus-visible:outline-2 focus-visible:outline-brand-500"
        >
          {expanded ? "Show less" : "Show more"}
        </button>
      )}
    </div>
  );
}

/** Type + ID chips, title, description (shared by every left column). */
function InfoHead({ panel }) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {/* Round 74: the task-type capsule (lib/tasks/typeStyles.js). */}
        <TypeCapsule type={panel.type} label={panel.typeLabel} size="md" />
        <span className="inline-flex items-center rounded-full bg-track px-3 py-1 font-mono text-xs font-semibold text-fg-muted">
          {panel.idChip}
        </span>
        {/* Round 97 (D8): an imported item's original AppSheet code. */}
        {panel.archive && <LegacyBadge text={panel.archive.badge} />}
      </div>
      <h3 className="mt-3 break-words text-2xl font-bold leading-tight text-fg">{panel.title}</h3>
      {/* Round 85: the task's uploaded image(s) — whole image; click → lightbox. None → nothing. */}
      {panel.images?.length > 0 && (
        <LightboxImage images={panel.images} caption={panel.title} className="mt-3 w-full rounded-[14px]" imgClassName="max-h-60 w-auto max-w-full" />
      )}
      {panel.description && <Description text={panel.description} />}
      {panel.archive?.fields?.length > 0 && <LegacyDetails fields={panel.archive.fields} />}
    </>
  );
}

/** Round 97: "ข้อมูลเดิมจาก AppSheet" — the useful raw fields of an archive item (collapsed). */
function LegacyDetails({ fields }) {
  return (
    <details className="group mt-3 rounded-[12px] border border-line-subtle bg-card-inset/60 px-3 py-2">
      <summary className="flex min-h-9 cursor-pointer list-none items-center gap-2 text-sm font-semibold text-fg focus-visible:outline-2 focus-visible:outline-brand-500 [&::-webkit-details-marker]:hidden">
        <ChevronDown className="size-4 text-fg-muted transition-transform group-open:rotate-180" aria-hidden="true" />
        ข้อมูลเดิมจาก AppSheet
      </summary>
      <dl className="mt-1 grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] gap-x-3 gap-y-1.5 pb-1 text-xs">
        {fields.map((f) => (
          <div key={f.label} className="contents">
            <dt className="text-fg-muted">{f.label}</dt>
            <dd className="min-w-0 break-words text-fg">{f.value}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

/** The Related item (course / program / skill). MSDB has no public page URL yet, so no open icon. */
function RelatedBlock({ related }) {
  return (
    <div className="mt-2 border-t border-line-subtle pt-4">
      <p className="flex items-center gap-2.5 text-sm font-semibold text-fg">
        <Link2 className="size-4 text-fg-muted" aria-hidden="true" />
        Related
      </p>
      <div className="mt-2 flex min-w-0 items-center gap-2 rounded-[12px] bg-card-inset px-3 py-2">
        <MsdbIcon url={related.iconUrl} code={related.code} name={related.name} />
        <RelatedBadge kind={related.kind} isInhouse={related.isInhouse} />
        <span className="min-w-0 truncate text-sm text-fg">{related.name}</span>
      </div>
    </div>
  );
}

/**
 * The left card (every type). lg+: it fills the column and scrolls INSIDE its
 * border with the themed thin scrollbar; the track is inset top/bottom so the
 * thumb never pokes into the rounded corners. Below lg it is a normal card.
 */
const INFO_CARD =
  "rounded-[16px] border border-line bg-card p-4 sm:p-5 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain lg:pr-3 app-scrollbar [&::-webkit-scrollbar-track]:my-3";

function InfoColumn({ panel, mobile = false }) {
  if (panel.clip) return <ClipInfoColumn panel={panel} mobile={mobile} />;
  const rows1 = (
    <>
        <Row icon={FolderKanban} label="Project">
          <ProjectValue project={panel.project} />
        </Row>
        <Row icon={FileText} label="Content">
          <MaybeLink href={panel.content.href}>{panel.content.name}</MaybeLink>
        </Row>
        {panel.platform && (
          <Row icon={MonitorSmartphone} label="Platform">
            <span className="flex items-center gap-2">
              <PlatformIcon icon={panel.platform.icon} />
              {panel.platform.label}
            </span>
          </Row>
        )}
        {panel.platforms.length > 0 && (
          <Row icon={MonitorSmartphone} label="Platforms">
            <span className="flex flex-wrap gap-x-3 gap-y-1">
              {panel.platforms.map((p, i) => (
                <span key={i} className="flex items-center gap-1.5">
                  <PlatformIcon icon={p.icon} size={16} />
                  {p.label}
                </span>
              ))}
            </span>
          </Row>
        )}
        {panel.workType && (
          <Row icon={Shapes} label={panel.workType.title}>
            {panel.workType.label}
          </Row>
        )}
        {panel.items != null && (
          <Row icon={Hash} label="Items">
            {panel.items}
          </Row>
        )}
        {panel.videoType && (
          <Row icon={PlayCircle} label="Video Type">
            {panel.videoType}
          </Row>
        )}
        {panel.articleType && (
          <Row icon={FileText} label="Article Type">
            {panel.articleType}
          </Row>
        )}
        {panel.photoType && (
          <Row icon={Camera} label="Photo Type">
            {panel.photoType}
          </Row>
        )}
    </>
  );
  const rows2 = (
    <>
        {panel.videographers ? (
          // Production (round 38): the first Videographer is the task's assignee.
          <>
            <Row icon={Video} label={panel.videographers.length === 1 ? "Videographer" : "Videographers"}>
              <PeopleList people={panel.videographers} empty="Unassigned" />
            </Row>
            {/* Round 59: ผู้ดำเนินรายการหลัก / ผู้ร่วม (stored presenters / presentersSecondary; round 78 rename). */}
            <Row icon={Mic} label="ผู้ดำเนินรายการหลัก">
              <PeopleList people={panel.presenters} empty="None" />
            </Row>
            <Row icon={Mic} label="ผู้ร่วมดำเนินรายการ">
              <PeopleList people={panel.presentersSecondary ?? []} empty="None" />
            </Row>
          </>
        ) : (
          <Row icon={UserRound} label={panel.assignee.title}>
            <PersonValue person={panel.assignee.person} />
          </Row>
        )}
        {panel.scriptUrl && (
          <Row icon={Link2} label="Idea">
            <ExternalUrl href={panel.scriptUrl} />
          </Row>
        )}
        {panel.reviewers.map((r) => (
          <Row key={r.title} icon={UserCheck} label={r.title}>
            <PersonValue person={r.person} />
          </Row>
        ))}
        {panel.workLevelLabel && (
          <Row icon={BarChart3} label="Work Level">
            {panel.workLevelLabel}
          </Row>
        )}
        {panel.start.label && (
          <Row icon={CalendarDays} label={panel.start.title}>
            {panel.start.label}
          </Row>
        )}
        {panel.due.label && (
          <Row icon={CalendarClock} label={panel.due.title}>
            {panel.due.label}
          </Row>
        )}
        {panel.type === "production" && (
          // Round 59: task-level สถานที่ถ่ายทำ (the นัดถ่าย sessions live in Work Plan now).
          <Row icon={MapPin} label="สถานที่ถ่ายทำ">
            {panel.locations.length ? (
              <span className="flex flex-wrap gap-1.5">
                {panel.locations.map((l) => (
                  <span key={l} className="rounded-full bg-card-inset px-2 py-0.5 text-sm">
                    {l}
                  </span>
                ))}
              </span>
            ) : (
              dash
            )}
          </Row>
        )}
        {panel.folderId && (
          <Row icon={FolderOpen} label="Folder ID">
            <span className="flex items-center gap-1">
              <span className="font-mono font-semibold">{panel.folderId}</span>
              <CopyButton value={panel.folderId} label="Folder ID" />
            </span>
          </Row>
        )}
        {panel.folderName && (
          <Row icon={FolderOpen} label="Folder Name">
            <span className="flex items-start gap-1">
              <span className="min-w-0 break-words">{panel.folderName}</span>
              <CopyButton value={panel.folderName} label="folder name" />
            </span>
          </Row>
        )}
        {panel.folderLocation && (
          <Row icon={HardDrive} label="Folder Location">
            <span className="flex items-start gap-1">
              <span className="min-w-0 break-all font-mono text-xs">{panel.folderLocation}</span>
              <CopyButton value={panel.folderLocation} label="folder location" />
            </span>
          </Row>
        )}
        {panel.fileLocations?.length > 1 ? (
          // Round 75: a Production's File Locations, numbered, each with its copy button.
          <Row icon={HardDrive} label="File Location">
            <ol className="flex flex-col gap-1.5">
              {panel.fileLocations.map((l) => (
                <li key={l.id} className="flex items-start gap-1.5">
                  <span className="w-4 shrink-0 text-right text-xs font-semibold text-fg-muted tabular-nums">{l.number}</span>
                  <span className="min-w-0 flex-1 break-all font-mono text-xs">{l.value}</span>
                  <CopyButton value={l.value} label={`file location ${l.number}`} />
                </li>
              ))}
            </ol>
          </Row>
        ) : (
          panel.fileLocation && (
            <Row icon={HardDrive} label="File Location">
              <span className="flex items-start gap-1">
                <span className="min-w-0 break-all font-mono text-xs">{panel.fileLocation}</span>
                <CopyButton value={panel.fileLocation} label="file location" />
              </span>
            </Row>
          )
        )}
        <Row icon={Clock} label="Created">
          {panel.created.atLabel}
          {panel.created.by && <span className="text-fg-muted"> by {panel.created.by}</span>}
        </Row>
        <Row icon={RefreshCw} label="Last Updated">
          {panel.updated.atLabel}
          {panel.updated.by && <span className="text-fg-muted"> by {panel.updated.by}</span>}
        </Row>
    </>
  );
  // Round 87.x / 88 (mobile): the same blocks, each as its own card (MobileInfo).
  if (mobile) {
    return (
      <MobileInfo
        panel={panel}
        rows={
          <>
            {rows1}
            {rows2}
          </>
        }
        blocks={[
          panel.related && <RelatedBlock key="related" related={panel.related} />,
          panel.relatedAssets && <AssetsBlock key="assets" assets={panel.relatedAssets} mobile />,
        ]}
        wording={panel.wording}
      />
    );
  }
  return (
    <section aria-label="Task information" className={INFO_CARD}>
      <InfoHead panel={panel} />

      <dl className="mt-4 divide-y divide-line-subtle border-t border-line-subtle">{rows1}</dl>

      {panel.related && <RelatedBlock related={panel.related} />}

      {panel.relatedAssets && <AssetsBlock assets={panel.relatedAssets} />}

      <dl className="mt-4 divide-y divide-line-subtle border-t border-line-subtle">{rows2}</dl>

      {panel.wording && <WordingCard wording={panel.wording} />}
    </section>
  );
}

/**
 * Post / Article Related Assets. Round 88 (`mobile`): a green "x/y พร้อม" chip —
 * an asset counts as ready when its status is in the completed group.
 */
function AssetsBlock({ assets, mobile = false }) {
  const ready = assets.filter((a) => a.group === "completed").length;
  return (
    <div className="mt-4 border-t border-line-subtle pt-4">
          <p className="flex items-center gap-2.5 text-sm font-semibold text-fg">
            <Images className="size-4 text-fg-muted" aria-hidden="true" />
            Related Assets ({assets.length})
            {mobile && assets.length > 0 && (
              <span className={`ml-auto rounded-full px-2 py-0.5 text-caption font-semibold ${ready === assets.length ? "bg-success/15 text-success" : "bg-warning/15 text-warning"}`}>
                {ready}/{assets.length} พร้อม
              </span>
            )}
          </p>
          {assets.length === 0 ? (
            <p className="mt-2 text-sm text-fg-muted">No assets linked.</p>
          ) : (
            <ul className="mt-2 flex flex-col gap-2">
              {assets.map((a) => (
                <li key={a.id}>
                  {/* Swaps this panel to the asset in place (replace: Back still closes). */}
                  <TaskOpenLink
                    taskId={a.id}
                    href={assetHref(a.id)}
                    replace
                    className="flex items-center gap-3 rounded-[12px] border border-line px-3 py-2 transition-colors hover:bg-card-inset focus-visible:outline-2 focus-visible:outline-brand-500"
                    aria-label={`Open ${a.typeLabel}: ${a.title}`}
                  >
                    <AssetRow a={a} />
                    <ExternalLink className="size-4 shrink-0 text-fg-muted" aria-hidden="true" />
                  </TaskOpenLink>
                </li>
              ))}
            </ul>
          )}
        </div>
  );
}

/** Long plain text (line breaks kept), clamped with "แสดงเพิ่ม". */
function LongText({ text }) {
  const [open, setOpen] = useState(false);
  const long = text.length > 280 || text.split(/\n/).length > 6;
  return (
    <div>
      <p className={`whitespace-pre-wrap break-words text-sm text-fg ${long && !open ? "line-clamp-6" : ""}`}>{text}</p>
      {long && (
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="mt-1 text-xs font-semibold text-accent-fg hover:underline focus-visible:outline-2 focus-visible:outline-brand-500">
          {open ? "แสดงน้อยลง" : "แสดงเพิ่ม"}
        </button>
      )}
    </div>
  );
}

/**
 * Round 62: Post "Wording Post" — the Post Type template's fields
 * (queries.js postWordingCard), each copyable as it pastes into the platform:
 * Title / Description / Caption as text, Tags as "tag1, tag2, tag3".
 */
function WordingCard({ wording }) {
  return (
    <div className="mt-4 rounded-[14px] border border-line bg-card-inset/40 p-4">
      <p className="flex items-center gap-2">
        <span className="text-sm font-bold text-fg">Wording Post</span>
        <span className="rounded-full bg-track px-2 py-0.5 text-[11px] font-semibold text-fg-muted">{wording.templateLabel}</span>
      </p>
      {wording.empty ? (
        <p className="mt-3 text-sm text-fg-muted">ยังไม่ได้กรอก Wording</p>
      ) : (
        <dl className="mt-2 divide-y divide-line-subtle">
          {wording.fields.map((f) => (
            <div key={f.key} className="py-2.5">
              <dt className="flex items-center justify-between gap-2 text-xs font-semibold text-fg-muted">
                {f.label}
                {f.kind === "tags" ? (
                  <CopyButton value={tagsText(f.value)} label="Tags" />
                ) : f.kind === "line" || f.kind === "text" ? (
                  <CopyButton value={f.value} label={f.label} />
                ) : null}
              </dt>
              <dd className="mt-1 min-w-0">
                {f.kind === "line" ? (
                  <p className="break-words text-sm font-medium text-fg">{f.value}</p>
                ) : f.kind === "text" ? (
                  <LongText text={f.value} />
                ) : f.kind === "rich" ? (
                  // Sanitised on save (lib/tasks/details.js sanitizeRichText).
                  <div className="rich-text break-words text-sm text-fg" dangerouslySetInnerHTML={{ __html: f.value }} />
                ) : (
                  <span className="flex flex-wrap gap-1.5">
                    {f.value.map((v) => (
                      <span key={v} className={`rounded-full px-2.5 py-0.5 text-xs ${f.kind === "tags" ? "bg-card-inset text-fg" : "bg-plan-soft font-semibold text-plan-fg"}`}>
                        {v}
                      </span>
                    ))}
                  </span>
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

/** Platforms: the first one (brand icon + name), the rest as "+N". */
function PlatformsValue({ platforms }) {
  const [first, ...rest] = platforms;
  const others = rest.map((p) => p.label).join(", ");
  return (
    <span className="flex min-w-0 items-center gap-2">
      <PlatformIcon icon={first.icon} />
      <span className="truncate">{first.label}</span>
      {rest.length > 0 && (
        <span title={others} className="shrink-0 rounded-full bg-track px-2 py-0.5 text-xs font-semibold text-fg-muted">
          +{rest.length}
          <span className="sr-only"> more: {others}</span>
        </span>
      )}
    </span>
  );
}

/** One Related Production row: tile · title · status, Due, first videographer +N. */
function ProductionRow({ rp }) {
  return (
    <>
      <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-card-inset text-fg-muted">
        <Clapperboard className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-fg">{rp.title}</span>
        <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-muted">
          <StatusChip status={rp.group} label={rp.statusLabel} />
          {rp.dueLabel && (
            <span className="flex items-center gap-1">
              <CalendarClock className="size-3.5" aria-hidden="true" />
              Due {rp.dueLabel}
            </span>
          )}
          {rp.videographer && (
            <span className="flex min-w-0 items-center gap-1.5">
              <Avatar name={rp.videographer.name} url={rp.videographer.avatarUrl} size={20} />
              <span className="truncate">{rp.videographer.name}</span>
              {rp.extraVideographers > 0 && <span className="font-semibold">+{rp.extraVideographers}</span>}
            </span>
          )}
        </span>
      </span>
    </>
  );
}

/** Clip: the linked Production (live), or "ไม่ได้เชื่อม Production" + "เชื่อม" for editors. */
function RelatedProductionBlock({ clip }) {
  const rp = clip.relatedProduction;
  const box = "mt-2 flex items-center gap-3 rounded-[12px] border border-line px-3 py-2";
  return (
    <div className="mt-4 border-t border-line-subtle pt-4">
      <p className="flex items-center gap-2.5 text-sm font-semibold text-fg">
        <Clapperboard className="size-4 text-fg-muted" aria-hidden="true" />
        Related Production
      </p>
      {!rp ? (
        <div className="mt-2 flex items-center justify-between gap-3 rounded-[12px] border border-dashed border-line px-3 py-2.5 text-sm">
          <span className="text-fg-muted">ไม่ได้เชื่อม Production</span>
          {clip.linkProductionHref && (
            <Link
              href={clip.linkProductionHref}
              scroll={false}
              className="shrink-0 rounded font-semibold text-accent-fg hover:underline focus-visible:outline-2 focus-visible:outline-brand-500"
            >
              เชื่อม
            </Link>
          )}
        </div>
      ) : rp.canOpen ? (
        // Swaps this panel to the Production in place (replace: Back still closes).
        <TaskOpenLink
          taskId={rp.id}
          href={assetHref(rp.id)}
          replace
          className={`${box} transition-colors hover:bg-card-inset focus-visible:outline-2 focus-visible:outline-brand-500`}
          aria-label={`Open Production: ${rp.title}`}
        >
          <ProductionRow rp={rp} />
          <ExternalLink className="size-4 shrink-0 text-fg-muted" aria-hidden="true" />
        </TaskOpenLink>
      ) : (
        <div className={box}>
          <ProductionRow rp={rp} />
        </div>
      )}
    </div>
  );
}

const dash = <span className="text-fg-muted">—</span>;

/**
 * Round 59: a linked Production's Idea link on the Clip — read live from the
 * Production (never copied); hidden when it has none (round 60: Note removed).
 */
function ProductionIdeaBlock({ rp }) {
  if (!rp?.ideaUrl) return null;
  return (
    <div className="mt-4 border-t border-line-subtle pt-4">
      <p className="flex min-w-0 items-center gap-2.5 text-sm font-semibold text-fg">
        <Lightbulb className="size-4 shrink-0 text-fg-muted" aria-hidden="true" />
        <span className="truncate" title={rp.label}>
          Idea Content · จาก {rp.label}
        </span>
      </p>
      <dl className="mt-1 divide-y divide-line-subtle">
        <Row icon={Link2} label="Idea">
          <ExternalUrl href={rp.ideaUrl} />
        </Row>
      </dl>
    </div>
  );
}

/** Clip left column (Figma 341:*, round 45). */
function ClipInfoColumn({ panel, mobile = false }) {
  const { clip } = panel;
  const rows1 = (
    <>
        <Row icon={FolderKanban} label="Project">
          <ProjectValue project={panel.project} />
        </Row>
        <Row icon={FileText} label="Content">
          <MaybeLink href={panel.content.href}>{panel.content.name}</MaybeLink>
        </Row>
        <Row icon={MonitorSmartphone} label="Platform">
          {panel.platforms.length ? <PlatformsValue platforms={panel.platforms} /> : dash}
        </Row>
        <Row icon={PlayCircle} label="Video Type">
          {panel.videoType ?? dash}
        </Row>
        {/* Round 60: ความยาวคลิป (details.durationSec) · วัตถุประสงค์ (details.purpose; hidden when empty). */}
        <Row icon={Timer} label="ความยาวคลิป">
          {panel.durationLabel ?? dash}
        </Row>
        {panel.purpose && (
          <Row icon={Target} label="วัตถุประสงค์">
            <span
              title={panel.purpose.hint}
              className="inline-flex items-center rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-semibold text-accent-fg"
            >
              {panel.purpose.label}
            </span>
          </Row>
        )}
    </>
  );
  const rows2 = (
    <>
        <Row icon={UserRound} label="Assignee">
          <PersonValue person={panel.assignee.person} />
        </Row>
        {panel.reviewers.map((r) => (
          <Row key={r.title} icon={UserCheck} label={r.title}>
            <PersonValue person={r.person} />
          </Row>
        ))}
        <Row icon={BarChart3} label="Work Level">
          {panel.workLevelLabel ?? dash}
        </Row>
        <Row icon={CalendarDays} label="Start">
          {panel.start.label ?? dash}
        </Row>
        <Row icon={CalendarClock} label="Due">
          {panel.due.label ?? dash}
        </Row>
        {/* Round 59: the linked Production's File Location replaces the Clip's own. */}
        <Row icon={HardDrive} label="File Location">
          {panel.fileLocation ? (
            <span className="flex items-start gap-1">
              <span className="min-w-0">
                <span className="block break-all font-mono text-xs">{panel.fileLocation}</span>
                {clip.fileLocationFromProduction && (
                  <span className="text-[11px] text-fg-muted">
                    จาก Production{clip.fileLocationNumber ? ` · ที่ ${clip.fileLocationNumber}` : ""}
                  </span>
                )}
                {clip.fileLocationFellBack && (
                  <span className="block text-[11px] text-warning">ที่เลือกไว้ถูกลบออกจาก Production แล้ว — ใช้ที่ 1 แทน</span>
                )}
              </span>
              <CopyButton value={panel.fileLocation} label="file location" />
            </span>
          ) : clip.fileLocationFromProduction ? (
            <span className="text-fg-muted">Production ยังไม่มี File Location</span>
          ) : (
            dash
          )}
        </Row>
        <Row icon={Clock} label="Created">
          {panel.created.atLabel}
          {panel.created.by && <span className="text-fg-muted"> · by {panel.created.by}</span>}
        </Row>
        <Row icon={RefreshCw} label="Last Updated">
          {panel.updated.atLabel}
          {panel.updated.by && <span className="text-fg-muted"> · by {panel.updated.by}</span>}
        </Row>
    </>
  );
  if (mobile) {
    return (
      <MobileInfo
        panel={panel}
        rows={
          <>
            {rows1}
            {rows2}
          </>
        }
        blocks={[
          panel.related && <RelatedBlock key="related" related={panel.related} />,
          <RelatedProductionBlock key="production" clip={clip} />,
          clip.relatedProduction?.ideaUrl && <ProductionIdeaBlock key="idea" rp={clip.relatedProduction} />,
        ]}
      />
    );
  }
  return (
    <section aria-label="Task information" className={INFO_CARD}>
      <InfoHead panel={panel} />

      <dl className="mt-4 divide-y divide-line-subtle border-t border-line-subtle">{rows1}</dl>

      {panel.related && <RelatedBlock related={panel.related} />}
      <RelatedProductionBlock clip={clip} />
      <ProductionIdeaBlock rp={clip.relatedProduction} />

      <dl className="mt-4 divide-y divide-line-subtle border-t border-line-subtle">{rows2}</dl>
    </section>
  );
}

// ── Right column ──────────────────────────────────────────────────────────

// Step circle per state: border + text, and the FILL drawn as an inner layer
// (STEP_FILL) over the circle's opaque bg-card base — round 50.1: a translucent
// tint (warning) must never let anything behind it show through.
const STEP_DOT = {
  complete: "border-success text-white",
  current: "border-brand-500 text-navy ring-4 ring-brand-500/20",
  // Round 45: Clip แก้ไข sits on "ตรวจงาน" with a warning (frame 341:2231).
  warning: "border-warning text-warning ring-4 ring-warning/15",
  // Round 49: Article / Post รอชิ้นงาน before it is reached — "(ถ้ามี)".
  optional: "border-dashed border-line text-fg-muted",
  upcoming: "border-line text-fg-muted",
  muted: "border-line text-fg-muted",
};
const STEP_FILL = {
  complete: "bg-success",
  current: "bg-brand-500",
  warning: "bg-warning/15",
  muted: "bg-track",
};
const STEP_LABEL = {
  complete: "text-fg",
  current: "rounded-full bg-accent-soft px-2 py-0.5 font-semibold text-accent-fg",
  warning: "font-semibold text-warning",
  optional: "text-fg-muted",
  upcoming: "text-fg-muted",
  muted: "text-fg-muted",
};
const STEP_SR = { complete: " (done)", current: " (current)", warning: " (current, needs changes)" };

function Stepper({ stepper }) {
  return (
    <div className={stepper.terminal ? "opacity-60" : ""}>
      {/* Round 58.2: overflow-x:auto makes overflow-y auto too, so this list clips at
          its padding edge. The current step's ring-4 halo (a 4px box-shadow) needs room
          on EVERY side: p-1.5 (6px) gives it that, and the matching -m-1.5 keeps the
          circles exactly where they were. pb-2.5 keeps the old scrollbar gap. */}
      <ol className="-m-1.5 flex overflow-x-auto p-1.5 pb-2.5" aria-label="Status steps">
        {stepper.steps.map((s, i) => (
          <li key={s.key} className="relative flex min-w-[5.5rem] flex-1 flex-col items-center gap-2 text-center">
            {i > 0 && (
              // Round 50.1: a SEGMENT from the previous circle's edge to this one's
              // (radius 1rem + the 0.25rem halo), never behind a circle.
              <span
                aria-hidden="true"
                className={`absolute left-[calc(-50%+1.25rem)] right-[calc(50%+1.25rem)] top-4 z-0 h-0.5 -translate-y-1/2 ${s.state === "complete" || s.state === "current" || s.state === "warning" ? "bg-success" : "bg-line"}`}
              />
            )}
            <span className={`relative z-[1] flex size-8 items-center justify-center rounded-full border-2 bg-card text-xs font-bold ${STEP_DOT[s.state]}`}>
              {STEP_FILL[s.state] && <span aria-hidden="true" className={`absolute inset-0 rounded-full ${STEP_FILL[s.state]}`} />}
              <span className="relative">
                {s.state === "complete" ? (
                  <Check className="size-4" aria-hidden="true" />
                ) : s.state === "warning" ? (
                  <TriangleAlert className="size-4" aria-hidden="true" />
                ) : (
                  i + 1
                )}
              </span>
            </span>
            <span className={`text-xs ${STEP_LABEL[s.state]}`}>
              {s.label}
              <span className="sr-only">{STEP_SR[s.state] ?? ""}</span>
              {s.note && <span className={`block text-[11px] font-medium ${s.noteTone === "success" ? "text-success" : ""}`}>{s.note}</span>}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/**
 * Current status + "Change status" (round 40): the SAME form as the task ⋯ menu
 * (components/tasks/StatusMoveForm.jsx), offering only the allowed moves. Used by
 * the types without their own status card (Post, Article). Round 48: Graphic
 * moved to TypeStatusCard, so the round-46 review button under it is gone.
 */
function StatusTile({ panel }) {
  const [open, setOpen] = useState(false);
  const task = panel.menuTask;
  const canChange = panel.canChangeStatus && !!task && (task.statusMoves?.length ?? 0) > 0;
  return (
    <div className="rounded-[14px] bg-card-inset p-3.5">
      <p className="text-xs text-fg-muted">Current Status</p>
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
        <StatusChip status={panel.group} label={panel.statusLabel} />
        {canChange && (
          <button type="button" onClick={() => setOpen(true)} className={buttonClass("secondary")}>
            <ArrowRightLeft className="size-4" aria-hidden="true" />
            Change status
          </button>
        )}
      </div>
      {canChange && (
        <Modal open={open} onClose={() => setOpen(false)} title="Change status" description={`${panel.idChip} · ${panel.title}`} size="md">
          <StatusMoveForm task={task} onDone={() => setOpen(false)} onSaved={() => toast("Status updated")} />
        </Modal>
      )}
    </div>
  );
}

function StatusColumn({ panel }) {
  const { stepper } = panel;
  const showAsset = !!panel.assetStatusLabel;
  // Tabs are controlled here: "Review <Section>" switches to Reviews and focuses that card.
  // Round 58: ?taskTab=work_plan (My Workspace Work Plan card) starts on Work Plan.
  const startTab = useSearchParams().get("taskTab");
  const [tab, setTab] = useState(() => (startTab === "work_plan" && panel.workPlan ? "work_plan" : "activity"));
  const [focus, setFocus] = useState(null);
  const onReview = (key) => {
    setTab("reviews");
    setFocus({ key, n: Date.now() });
  };
  return (
    <div className="flex flex-col gap-3 lg:min-h-0 lg:flex-1">
      <section aria-labelledby="task-status-heading" className="shrink-0 rounded-[16px] border border-line bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 id="task-status-heading" className="text-lg font-bold text-fg">Status &amp; Progress</h3>
          {panel.updatedRelative && <p className="text-xs text-fg-muted">Updated {panel.updatedRelative}</p>}
        </div>
        {stepper.terminal && (
          <p
            role="status"
            className={`mt-3 rounded-[10px] px-3 py-2 text-sm font-semibold ${
              stepper.terminal.kind === "cancelled" ? "bg-danger/10 text-danger" : "bg-warning/15 text-warning"
            }`}
          >
            {stepper.terminal.banner} · {stepper.terminal.label}
          </p>
        )}
        <div className="mt-4">
          <Stepper stepper={stepper} />
        </div>
        {panel.clip ? (
          <ClipStatusCard panel={panel} onReview={onReview} />
        ) : panel.statusView ? (
          <TypeStatusCard panel={panel} onReview={onReview} />
        ) : (
          <div className={`mt-4 grid gap-3 ${showAsset ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
            <StatusTile panel={panel} />
            {showAsset && (
              <div className="rounded-[14px] bg-card-inset p-3.5">
                <p className="text-xs text-fg-muted">Asset Status</p>
                <p className="mt-2">
                  <AssetStatusChip status={panel.assetStatus} label={panel.assetStatusLabel} />
                </p>
              </div>
            )}
            <div className="rounded-[14px] bg-card-inset p-3.5">
              <p className="text-xs text-fg-muted">Progress</p>
              {stepper.percent == null ? (
                <p className="mt-1.5 text-xl font-bold text-fg-muted">—</p>
              ) : (
                <div className="mt-1.5 flex items-center gap-3">
                  <span className="text-xl font-bold text-fg">{stepper.percent}%</span>
                  <span
                    role="progressbar"
                    aria-label="Task progress"
                    aria-valuenow={stepper.percent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="h-2 flex-1 overflow-hidden rounded-full bg-track"
                  >
                    <span className="block h-full rounded-full bg-brand-500" style={{ width: `${stepper.percent}%` }} />
                  </span>
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Round 62.1: the tab bar is pinned (shrink-0); the panel below it scrolls. */}
      <section aria-label="Task tabs" className="flex flex-col rounded-[16px] border border-line bg-card lg:min-h-0 lg:flex-1">
        <TaskTabs panel={panel} tab={tab} setTab={setTab} focus={focus} />
      </section>
    </div>
  );
}

// ── Clip: Current Status + primary action (rounds 45–46) ───────────────────

const STATUS_ICON = {
  waiting_review: { Icon: Eye, tone: "bg-brand-500/15 text-accent-fg" },
  revising: { Icon: TriangleAlert, tone: "bg-warning/15 text-warning" },
  done: { Icon: CircleCheck, tone: "bg-success/15 text-success" },
  paused: { Icon: PauseCircle, tone: "bg-warning/15 text-warning" },
  cancelled: { Icon: XCircle, tone: "bg-danger/10 text-danger" },
};
const DEFAULT_STATUS_ICON = { Icon: Hourglass, tone: "bg-accent-soft text-accent-fg" };
// Review states read "<English> · <Thai>" (Figma 341:1293 / 341:2231 / 341:2913).
const REVIEW_TITLE = {
  waiting_review: ["In Review", null],
  revising: ["Revision Required", "ต้องแก้ไข"],
  done: ["Completed", null],
};

/** "ตั้งแต่ <when> · โดย <who>", or "อัตโนมัติจาก Production "…" · <when>" (latest status change). */
function statusContextLine(c) {
  if (!c) return "";
  if (c.autoFrom != null) return `อัตโนมัติจาก Production "${c.autoFrom}" · ${c.atLabel}`;
  return `ตั้งแต่ ${c.atLabel}${c.by ? ` · โดย ${c.by}` : ""}`;
}

/** Round 46: the review cycle's line for รอตรวจ / แก้ไข / เสร็จสมบูรณ์, else null. */
function reviewContextLine(panel) {
  const cur = panel.review?.current;
  if (!cur) return null;
  if (panel.status === "waiting_review" && cur.status === "open") return `ส่งตรวจ ${cur.submittedAtLabel}`;
  if (panel.status === "revising" && cur.status === "revision") return `ผลตรวจ ${cur.closedAtLabel}`;
  if (panel.status === "done" && cur.status === "passed") return `ผ่านครบ ${cur.total} ส่วน · ${cur.closedAtLabel} · อัตโนมัติ`;
  return null;
}

/**
 * The ONE primary button: a plain status move (changeTaskStatusAction →
 * canTransition), Submit / Resubmit (the review dialog), Review <Section>
 * (switches to the Reviews tab) or Copy File Location.
 */
function PrimaryActionButton({ panel, button, onReview }) {
  const [pending, startTransition] = useTransition();
  const [dialog, setDialog] = useState(false);
  if (button.kind === "copy") {
    return <CopyTextButton value={button.value} label={button.label} disabled={!!button.disabled} className={buttonClass("outline", "w-full")} />;
  }
  if (button.kind === "review") {
    return (
      <button type="button" onClick={() => onReview?.(button.section)} className={buttonClass("primary", "w-full")}>
        <Eye className="size-4" aria-hidden="true" />
        {button.label}
      </button>
    );
  }
  if (button.kind === "submit" || button.kind === "resubmit") {
    return (
      <>
        <button type="button" onClick={() => setDialog(true)} className={buttonClass("primary", "w-full")}>
          <Send className="size-4" aria-hidden="true" />
          {button.label}
        </button>
        <ReviewDialog
          task={{ id: panel.id, projectId: panel.projectId, contentId: panel.contentId }}
          open={dialog}
          onClose={() => setDialog(false)}
          mode={button.kind}
        />
      </>
    );
  }
  const move = () => {
    const fd = new FormData();
    fd.set("projectId", panel.projectId);
    fd.set("contentId", panel.contentId);
    fd.set("taskId", panel.id);
    fd.set("status", button.to);
    startTransition(async () => {
      const res = await changeTaskStatusAction(fd);
      if (res?.ok) {
        invalidateTaskPanel(); // the open panel refetches
        toast("Status updated");
      } else toast(res?.error ?? "Something went wrong.", { tone: "error" });
    });
  };
  return (
    <button type="button" onClick={move} disabled={pending} className={buttonClass("primary", "w-full")}>
      {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
      {button.label}
    </button>
  );
}

function ClipStatusCard({ panel, onReview }) {
  const { clip } = panel;
  const action = clip.primaryAction;
  const { Icon, tone } = STATUS_ICON[panel.status] ?? DEFAULT_STATUS_ICON;
  const isCopy = action?.button?.kind === "copy";
  const title = REVIEW_TITLE[panel.status];
  return (
    <div className={`mt-4 grid gap-3 ${action ? "sm:grid-cols-2" : ""}`}>
      <div className="flex gap-3 rounded-[14px] bg-card-inset p-3.5">
        <span aria-hidden="true" className={`flex size-10 shrink-0 items-center justify-center rounded-full ${tone}`}>
          <Icon className="size-5" />
        </span>
        <div className="min-w-0">
          <p className="flex items-center gap-1 text-xs text-fg-muted">
            Current Status
            <Lock className="size-3" aria-hidden="true" />
            <span className="sr-only">(changes through the actions)</span>
          </p>
          <p className="mt-0.5 text-lg font-bold leading-snug text-fg">
            {title ? (
              <>
                {title[0]} <span className="text-sm font-normal text-fg-muted">· {title[1] ?? panel.statusLabel}</span>
              </>
            ) : (
              panel.statusLabel
            )}
          </p>
          <p className="mt-0.5 break-words text-xs text-fg-muted">{reviewContextLine(panel) ?? statusContextLine(clip.statusContext)}</p>
        </div>
      </div>
      {action && (
        <div className="flex min-w-0 flex-col justify-center gap-2 rounded-[14px] border border-line p-3.5">
          {action.button && <PrimaryActionButton panel={panel} button={action.button} onReview={onReview} />}
          <p title={isCopy ? action.helper : undefined} className={`text-xs text-fg-muted ${isCopy ? "truncate" : ""}`}>
            {action.helper}
          </p>
        </div>
      )}
    </div>
  );
}

// ── Tabs (Activity · Work Plan · Reviews; + Brief & Reference for Production
// and a Clip linked to one, round 61) ───────────────────────────────────────

/**
 * Round 62.1: the active tab's panel is the right column's ONE scroller from lg
 * (the left INFO_CARD pattern, round 53: own scrollbar inside the card frame,
 * track inset, overscroll contained). Below lg it doesn't scroll on its own.
 */
const TAB_PANEL =
  "px-4 pb-4 pt-4 sm:px-5 sm:pb-5 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain lg:pr-3 app-scrollbar [&::-webkit-scrollbar-track]:my-3";

function TaskTabs({ panel, tab, setTab, focus }) {
  // A new tab starts at the top. Layout effect: runs before a child's passive
  // effect, so "Review <Section>" can still scroll to its card afterwards.
  const panelRef = useRef(null);
  useLayoutEffect(() => {
    if (panelRef.current) panelRef.current.scrollTop = 0;
  }, [tab]);
  // Reviews (N): sections waiting on THIS viewer (hidden at 0).
  const reviewCount = panel.review?.mine.length ?? 0;
  const tabs = [
    { key: "activity", label: "Activity" },
    // Round 57.1: no Work Plan for Photo (panel.workPlan is null).
    ...(panel.workPlan ? [{ key: "work_plan", label: "Work Plan" }] : []),
    { key: "reviews", label: reviewCount ? `Reviews (${reviewCount})` : "Reviews" },
    ...(panel.briefRef ? [{ key: "brief", label: "Brief & Reference" }] : []),
  ];
  const onKeyDown = (e) => {
    const i = tabs.findIndex((t) => t.key === tab);
    const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (next == null) return;
    e.preventDefault();
    const t = tabs[(next + tabs.length) % tabs.length];
    setTab(t.key);
    document.getElementById(`task-tab-${t.key}`)?.focus();
  };
  return (
    <>
      {/* Round 53: the baseline is an inset shadow (not a border the tabs overlap with
          -mb-px — that 1px made the overflow-x-auto list scroll vertically, with a
          tiny scrollbar). overflow-y-hidden; a horizontal overflow scrolls bar-less. */}
      <div className="shrink-0 px-4 pt-4 sm:px-5 sm:pt-5">
        <div
          role="tablist"
          aria-label="Task sections"
          onKeyDown={onKeyDown}
          className="no-scrollbar -mx-1 flex gap-1 overflow-x-auto overflow-y-hidden px-1 shadow-[inset_0_-1px_0_var(--ds-line)]"
        >
          {tabs.map((t) => {
            const selected = t.key === tab;
            return (
              <button
                key={t.key}
                type="button"
                role="tab"
                id={`task-tab-${t.key}`}
                aria-selected={selected}
                aria-controls={`task-panel-${t.key}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => setTab(t.key)}
                className={`min-h-10 shrink-0 border-b-2 px-3 text-sm focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-500 ${
                  selected ? "border-brand-500 font-semibold text-accent-fg" : "border-transparent text-fg-muted hover:text-fg"
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </div>
      <div ref={panelRef} id={`task-panel-${tab}`} role="tabpanel" aria-labelledby={`task-tab-${tab}`} className={TAB_PANEL}>
        {tab === "activity" ? (
          <ActivityTimeline key={`${panel.id}:${panel.activity.entries[0]?.id ?? "none"}`} taskId={panel.id} initial={panel.activity} />
        ) : tab === "work_plan" && panel.workPlan ? (
          <WorkPlanTab key={panel.id} panel={panel} />
        ) : tab === "reviews" && panel.review ? (
          <ReviewsTab panel={panel} focus={focus} />
        ) : tab === "brief" && panel.briefRef ? (
          <BriefRefTab key={panel.id} panel={panel} />
        ) : (
          <p className="rounded-[12px] bg-card-inset py-10 text-center text-sm text-fg-muted">
            {tab === "reviews" ? "งานประเภทนี้ไม่มีการตรวจ" : "เร็ว ๆ นี้"}
          </p>
        )}
      </div>
    </>
  );
}

// ── Round 88: mobile / tablet Task Detail (< lg; Figma 593:1256 / 593:1553) ────
// The same drawer goes full screen (Drawer "wide" is w-full below xl). A compact
// header (back · "TASK 01 · project" + title · ⋯; type + content; the status card
// that opens the Status sheet; people / Due / Platform chips; tabs) stays put,
// the tab panel scrolls, and the bottom bar holds Edit + the ONE main action (the
// same action objects the desktop cards use: clip.primaryAction / statusView.action).

const M_CARD = "rounded-[16px] border border-line bg-card p-4 [&>div]:mt-0 [&>div]:border-t-0 [&>div]:pt-0";

/** The ข้อมูล tab: image · description · key–value card · each block as a card. */
function MobileInfo({ panel, rows, blocks, wording = null }) {
  return (
    <div className="flex flex-col gap-3">
      {panel.images?.length > 0 && (
        <LightboxImage images={panel.images} caption={panel.title} className="w-full rounded-[16px] border border-line" imgClassName="max-h-60 w-auto max-w-full" />
      )}
      {panel.description && (
        <div className="rounded-[16px] border border-line bg-card px-4 pb-3 pt-1">
          <Description text={panel.description} />
        </div>
      )}
      <section aria-label="Task information" className="rounded-[16px] border border-line bg-card px-4 py-1">
        <dl className="divide-y divide-line-subtle">{rows}</dl>
      </section>
      {blocks.filter(Boolean).map((b) => (
        <div key={b.key} className={M_CARD}>
          {b}
        </div>
      ))}
      {wording && (
        <div className="[&>div]:mt-0 [&>div]:bg-card">
          <WordingCard wording={wording} />
        </div>
      )}
    </div>
  );
}

/** The task's ONE main action (what the desktop status card shows), or null. */
function mainActionOf(panel) {
  if (panel.clip) {
    const a = panel.clip.primaryAction;
    return a?.button ? { kind: "clip", button: a.button, hint: a.helper ?? "" } : null;
  }
  const a = panel.statusView?.action;
  if (a && a.kind !== "info" && a.button) return { kind: "flow", button: a.button, outline: a.kind === "outline", hint: a.hint ?? "" };
  return null;
}

function MainActionButton({ panel, action, onReview }) {
  return action.kind === "clip" ? (
    <PrimaryActionButton panel={panel} button={action.button} onReview={onReview} />
  ) : (
    <ActionButton panel={panel} button={action.button} outline={action.outline} onReview={onReview} />
  );
}

/** "ขั้นที่ x จาก n" (all done → n of n). */
function stepPosition(stepper) {
  const n = stepper.steps.length;
  if (stepper.steps.length && stepper.steps.every((s) => s.state === "complete")) return { at: n, n };
  const i = stepper.steps.findIndex((s) => s.state === "current" || s.state === "warning");
  return { at: i + 1, n };
}

function StatusIcon({ panel }) {
  const cls = "size-4 shrink-0";
  if (panel.stepper.terminal) return panel.stepper.terminal.kind === "cancelled" ? <XCircle className={cls} aria-hidden="true" /> : <PauseCircle className={cls} aria-hidden="true" />;
  if (panel.group === "completed") return <CircleCheck className={cls} aria-hidden="true" />;
  if (panel.status === "revising") return <TriangleAlert className={cls} aria-hidden="true" />;
  if (panel.status === "waiting_review") return <Eye className={cls} aria-hidden="true" />;
  return <Hourglass className={cls} aria-hidden="true" />;
}

/** The current status's context line (who / when), from the desktop cards' data. */
const currentSubline = (panel) =>
  panel.statusView?.box?.sub || reviewContextLine(panel) || statusContextLine(panel.clip?.statusContext) || "";

function MobileStatusCard({ panel, onOpen }) {
  const g = groupInfo(panel.group);
  const { stepper } = panel;
  const pos = stepPosition(stepper);
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
      aria-label={`สถานะ ${panel.statusLabel} — เปิด Status & Progress`}
      className={`w-full rounded-[14px] px-3 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-brand-500 ${g.chip}`}
    >
      <span className="flex items-center gap-2">
        <StatusIcon panel={panel} />
        <span className="min-w-0 truncate text-sm">
          <span className="font-bold text-fg">{panel.statusLabel}</span>
          <span className="text-fg-muted">{stepper.terminal ? ` · ${stepper.terminal.banner}` : pos.at ? ` · ขั้นที่ ${pos.at} จาก ${pos.n}` : ""}</span>
        </span>
        {panel.assetStatusLabel && <AssetStatusChip status={panel.assetStatus} label={panel.assetStatusLabel} />}
        <ChevronDown className="ml-auto size-4 shrink-0 text-fg-muted" aria-hidden="true" />
      </span>
      <span aria-hidden="true" className="mt-2 flex gap-1">
        {stepper.steps.map((st) => (
          <span
            key={st.key}
            className={`h-1 flex-1 rounded-full ${
              st.state === "complete" ? "bg-success" : st.state === "current" ? g.dot : st.state === "warning" ? "bg-warning" : "bg-fg/15"
            }`}
          />
        ))}
      </span>
    </button>
  );
}

/** Status sheet (Figma 593:1553): the vertical step list + the main action + change status. */
function StatusSheet({ open, onClose, panel, action, onReview }) {
  const [change, setChange] = useState(false);
  const { stepper } = panel;
  const task = panel.menuTask;
  const canChange = panel.canChangeStatus && !!task && (task.statusMoves?.length ?? 0) > 0;
  const sub = currentSubline(panel);
  return (
    <Modal
      open={open}
      onClose={onClose}
      handle
      closeOnBackdrop
      size="md"
      title={
        <span className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="text-h3">Status &amp; Progress</span>
          {panel.updatedRelative && <span className="text-meta font-normal text-fg-muted">Updated {panel.updatedRelative}</span>}
        </span>
      }
    >
      {open && (
        <div className="flex flex-col gap-4">
          {stepper.terminal && (
            <p role="status" className={`rounded-[10px] px-3 py-2 text-sm font-semibold ${stepper.terminal.kind === "cancelled" ? "bg-danger/10 text-danger" : "bg-warning/15 text-warning"}`}>
              {stepper.terminal.banner} · {stepper.terminal.label}
            </p>
          )}
          <ol aria-label="Status steps" className={stepper.terminal ? "opacity-60" : ""}>
            {stepper.steps.map((st, i) => {
              const cur = st.state === "current" || st.state === "warning";
              const last = i === stepper.steps.length - 1;
              return (
                <li key={st.key} className="relative flex gap-3 pb-4 last:pb-0">
                  {!last && <span aria-hidden="true" className={`absolute bottom-0 left-[15px] top-8 w-0.5 ${st.state === "complete" ? "bg-success" : "bg-line"}`} />}
                  <span
                    className={`relative z-[1] flex size-8 shrink-0 items-center justify-center rounded-full border-2 text-xs font-bold ${
                      st.state === "complete"
                        ? "border-success bg-success text-white"
                        : st.state === "warning"
                          ? "border-warning bg-card text-warning"
                          : cur
                            ? "border-brand-500 bg-card text-accent-fg"
                            : "border-line bg-card text-fg-muted"
                    }`}
                  >
                    {st.state === "complete" ? <Check className="size-4" aria-hidden="true" /> : i + 1}
                  </span>
                  <span className="min-w-0 flex-1 pt-1">
                    {/* The catalog has Thai names only, so a step shows its Thai name (no English line). */}
                    <span className={`block text-sm ${cur ? "font-bold text-fg" : st.state === "complete" ? "font-semibold text-fg" : "text-fg-muted"}`}>
                      {st.label}
                      <span className="sr-only">{STEP_SR[st.state] ?? ""}</span>
                    </span>
                    {cur && (
                      <span className={`mt-0.5 block text-meta ${st.state === "warning" ? "text-warning" : "text-accent-fg"}`}>
                        {[panel.statusLabel !== st.label ? panel.statusLabel : "", sub].filter(Boolean).join(" · ") || st.note}
                      </span>
                    )}
                  </span>
                  {cur && <span className="mt-1 shrink-0 self-start rounded-full bg-accent-soft px-2 py-0.5 text-caption font-semibold text-accent-fg">ปัจจุบัน</span>}
                </li>
              );
            })}
          </ol>
          {(action || canChange) && (
            <div className="flex flex-col gap-2 border-t border-line-subtle pt-4">
              {action && <MainActionButton panel={panel} action={action} onReview={onReview} />}
              {action?.hint && <p className="truncate text-meta text-fg-muted" title={action.hint}>{action.hint}</p>}
              {canChange && (
                <button type="button" onClick={() => setChange(true)} className={buttonClass("secondary", "w-full")}>
                  <ArrowRightLeft className="size-4" aria-hidden="true" />
                  Change status
                </button>
              )}
            </div>
          )}
          {canChange && (
            <Modal open={change} onClose={() => setChange(false)} title="Change status" description={`${panel.idChip} · ${panel.title}`} size="md">
              <StatusMoveForm task={task} onDone={() => setChange(false)} onSaved={() => toast("Status updated")} />
            </Modal>
          )}
        </div>
      )}
    </Modal>
  );
}

/** "10 Dec 2026 · 18:00" → "10 Dec" (this year) / "10 Dec 2027". */
function shortDay(label) {
  const day = String(label ?? "").split(" · ")[0];
  return day.replace(new RegExp(` ${new Date().getFullYear()}$`), "");
}

const M_CHIP = "inline-flex min-h-8 max-w-[14rem] shrink-0 items-center gap-1.5 rounded-full border border-line bg-card px-2.5 text-meta text-fg";

function MobileTaskDetail({ panel }) {
  const close = useDrawerClose();
  const editHref = useEditHref(panel);
  const startTab = useSearchParams().get("taskTab");
  const [tab, setTab] = useState(() => (startTab === "work_plan" && panel.workPlan ? "work_plan" : "info"));
  const [focus, setFocus] = useState(null);
  const [sheet, setSheet] = useState(false);
  const [reschedule, setReschedule] = useState(false);
  const canReschedule = !!panel.statusView?.canReschedule && panel.canChangeStatus;
  const action = mainActionOf(panel);
  const onReview = (key) => {
    setSheet(false);
    setTab("reviews");
    setFocus({ key, n: Date.now() });
  };
  const scrollRef = useRef(null);
  useLayoutEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [tab]);
  const backRef = useRef(null);
  useEffect(() => {
    backRef.current?.focus({ preventScroll: true });
  }, [panel.id]);

  const reviewCount = panel.review?.mine.length ?? 0;
  const tabs = [
    { key: "info", label: "ข้อมูล" },
    ...(panel.briefRef ? [{ key: "brief", label: "Brief" }] : []),
    ...(panel.workPlan ? [{ key: "work_plan", label: "Work Plan" }] : []),
    ...(panel.review ? [{ key: "reviews", label: reviewCount ? `Reviews (${reviewCount})` : "Reviews" }] : []),
    { key: "activity", label: "Activity" },
  ];
  const people = panel.videographers ?? (panel.assignee?.person ? [panel.assignee.person] : []);
  const platforms = panel.platform ? [panel.platform] : (panel.platforms ?? []);
  const showBar = !!editHref || !!action;

  return (
    <>
      <header className="flex shrink-0 flex-col gap-2 border-b border-line bg-card px-4 pt-2">
        <div className="flex items-center gap-2.5">
          <button
            ref={backRef}
            type="button"
            onClick={close}
            aria-label="Close task detail"
            className="flex size-10 shrink-0 items-center justify-center rounded-[12px] border border-line text-fg hover:bg-card-inset focus-visible:outline-2 focus-visible:outline-brand-500"
          >
            <ChevronLeft className="size-5" aria-hidden="true" />
          </button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-meta text-fg-muted">
              {panel.idChip} · {panel.project.name}
            </p>
            <h2 id={TITLE_ID} className="truncate text-h3 text-fg">
              {panel.title}
            </h2>
          </div>
          {panel.menuTask && (
            <span className="flex size-10 shrink-0 items-center justify-center">
              <TaskMenu task={panel.menuTask} onDeleted={close} onReschedule={canReschedule ? () => setReschedule(true) : undefined} />
            </span>
          )}
        </div>
        <p className="flex min-w-0 items-center gap-2">
          <TypeCapsule type={panel.type} label={panel.typeLabel} size="sm" />
          {!panel.standalone && panel.content?.name && <span className="min-w-0 truncate text-meta text-fg-muted">{panel.content.name}</span>}
        </p>
        <MobileStatusCard panel={panel} onOpen={() => setSheet(true)} />
        {(people.length > 0 || panel.due?.label || platforms.length > 0) && (
          <ul aria-label="สรุปงาน" className="swipe-row [--swipe-pad:1rem] gap-1.5">
            {people.length > 0 && (
              <li className={M_CHIP}>
                <UserRound className="size-3.5 shrink-0 text-fg-muted" aria-hidden="true" />
                <span className="truncate">{people[0].name}</span>
                {people.length > 1 && <span className="shrink-0 font-semibold text-fg-muted">+{people.length - 1}</span>}
              </li>
            )}
            {panel.due?.label && (
              <li className={M_CHIP}>
                <CalendarClock className="size-3.5 shrink-0 text-fg-muted" aria-hidden="true" />
                <span className="truncate">Due {shortDay(panel.due.label)}</span>
              </li>
            )}
            {platforms.length > 0 && (
              <li className={M_CHIP}>
                <PlatformIcon icon={platforms[0].icon} size={14} />
                <span className="truncate">{platforms[0].label}</span>
                {platforms.length > 1 && <span className="shrink-0 font-semibold text-fg-muted">+{platforms.length - 1}</span>}
              </li>
            )}
          </ul>
        )}
        <div role="tablist" aria-label="Task sections" className="no-scrollbar -mx-4 flex gap-1 overflow-x-auto px-3">
          {tabs.map((t) => {
            const on = t.key === tab;
            return (
              <button
                key={t.key}
                type="button"
                role="tab"
                id={`task-mtab-${t.key}`}
                aria-selected={on}
                aria-controls="task-mpanel"
                onClick={() => setTab(t.key)}
                className={`min-h-10 shrink-0 border-b-2 px-3 text-sm focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-500 ${
                  on ? "border-brand-500 font-semibold text-accent-fg" : "border-transparent text-fg-muted"
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </header>

      <div ref={scrollRef} id="task-mpanel" role="tabpanel" aria-labelledby={`task-mtab-${tab}`} className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-card-inset/40 p-3 pb-6">
        {panel.archive && <ArchiveBanner className="mb-3" />}
        {panel.readOnly && (
          <p className="mb-3 flex items-center gap-2 text-xs text-fg-muted">
            <Eye className="size-3.5 shrink-0" aria-hidden="true" />
            ดูอย่างเดียว · คุณไม่ได้อยู่ในโปรเจกต์นี้
          </p>
        )}
        {tab === "info" ? (
          <InfoColumn panel={panel} mobile />
        ) : (
          <div className="rounded-[16px] border border-line bg-card p-4">
            {tab === "activity" ? (
              <ActivityTimeline key={`${panel.id}:${panel.activity.entries[0]?.id ?? "none"}`} taskId={panel.id} initial={panel.activity} />
            ) : tab === "work_plan" && panel.workPlan ? (
              <WorkPlanTab key={panel.id} panel={panel} />
            ) : tab === "reviews" && panel.review ? (
              <ReviewsTab panel={panel} focus={focus} />
            ) : tab === "brief" && panel.briefRef ? (
              <BriefRefTab key={panel.id} panel={panel} mobile />
            ) : null}
          </div>
        )}
      </div>

      {showBar && (
        <div className="flex shrink-0 items-center gap-2 border-t border-line bg-card px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3">
          {editHref && (
            <Link
              href={editHref}
              scroll={false}
              aria-label="Edit Task"
              className={`flex size-11 shrink-0 items-center justify-center rounded-[12px] border border-line text-fg hover:bg-card-inset focus-visible:outline-2 focus-visible:outline-brand-500 ${action ? "" : "mr-auto"}`}
            >
              <Pencil className="size-5" aria-hidden="true" />
            </Link>
          )}
          {action && (
            <div className="min-w-0 flex-1">
              <MainActionButton panel={panel} action={action} onReview={onReview} />
            </div>
          )}
        </div>
      )}

      <StatusSheet open={sheet} onClose={() => setSheet(false)} panel={panel} action={action} onReview={onReview} />
      {canReschedule && reschedule && <ShootDialog panel={panel} open onClose={() => setReschedule(false)} />}
    </>
  );
}

// ── Activity ──────────────────────────────────────────────────────────────

const FILTERS = [
  { key: "all", label: "All Activities" },
  { key: "status", label: "Status" },
  { key: "edits", label: "Edits" },
  { key: "people", label: "People" },
  { key: "assets", label: "Assets" },
  { key: "reviews", label: "Reviews" },
  { key: "workplan", label: "Work Plan" },
];
const KIND = {
  created: { Icon: Plus, tone: "bg-track text-fg" },
  status_changed: { Icon: ArrowRightLeft, tone: "bg-success/15 text-success" },
  updated: { Icon: Pencil, tone: "bg-accent-soft text-accent-fg" },
  assignee_changed: { Icon: UserRound, tone: "bg-info/10 text-info" },
  reviewer_changed: { Icon: UserCheck, tone: "bg-info/10 text-info" },
  assets_changed: { Icon: Layers, tone: "bg-warning/15 text-warning" },
  review_submitted: { Icon: Send, tone: "bg-brand-500/15 text-accent-fg" },
  review_verdict: { Icon: Eye, tone: "bg-info/10 text-info" },
  review_withdrawn: { Icon: XCircle, tone: "bg-track text-fg-muted" },
  work_plan: { Icon: CalendarDays, tone: "bg-plan-soft text-plan-fg" },
  brief_ref: { Icon: FileText, tone: "bg-accent-soft text-accent-fg" }, // round 61
  scope_changed: { Icon: FolderKanban, tone: "bg-accent-soft text-accent-fg" }, // round 63
  post_rescheduled: { Icon: CalendarDays, tone: "bg-info/10 text-info" }, // round 64
};

function ActivityTimeline({ taskId, initial }) {
  const [filter, setFilter] = useState("all");
  const [list, setList] = useState({ entries: initial.entries, nextCursor: initial.nextCursor });
  const [pending, startTransition] = useTransition();

  const load = (nextFilter, cursor) =>
    startTransition(async () => {
      const res = await loadTaskActivityAction(taskId, nextFilter, cursor);
      if (!res?.ok) {
        toast(res?.error ?? "Couldn't load the activity.", { tone: "error" });
        return;
      }
      setList((cur) => ({
        entries: cursor ? [...cur.entries, ...res.entries] : res.entries,
        nextCursor: res.nextCursor,
      }));
    });

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-base font-bold text-fg">Activity Timeline</h4>
        <div className="relative">
          <Filter className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-fg-muted" aria-hidden="true" />
          <select
            aria-label="Filter activity"
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value);
              load(e.target.value, null);
            }}
            className="min-h-9 appearance-none rounded-[10px] border border-line bg-card py-1.5 pl-8 pr-8 text-sm text-fg outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500"
          >
            {FILTERS.map((f) => (
              <option key={f.key} value={f.key}>
                {f.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <p aria-live="polite" className="sr-only">{pending ? "Loading activity…" : ""}</p>
      {list.entries.length === 0 ? (
        <p className="mt-6 rounded-[12px] bg-card-inset py-8 text-center text-sm text-fg-muted">
          {pending ? "Loading…" : filter === "all" ? "No activity recorded yet." : "No activity of this kind."}
        </p>
      ) : (
        <ol className={`mt-4 flex flex-col ${pending ? "opacity-60" : ""}`}>
          {list.entries.map((e, i) => {
            const k = KIND[e.type] ?? KIND.updated;
            return (
              <li key={e.id} className="relative flex gap-3 pb-4">
                {i < list.entries.length - 1 && <span aria-hidden="true" className="absolute left-[1.1rem] top-10 h-[calc(100%-2.5rem)] w-px bg-line" />}
                <span className={`relative flex size-9 shrink-0 items-center justify-center rounded-full ${k.tone}`}>
                  <k.Icon className="size-4" aria-hidden="true" />
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-1 border-b border-line-subtle pb-3 sm:flex-row sm:justify-between sm:gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-fg">{e.title}</p>
                    {e.description && <p className="break-words text-sm text-fg-muted">{e.description}</p>}
                  </div>
                  <p className="shrink-0 text-xs text-fg-muted sm:text-right">
                    <time dateTime={e.at}>{e.atLabel}</time>
                    <br />
                    by {e.actorName}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {list.nextCursor && (
        <div className="flex justify-center">
          <button type="button" onClick={() => load(filter, list.nextCursor)} disabled={pending} className={buttonClass("secondary", "min-h-9")}>
            {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
            Load more
          </button>
        </div>
      )}
    </div>
  );
}
