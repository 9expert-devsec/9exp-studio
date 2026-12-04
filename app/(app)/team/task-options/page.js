import { Suspense } from "react";
import { notFound } from "next/navigation";
import TableSkeleton from "@/components/team/TableSkeleton";
import { getFullAccessUser } from "@/lib/team";
import { PLATFORM_MARKS, TASK_OPTION_LISTS } from "@/lib/tasks/options";
import ExternalPerson from "@/models/ExternalPerson";
import Task from "@/models/Task";
import TaskOption from "@/models/TaskOption";
import ExternalPresentersManager from "./ExternalPresentersManager";
import PlaylistsManager from "./PlaylistsManager";
import TagPresetsManager from "./TagPresetsManager";
import PostPlaylist from "@/models/PostPlaylist";
import PostTagPreset from "@/models/PostTagPreset";
import { playlistUsage } from "@/lib/tasks/playlists";
import { POST_TEMPLATES } from "@/lib/tasks/postWording";
import { readMsdbSyncState } from "@/lib/msdbSync";
import { formatUpdatedAt } from "@/lib/projects/format";
import { loadFolderIdPanel } from "@/lib/tasks/folderCounter";
import FolderIdPanel from "./FolderIdPanel";
import MsdbSyncPanel from "./MsdbSyncPanel";
import TaskOptionsManager from "./TaskOptionsManager";

export const metadata = {
  title: "Task Options · Team Management · 9Expert Studio",
};

// Admin-managed task option lists (lib/tasks/options.js: Video Type · Platform ·
// Work Type · Article Type · Photo Type). Lives under Team
// Management because the shell has no separate settings/admin area.
// Full access only — superadmin or manager (the /team layout gates too; the page checks its own data).
export default function TaskOptionsPage({ searchParams }) {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <TaskOptionsData searchParams={searchParams} />
    </Suspense>
  );
}

// Round 38: a tab that isn't a TaskOption list (its own model and manager).
const EXTERNAL_TAB = { key: "external_presenters", label: "External Presenters" };
// Round 62: Post wording — playlists and tag presets (their own models).
const PLAYLIST_TAB = { key: "playlists", label: "Playlist" };
const PRESET_TAB = { key: "tag_presets", label: "Tag Presets" };
const EXTRA_TABS = [PLAYLIST_TAB, PRESET_TAB, EXTERNAL_TAB];
const allTabs = () => [...TASK_OPTION_LISTS.map(({ key, label }) => ({ key, label })), ...EXTRA_TABS];

async function TaskOptionsData({ searchParams }) {
  if (!(await getFullAccessUser())) notFound();
  const sp = await searchParams;
  if (sp?.list === EXTERNAL_TAB.key) return <ExternalPresentersData />;
  if (sp?.list === PLAYLIST_TAB.key) return <PlaylistsData />;
  if (sp?.list === PRESET_TAB.key) return <TagPresetsData />;
  const listKey = TASK_OPTION_LISTS.some((l) => l.key === sp?.list) ? sp.list : TASK_OPTION_LISTS[0].key;

  const [options, usage, syncState, folderIds] = await Promise.all([
    TaskOption.find().sort({ order: 1, label: 1 }).lean(),
    // How many tasks reference each option (blocks delete).
    Task.aggregate([
      // Every option field a task can hold: clip videoType/platforms, graphic/post
      // platform/workType, article articleType, photo photoType.
      {
        $project: {
          ids: {
            $concatArrays: [
              ["$details.videoType", "$details.platform", "$details.workType", "$details.articleType", "$details.photoType"],
              { $ifNull: ["$details.platforms", []] },
            ],
          },
        },
      },
      { $unwind: "$ids" },
      { $match: { ids: { $ne: null } } },
      { $group: { _id: "$ids", n: { $sum: 1 } } },
    ]),
    readMsdbSyncState(),
    loadFolderIdPanel(),
  ]);
  const usedBy = new Map(usage.map((u) => [String(u._id), u.n]));

  // platform _id → how many work / post types link to it (blocks deleting the platform).
  const linkedBy = new Map();
  for (const o of options) {
    if (o.list !== "work_type" && o.list !== "post_type") continue;
    for (const p of new Set((o.platforms ?? []).map(String))) linkedBy.set(p, (linkedBy.get(p) ?? 0) + 1);
  }

  const lists = Object.fromEntries(TASK_OPTION_LISTS.map((l) => [l.key, []]));
  for (const o of options) {
    const list = TASK_OPTION_LISTS.find((l) => l.key === o.list);
    if (!list) continue;
    const id = o._id.toString();
    lists[o.list].push({
      id,
      label: o.label,
      icon: o.icon ?? null,
      active: !!o.active,
      usedBy: usedBy.get(id) ?? 0,
      linkedBy: linkedBy.get(id) ?? 0,
      ...(list.hasPlatforms ? { platforms: [...new Set((o.platforms ?? []).map(String))] } : {}),
      ...(list.hasTemplate ? { template: o.template ?? "general" } : {}),
    });
  }

  // Work / Post Type tab filter: ?platform=<platform option id> | "none"; anything else = All.
  const platformFilter =
    (listKey === "work_type" || listKey === "post_type") && (sp?.platform === "none" || lists.platform.some((p) => p.id === sp?.platform)) ? sp.platform : null;

  return (
    <div className="flex flex-col gap-6">
      <TaskOptionsManager
        listKey={listKey}
        platformFilter={platformFilter}
        lists={TASK_OPTION_LISTS}
        extraTabs={EXTRA_TABS}
        options={lists}
        marks={PLATFORM_MARKS.map(({ key, label }) => ({ key, label }))}
        templates={POST_TEMPLATES}
      />
      <FolderIdPanel rows={folderIds} />
      <MsdbSyncPanel status={syncStatusView(syncState)} />
    </div>
  );
}

/** External Presenters tab: every saved person (name order) + how many tasks use them. */
async function ExternalPresentersData() {
  const [people, usage] = await Promise.all([
    ExternalPerson.find().sort({ name: 1 }).lean(),
    Task.aggregate([
      // Round 59: หลัก (presenters) + ผู้ร่วม (presentersSecondary).
      { $match: { $or: [{ "details.presenters.kind": "external" }, { "details.presentersSecondary.kind": "external" }] } },
      { $project: { p: { $concatArrays: [{ $ifNull: ["$details.presenters", []] }, { $ifNull: ["$details.presentersSecondary", []] }] } } },
      { $unwind: "$p" },
      { $match: { "p.kind": "external" } },
      { $group: { _id: "$p.id", tasks: { $addToSet: "$_id" } } },
      { $project: { n: { $size: "$tasks" } } },
    ]),
  ]);
  const usedBy = new Map(usage.map((u) => [String(u._id), u.n]));
  return (
    <ExternalPresentersManager
      tabs={allTabs()}
      current={EXTERNAL_TAB.key}
      people={people.map((p) => ({
        id: p._id.toString(),
        name: p.name,
        note: p.note ?? "",
        active: !!p.active,
        usedBy: usedBy.get(p._id.toString()) ?? 0,
      }))}
    />
  );
}

/** Playlist tab (round 62): every playlist (order) + how many Post tasks use it. */
async function PlaylistsData() {
  const [docs, usage] = await Promise.all([PostPlaylist.find().sort({ order: 1, name: 1 }).lean(), playlistUsage()]);
  return (
    <PlaylistsManager
      tabs={allTabs()}
      current={PLAYLIST_TAB.key}
      playlists={docs.map((p) => ({ id: p._id.toString(), name: p.name, active: !!p.active, usedBy: usage.get(p._id.toString()) ?? 0 }))}
    />
  );
}

/** Tag Presets tab (round 62). */
async function TagPresetsData() {
  const docs = await PostTagPreset.find().sort({ order: 1, name: 1 }).lean();
  return (
    <TagPresetsManager
      tabs={allTabs()}
      current={PRESET_TAB.key}
      presets={docs.map((p) => ({
        id: p._id.toString(),
        name: p.name,
        tags: p.tags ?? [],
        related: (p.related ?? []).map((r) => ({ kind: r.kind, refId: r.refId, ...r.snapshot })),
        active: !!p.active,
      }))}
    />
  );
}

const COUNT_LABELS = [
  ["public_course", "public courses"],
  ["online_course", "online courses"],
  ["program", "programs"],
  ["skill", "skills"],
];
const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

/** "5 minutes ago", "yesterday", … */
function relativeTime(value) {
  const secs = Math.round((new Date(value).getTime() - Date.now()) / 1000);
  const steps = [
    [60, "second"],
    [3600, "minute", 60],
    [86400, "hour", 3600],
    [Infinity, "day", 86400],
  ];
  for (const [limit, unit, div = 1] of steps) {
    if (Math.abs(secs) < limit) return relative.format(Math.round(secs / div), unit);
  }
  return "";
}

/** The MSDB mirror sync status → plain labels for the panel. */
function syncStatusView(state) {
  const counts = state?.counts ?? {};
  return {
    lastSynced: state?.lastSuccessAt ? relativeTime(state.lastSuccessAt) : null,
    lastSyncedTitle: state?.lastSuccessAt ? formatUpdatedAt(state.lastSuccessAt) : null,
    counts: COUNT_LABELS.filter(([k]) => typeof counts[k]?.active === "number")
      .map(([k, label]) => `${counts[k].active} ${label}`)
      .join(" · "),
    lastError: state?.lastError ?? null,
  };
}
