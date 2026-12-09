import { LiveRefresh } from "@/components/live/useLiveRefresh";
import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ClipboardCheck, ExternalLink } from "lucide-react";
import { CopyPathButton, FilterMenu, LibrarySearch } from "@/components/library/LibraryControls";
import VerdictForm from "@/components/review/VerdictForm";
import TaskDetailPanel from "@/components/tasks/TaskDetailPanel";
import PageHeader from "@/components/ui/PageHeader";
import { getProjectViewer } from "@/lib/projects/access";
import { QUEUE_SORTS, REVIEW_TYPES, SENT_STATUSES, STATUS_TEXT, TABS, parseQueueParams, queueQuery } from "@/lib/tasks/reviewQueue";
import { loadReviewQueue } from "@/lib/tasks/reviewQueueStore";
import { withSearchParams } from "@/lib/tasks/panelUrl";
import TypeCapsule from "@/components/tasks/TypeCapsule";

export const metadata = {
  title: "Review Queue · 9Expert Studio",
};

// Review Queue (round 70, Figma 444:114 รอฉันตรวจ · 444:571 ฉันส่งตรวจ): an inbox of
// review rounds on the left, the selected round with its verdict form on the
// right. Built on the round-46 review cycles — tab rules in lib/tasks/reviewQueue.js,
// verdicts through the existing recordVerdictAction (reviewer, or Manager /
// superadmin on their behalf; ไม่ผ่าน needs a comment; Activity only, no
// notifications). Tab, search, sort, filter and the selected item live in the URL;
// ?task= opens the existing Task Detail panel.
export default function ReviewQueuePage({ searchParams }) {
  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-4">
      <Suspense
        fallback={
          <>
            <QueueHeader />
            <QueueSkeleton />
          </>
        }
      >
        <Queue searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={null}>
        <TaskDetailPanel />
        {/* Round 75: other people's changes show up within ~12 s (components/live). */}
        <LiveRefresh scope="global" />
      </Suspense>
    </div>
  );
}

/** Round 89: inside the data boundary, so a mobile detail view can hide it. */
function QueueHeader() {
  return (
    <PageHeader title="Review Queue">
      <p className="-mt-1 text-sm text-fg-muted">งานที่ต้องตรวจและงานที่ส่งตรวจ · 1 งานมีลิงก์รีวิว 1 ลิงก์ ใช้ร่วมกันทุก Reviewer</p>
    </PageHeader>
  );
}

const href = (p, patch) => `/review-queue${queueQuery(p, patch)}`;
const taskHref = (p, taskId) => `/review-queue${withSearchParams(queueQuery(p, {}), { task: taskId })}`;
const DOT = { pending: "bg-fg-muted", pass: "bg-emerald-500", fail: "bg-rose-500" };
const TEXT = { pending: "text-fg-muted", pass: "text-emerald-700 dark:text-emerald-300", fail: "text-rose-600 dark:text-rose-300" };

/** Round 74: the task-type capsule. */
const TypeChip = ({ type }) => <TypeCapsule type={type} size="xs" />;
const KindChip = ({ label }) => <span className="rounded-[6px] border border-line bg-card-inset px-1.5 py-0.5 text-[11px] font-semibold text-fg">{label}</span>;
function Status({ verdict }) {
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-medium ${TEXT[verdict]}`}>
      <span className={`size-1.5 rounded-full ${DOT[verdict]}`} aria-hidden="true" />
      {STATUS_TEXT[verdict]}
    </span>
  );
}

async function Queue({ searchParams }) {
  const viewer = await getProjectViewer();
  if (!viewer) redirect("/login");
  const p = parseQueueParams(await searchParams, { fullAccess: viewer.isAdmin });
  const data = await loadReviewQueue(viewer, p);
  const tabs = TABS.filter((t) => !t.managerOnly || viewer.isAdmin);
  const d = data.detail;
  const showFilter = p.tab === "sent" ? "status" : "type";
  // Round 89 (< lg): an explicit ?item= is the full-screen detail; without it the list.
  const mobileDetail = !!p.item && !!d;
  const hideOnMobileDetail = mobileDetail ? "max-lg:hidden" : "";

  return (
    <>
      <div className={hideOnMobileDetail}>
        <QueueHeader />
      </div>
      <nav
        aria-label="แท็บ Review Queue"
        className={`no-scrollbar flex gap-6 border-b border-line max-lg:-mx-4 max-lg:overflow-x-auto max-lg:px-4 md:max-lg:-mx-[26px] md:max-lg:px-[26px] lg:flex-wrap ${hideOnMobileDetail}`}
      >
        {tabs.map((t) => {
          const on = p.tab === t.key;
          return (
            <Link
              key={t.key}
              href={href(p, { tab: t.key })}
              scroll={false}
              aria-current={on ? "page" : undefined}
              className={`-mb-px inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 pb-2.5 text-sm font-semibold transition-colors ${
                on ? "border-[#ff5100] text-[#e04800] dark:text-brand-300" : "border-transparent text-fg-muted hover:text-fg"
              }`}
            >
              {t.label}
              <span className={`rounded-full px-1.5 text-[11px] tabular-nums ${on ? "bg-[#fff1e8] text-[#c2410c] dark:bg-brand-500/15 dark:text-brand-300" : "bg-track text-fg-muted"}`}>
                {data.counts[t.key] ?? 0}
              </span>
              {t.managerOnly && <span className="text-[10px] font-medium text-fg-muted">Manager</span>}
            </Link>
          );
        })}
      </nav>

      {/* Round 89: below lg a one-column list, or the selected item full screen. */}
      <div className="lg:hidden">
        {mobileDetail ? <MobileDetail p={p} d={d} /> : <MobileList p={p} data={data} showFilter={showFilter} />}
      </div>

      <div className="grid min-h-[560px] gap-4 max-lg:hidden lg:h-[calc(100dvh-230px)] lg:grid-cols-[420px_minmax(0,1fr)]">
        {/* Left: the inbox */}
        <section aria-label="รายการตรวจ" className="flex min-h-0 flex-col rounded-[20px] border border-line bg-card">
          <div className="flex flex-col gap-2 border-b border-line p-3">
            <LibrarySearch q={p.q} baseQuery={queueQuery({ ...p, item: "" }, { q: "" })} path="/review-queue" placeholder="ค้นหา Task, รหัส, โปรเจกต์" label="ค้นหางานตรวจ" />
            <div className="flex items-center justify-between gap-2">
              <FilterMenu
                label={`เรียง: ${QUEUE_SORTS.find((s) => s.key === p.sort)?.label}`}
                active={false}
                options={QUEUE_SORTS.map((s) => ({ label: s.label, href: href(p, { sort: s.key, item: "" }), on: p.sort === s.key }))}
              />
              {showFilter === "status" ? (
                <FilterMenu
                  label={SENT_STATUSES.find((s) => s.key === p.status)?.label ?? "ทุกสถานะ"}
                  active={!!p.status}
                  options={[{ label: "ทุกสถานะ", href: href(p, { status: "", item: "" }), on: !p.status }, ...SENT_STATUSES.map((s) => ({ label: s.label, href: href(p, { status: s.key, item: "" }), on: p.status === s.key }))]}
                />
              ) : (
                <FilterMenu
                  label={REVIEW_TYPES.find((s) => s.key === p.type)?.label ?? "ทุกประเภท"}
                  active={!!p.type}
                  options={[{ label: "ทุกประเภท", href: href(p, { type: "", item: "" }), on: !p.type }, ...REVIEW_TYPES.map((s) => ({ label: s.label, href: href(p, { type: s.key, item: "" }), on: p.type === s.key }))]}
                />
              )}
            </div>
          </div>
          {data.items.length === 0 ? (
            <EmptyList tab={p.tab} filtered={!!(p.q || p.type || p.status)} />
          ) : (
            <ul className="min-h-0 flex-1 overflow-y-auto">
              {data.items.map((i) => {
                const on = i.itemId === data.selectedId;
                return (
                  <li key={i.itemId} className={`relative border-b border-line-subtle border-l-[3px] ${on ? "border-l-[#ff5100] bg-[#fff4ec] dark:bg-brand-500/10" : "border-l-transparent hover:bg-card-inset"}`}>
                    <Link href={href(p, { item: i.itemId })} scroll={false} aria-current={on ? "true" : undefined} className="flex flex-col gap-1 px-3.5 py-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-500">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-sm font-semibold text-fg">{i.title}</span>
                        {p.tab === "sent" || p.tab === "reviewed" ? (
                          <span className="shrink-0 text-xs text-fg-muted">{i.sent}</span>
                        ) : (
                          <span className={`shrink-0 text-xs font-medium ${i.wait.overdue ? "text-rose-600 dark:text-rose-300" : "text-fg-muted"}`}>{i.wait.text}</span>
                        )}
                      </span>
                      <span className="flex min-w-0 items-center gap-1.5 text-xs text-fg-muted">
                        <TypeChip type={i.type} />
                        <span className="font-mono">{i.code}</span>
                        <span className="truncate">· {i.projectName}</span>
                      </span>
                      {p.tab === "mine" ? (
                        <span className="flex flex-wrap items-center gap-1.5 text-xs text-fg-muted">
                          คุณตรวจ: <KindChip label={i.myKind} /> รอบ {i.cycleNo}
                          {i.otherPassed.length > 0 && <span className="text-emerald-700 dark:text-emerald-300">· {i.otherPassed.join(", ")} ผ่านแล้ว</span>}
                        </span>
                      ) : (
                        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                          {i.kinds.map((k) => (
                            <span key={k.key} className="inline-flex items-center gap-1.5">
                              <KindChip label={k.label} />
                              <Status verdict={k.verdict} />
                            </span>
                          ))}
                          <span className="text-fg-muted">รอบ {i.cycleNo}</span>
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="border-t border-line px-3.5 py-2 text-xs text-fg-muted">
            แสดง {data.items.length} งาน
            {p.tab === "mine" && " · บันทึกผลแล้วจะเลื่อนไปงานถัดไปอัตโนมัติ"}
            {p.tab === "sent" && " · งานที่ผ่านครบอยู่ที่นี่ 7 วัน แล้วดูต่อได้ในแท็บ “ตรวจแล้ว”"}
            {p.tab === "reviewed" && " · ประวัติที่คุณบันทึกผล และงานที่คุณส่งที่ผ่านครบ"}
            {p.tab === "all" && " · ทุกรอบที่ยังเปิดอยู่ในระบบ"}
          </p>
        </section>

        {/* Right: the selected round */}
        <section aria-label="รายละเอียดการตรวจ" className="flex min-h-0 flex-col rounded-[20px] border border-line bg-card">
          {!d ? (
            <p className="m-auto px-6 py-16 text-center text-sm text-fg-muted">เลือกงานทางซ้ายเพื่อดูรายละเอียด</p>
          ) : (
            <Detail p={p} d={d} />
          )}
        </section>
      </div>
    </>
  );
}

function Detail({ p, d }) {
  const reviewing = p.tab === "mine";
  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-xs text-fg-muted">
            <TypeChip type={d.type} />
            <span className="font-mono">{d.code}</span>
          </span>
          <Link href={taskHref(p, d.taskId)} scroll={false} className="inline-flex items-center gap-1 text-sm font-semibold text-[#ff5100] hover:underline">
            เปิด Task <ExternalLink className="size-3.5" aria-hidden="true" />
          </Link>
        </div>
        <div>
          <h2 className="text-xl leading-snug font-bold text-fg">{d.title}</h2>
          <p className="mt-0.5 text-sm text-fg-muted">{d.breadcrumb}</p>
        </div>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Pair label="ส่งตรวจโดย">{d.submittedBy}</Pair>
          <Pair label="ส่งเมื่อ">{d.submittedAt}</Pair>
          {p.tab !== "sent" && p.tab !== "reviewed" && (
            <Pair label="รอมาแล้ว">
              <span className={d.wait.overdue ? "text-rose-600 dark:text-rose-300" : ""}>{d.wait.text}</span>
            </Pair>
          )}
          <Pair label="รอบ">รอบที่ {d.cycleNo}</Pair>
        </dl>

        <div className="flex flex-col gap-2 rounded-[14px] bg-card-inset p-3">
          <span className="text-xs font-semibold text-fg-muted">ลิงก์รีวิว</span>
          <span className="font-mono text-xs break-all text-fg">{d.link}</span>
          <div className="flex flex-wrap gap-2">
            <CopyPathButton value={d.link} className="px-3 py-1" />
            <a
              href={d.link}
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex items-center gap-1 rounded-[8px] px-3 py-1 text-xs font-semibold ${
                reviewing ? "bg-[#ff5100] text-white hover:bg-[#e64900]" : "border border-line text-fg hover:bg-card"
              }`}
            >
              เปิดลิงก์รีวิว <ExternalLink className="size-3" aria-hidden="true" />
            </a>
          </div>
        </div>

        {d.note && (
          <div className="rounded-[14px] border border-amber-300/60 bg-amber-50 p-3 dark:border-amber-400/30 dark:bg-amber-400/10">
            <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">ข้อความจากผู้ส่ง</p>
            <p className="mt-1 text-sm whitespace-pre-line text-fg">{d.note}</p>
          </div>
        )}

        <section className="flex flex-col gap-1">
          <h3 className="text-sm font-semibold text-fg">ผู้ตรวจในงานนี้</h3>
          <ul className="divide-y divide-line-subtle">
            {d.reviewers.map((r) => (
              <li key={r.key} className="py-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-2 text-sm text-fg">
                    <KindChip label={r.kind} />
                    <span className="truncate">
                      {r.name}
                      {r.own && <span className="text-fg-muted"> (คุณ)</span>}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    {r.carriedOver && <span className="text-[11px] text-fg-muted">ผ่านจากรอบก่อน</span>}
                    <Status verdict={r.verdict} />
                  </span>
                </div>
                {r.feedback && <blockquote className="mt-1.5 border-l-2 border-line pl-2.5 text-sm whitespace-pre-line text-fg-muted">“{r.feedback}”</blockquote>}
                {r.onBehalfBy && <p className="mt-1 text-[11px] text-fg-muted">บันทึกในนามโดย {r.onBehalfBy}</p>}
              </li>
            ))}
          </ul>
        </section>

        {d.history.length > 0 && (
          <section className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold text-fg">ประวัติรอบตรวจ</h3>
            <ul className="flex flex-col gap-1.5">
              {d.history.flatMap((c) =>
                c.rows.map((r, k) => (
                  <li key={`${c.cycleNo}-${k}`} className={`rounded-[12px] px-3 py-2 text-sm ${r.verdict === "fail" ? "bg-rose-50 dark:bg-rose-500/10" : "bg-card-inset"}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex flex-wrap items-center gap-1.5 text-fg">
                        <span className="font-semibold">รอบ {c.cycleNo}</span> · {r.name} · <KindChip label={r.kind} /> <Status verdict={r.verdict} />
                      </span>
                      <span className="flex items-center gap-2 text-xs text-fg-muted">
                        {r.at}
                        {k === 0 && (
                          <a href={c.link} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#ff5100] hover:underline">
                            ลิงก์รอบ {c.cycleNo} ↗
                          </a>
                        )}
                      </span>
                    </div>
                    {r.feedback && <blockquote className="mt-1 text-xs whitespace-pre-line text-fg-muted">“{r.feedback}”</blockquote>}
                  </li>
                ))
              )}
            </ul>
            <p className="text-xs text-fg-muted">ลิงก์รีวิวของรอบก่อนยังเปิดดูได้จากประวัติ</p>
          </section>
        )}
      </div>

      {d.options.length > 0 && (
        <div className="shrink-0 px-5 pb-4">
          <VerdictForm
            key={d.itemId}
            options={d.options}
            ids={{ projectId: d.projectId, contentId: d.contentId, taskId: d.taskId, cycleId: d.cycleId }}
            nextHref={href(p, { item: d.next?.itemId ?? "" })}
            nextTitle={d.next?.title ?? null}
            canPickReviewer={p.tab === "all"}
          />
        </div>
      )}

      {d.overall && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-4">
          <div>
            <p
              className={`text-sm font-bold ${
                d.overall.state === "passed" ? "text-emerald-700 dark:text-emerald-300" : d.overall.state === "revision" ? "text-rose-600 dark:text-rose-300" : "text-fg-muted"
              }`}
            >
              {d.overall.title}
            </p>
            {d.overall.line && <p className="mt-0.5 text-xs text-fg-muted">{d.overall.line}</p>}
          </div>
          {d.overall.state === "revision" && (
            <Link href={taskHref(p, d.taskId)} scroll={false} className="inline-flex min-h-10 items-center rounded-[12px] bg-[#ff5100] px-4 text-sm font-semibold text-white hover:bg-[#e64900]">
              ไปที่ Task เพื่อแก้และส่งใหม่
            </Link>
          )}
        </div>
      )}
    </>
  );
}

// ── Round 89: mobile / tablet (Figma 582:1479 list · 582:1624 detail) ─────────

const FOOT = {
  mine: "บันทึกผลแล้วจะเลื่อนไปงานถัดไปอัตโนมัติ",
  sent: "งานที่ผ่านครบอยู่ที่นี่ 7 วัน",
  reviewed: "ประวัติที่คุณบันทึกผล",
  all: "ทุกรอบที่ยังเปิดอยู่ในระบบ",
};

function KindVerdict({ k }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-line px-2 py-0.5 text-caption">
      <span className="font-semibold text-fg">{k.label}</span>
      <Status verdict={k.verdict} />
    </span>
  );
}

function MobileList({ p, data, showFilter }) {
  return (
    <div className="flex flex-col gap-3">
      <LibrarySearch q={p.q} baseQuery={queueQuery({ ...p, item: "" }, { q: "" })} path="/review-queue" placeholder="ค้นหา Task, รหัส, โปรเจกต์" label="ค้นหางานตรวจ" />
      <div className="grid grid-cols-2 gap-2 [&>div>button]:w-full [&>div>button]:max-w-none [&>div>button]:justify-between">
        <FilterMenu
          label={`เรียง: ${QUEUE_SORTS.find((s) => s.key === p.sort)?.label}`}
          active={false}
          options={QUEUE_SORTS.map((s) => ({ label: s.label, href: href(p, { sort: s.key, item: "" }), on: p.sort === s.key }))}
        />
        {showFilter === "status" ? (
          <FilterMenu
            label={SENT_STATUSES.find((s) => s.key === p.status)?.label ?? "ทุกสถานะ"}
            active={!!p.status}
            options={[{ label: "ทุกสถานะ", href: href(p, { status: "", item: "" }), on: !p.status }, ...SENT_STATUSES.map((s) => ({ label: s.label, href: href(p, { status: s.key, item: "" }), on: p.status === s.key }))]}
          />
        ) : (
          <FilterMenu
            label={REVIEW_TYPES.find((s) => s.key === p.type)?.label ?? "ทุกประเภท"}
            active={!!p.type}
            options={[{ label: "ทุกประเภท", href: href(p, { type: "", item: "" }), on: !p.type }, ...REVIEW_TYPES.map((s) => ({ label: s.label, href: href(p, { type: s.key, item: "" }), on: p.type === s.key }))]}
          />
        )}
      </div>
      {data.items.length === 0 ? (
        <div className="rounded-[18px] border border-line bg-card">
          <EmptyList tab={p.tab} filtered={!!(p.q || p.type || p.status)} />
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {data.items.map((i) => {
            // Needs MY verdict: a section of this round is waiting on me.
            const mine = !!i.myKind;
            const kinds = i.kinds?.length ? i.kinds : i.myKind ? [{ key: "mine", label: i.myKind, verdict: "pending" }] : [];
            return (
              <li key={i.itemId}>
                <Link
                  href={href(p, { item: i.itemId })}
                  scroll={false}
                  className={`flex flex-col gap-1.5 rounded-[16px] border p-3.5 focus-visible:outline-2 focus-visible:outline-brand-500 ${
                    mine ? "border-[#ff7a33] bg-[#fff4ec] dark:bg-brand-500/10" : "border-line bg-card"
                  }`}
                >
                  <span className="flex items-start justify-between gap-3">
                    <span className="min-w-0 text-sm font-semibold break-words text-fg">{i.title}</span>
                    <span className={`shrink-0 text-meta ${p.tab !== "sent" && p.tab !== "reviewed" && i.wait.overdue ? "text-rose-600 dark:text-rose-300" : "text-fg-muted"}`}>
                      {p.tab === "sent" || p.tab === "reviewed" ? i.sent : i.wait.text}
                    </span>
                  </span>
                  <span className="flex min-w-0 items-center gap-1.5 text-meta text-fg-muted">
                    <TypeChip type={i.type} />
                    <span className="truncate">
                      <span className="font-mono">{i.code}</span> · {i.projectName}
                    </span>
                  </span>
                  <span className="flex min-w-0 items-center gap-1.5 overflow-hidden">
                    {kinds.map((k) => (
                      <KindVerdict key={k.key} k={k} />
                    ))}
                    <span className="truncate text-meta text-fg-muted">รอบ {i.cycleNo}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <p className="px-1 text-meta text-fg-muted">
        แสดง {data.items.length} งาน · {FOOT[p.tab]} · แตะเพื่อเปิดหน้ารายละเอียด/บันทึกผล
      </p>
    </div>
  );
}

function InfoCard({ label, children }) {
  return (
    <div className="min-w-0 rounded-[14px] border border-line bg-card px-3 py-2.5">
      <dt className="text-meta text-fg-muted">{label}</dt>
      <dd className="mt-0.5 truncate text-sm font-semibold text-fg">{children}</dd>
    </div>
  );
}

function MobileDetail({ p, d }) {
  const form = d.options.length > 0;
  return (
    <div className={`flex flex-col gap-4 ${form ? "pb-80" : ""}`}>
      <PageHeader breadcrumb={[{ label: "Review Queue", href: href(p, { item: "" }) }, { label: d.title }]} title={d.title} />
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-meta text-fg-muted">
          <TypeChip type={d.type} />
          <span className="font-mono">{d.code}</span>
        </span>
        <Link href={taskHref(p, d.taskId)} scroll={false} className="inline-flex items-center gap-1 text-sm font-semibold text-[#ff5100]">
          เปิด Task <ExternalLink className="size-3.5" aria-hidden="true" />
        </Link>
      </div>
      <div>
        <h2 className="text-h2 break-words text-fg">{d.title}</h2>
        <p className="mt-0.5 text-meta text-fg-muted">{d.breadcrumb}</p>
      </div>
      <dl className="grid grid-cols-2 gap-2">
        <InfoCard label="ส่งตรวจโดย">{d.submittedBy}</InfoCard>
        <InfoCard label="ส่งเมื่อ">{d.submittedAt}</InfoCard>
        {p.tab !== "sent" && p.tab !== "reviewed" && (
          <InfoCard label="รอนานแล้ว">
            <span className={d.wait.overdue ? "text-rose-600 dark:text-rose-300" : ""}>{d.wait.text}</span>
          </InfoCard>
        )}
        <InfoCard label="รอบ">รอบที่ {d.cycleNo}</InfoCard>
      </dl>

      <section aria-label="ลิงก์รีวิว" className="flex flex-col gap-2.5 rounded-[16px] border border-line bg-card p-3.5">
        <span className="text-meta font-semibold text-fg-muted">ลิงก์รีวิว</span>
        <span className="font-mono text-xs break-all text-fg">{d.link}</span>
        <div className="grid grid-cols-2 gap-2">
          <CopyPathButton value={d.link} className="min-h-11 justify-center rounded-[12px] text-sm" />
          <a
            href={d.link}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center justify-center gap-1 rounded-[12px] bg-[#ff5100] px-3 text-sm font-semibold text-white"
          >
            เปิดลิงก์รีวิว <ExternalLink className="size-3.5" aria-hidden="true" />
          </a>
        </div>
      </section>

      {d.note && (
        <div className="rounded-[14px] border border-amber-300/60 bg-amber-50 p-3 dark:border-amber-400/30 dark:bg-amber-400/10">
          <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">ข้อความจากผู้ส่ง</p>
          <p className="mt-1 text-sm whitespace-pre-line text-fg">{d.note}</p>
        </div>
      )}

      <section className="flex flex-col gap-2">
        <h3 className="text-h3 text-fg">ผู้ตรวจในงานนี้</h3>
        <ul className="divide-y divide-line-subtle rounded-[16px] border border-line bg-card px-3.5">
          {d.reviewers.map((r) => (
            <li key={r.key} className="py-3">
              <div className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2 text-sm text-fg">
                  <KindChip label={r.kind} />
                  <span className="truncate">
                    {r.name}
                    {r.own && <span className="text-fg-muted"> (คุณ)</span>}
                  </span>
                </span>
                <span
                  className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 ${
                    r.verdict === "fail" ? "bg-rose-500/10" : r.verdict === "pass" ? "bg-emerald-500/10" : "bg-track"
                  }`}
                >
                  <Status verdict={r.verdict} />
                </span>
              </div>
              {r.feedback && <blockquote className="mt-1.5 border-l-2 border-line pl-2.5 text-sm whitespace-pre-line text-fg-muted">“{r.feedback}”</blockquote>}
              {r.onBehalfBy && <p className="mt-1 text-[11px] text-fg-muted">บันทึกในนามโดย {r.onBehalfBy}</p>}
            </li>
          ))}
        </ul>
      </section>

      {form && (
        <p className="text-meta text-fg-muted">
          {d.next ? `บันทึกแล้วเลื่อนไปงานถัดไป (${d.next.title})` : "บันทึกแล้วกลับไปที่รายการ"} · ผลจะขึ้นใน Activity ของ Task
        </p>
      )}

      {d.overall && (
        <div className="rounded-[16px] border border-line bg-card p-3.5">
          <p
            className={`text-sm font-bold ${
              d.overall.state === "passed" ? "text-emerald-700 dark:text-emerald-300" : d.overall.state === "revision" ? "text-rose-600 dark:text-rose-300" : "text-fg-muted"
            }`}
          >
            {d.overall.title}
          </p>
          {d.overall.line && <p className="mt-0.5 text-xs text-fg-muted">{d.overall.line}</p>}
        </div>
      )}

      {form && (
        <VerdictForm
          key={`m-${d.itemId}`}
          mobile
          options={d.options}
          ids={{ projectId: d.projectId, contentId: d.contentId, taskId: d.taskId, cycleId: d.cycleId }}
          nextHref={href(p, { item: d.next?.itemId ?? "" })}
          nextTitle={d.next?.title ?? null}
          canPickReviewer={p.tab === "all"}
        />
      )}
    </div>
  );
}

function Pair({ label, children }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-fg-muted">{label}</dt>
      <dd className="truncate text-sm font-medium text-fg">{children}</dd>
    </div>
  );
}

const EMPTY = {
  mine: "ไม่มีงานรอตรวจ — เยี่ยมมาก",
  sent: "ยังไม่มีงานที่คุณส่งตรวจอยู่ในขณะนี้",
  reviewed: "ยังไม่มีประวัติการตรวจ",
  all: "ไม่มีรอบตรวจที่เปิดอยู่ในระบบ",
};
function EmptyList({ tab, filtered }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 py-14 text-center">
      <ClipboardCheck className="size-8 text-fg-muted" aria-hidden="true" />
      <p className="text-sm text-fg-muted">{filtered ? "ไม่พบงานที่ตรงกับการค้นหา / ตัวกรอง" : EMPTY[tab]}</p>
    </div>
  );
}

function QueueSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-hidden="true">
      <span className="h-9 w-96 animate-pulse rounded-[10px] bg-track" />
      <div className="grid gap-4 lg:grid-cols-[420px_minmax(0,1fr)]">
        <span className="h-[560px] animate-pulse rounded-[20px] bg-track" />
        <span className="h-[560px] animate-pulse rounded-[20px] bg-track" />
      </div>
    </div>
  );
}
