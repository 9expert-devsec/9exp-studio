"use client";

// Create / Edit Task drawer. Opened from the content detail page; open state lives
// in the URL (?newTask=1 create · ?editTask=<id> edit), so Back closes it. Closing
// (×, Cancel, Escape, a successful save) removes those two params with
// replaceState (filters and an open ?task= panel stay).
//
// Step 1 · Task basics (Figma node 123:6): name + type. Types come from the catalog
// (lib/tasks/types.js); a type is selectable only if enabled AND in
// `allowedTypes` (server canCreateTask per type). In edit mode the type is shown
// but locked.
// Step 2 · Task Detail (Figma: clip 126:2318, graphic 148:1062, post 152:6,
// article 169:698, photo 169:963, production 208:185): only for types
// listed in drawer.detailTypes that have a client form here. "Add details" is
// disabled ("Coming soon") for every other type. Back keeps all values.
// Saving from Step 1 sends basics only; from Step 2 basics + details in ONE action
// (create: one atomic insert). The server re-validates everything.
//
// Round 63 — "สังกัด" card (Figma 456:3789), first on Step 1 when `drawer.scope`
// is set: a management page's create (Article / Post Management; standalone by
// default, `fixedType`) and every Post / Article edit (attach / move / detach).
// โปรเจกต์ (ไม่บังคับ) → Content (required once a project is chosen). Changing the
// project resets Content and clears an assignee / Writer who isn't eligible there
// (drawer.scope.byScope); the person list follows the chosen scope.

import { typeCapsule } from "@/lib/tasks/typeStyles";
import { useState, useTransition } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, Check, FileText, Info, Loader2, Lock, Pencil, Plus, X } from "lucide-react";
import { createTaskAction, updateTaskAction } from "@/app/(app)/projects/task-actions";
import { invalidateTaskPanel } from "@/components/tasks/panelCache";
import { withSearchParams } from "@/lib/tasks/panelUrl";
import { buttonClass } from "@/components/ui/Button";
import Drawer, { useDrawerClose } from "@/components/ui/Drawer";
import ClipDetailsStep, { emptyClipDetails } from "@/components/tasks/ClipDetailsStep";
import GraphicDetailsStep, { emptyGraphicDetails } from "@/components/tasks/GraphicDetailsStep";
import PostDetailsStep, { emptyPostDetails } from "@/components/tasks/PostDetailsStep";
import ArticleDetailsStep, { emptyArticleDetails } from "@/components/tasks/ArticleDetailsStep";
import PhotoDetailsStep, { emptyPhotoDetails } from "@/components/tasks/PhotoDetailsStep";
import ProductionDetailsStep, { emptyProductionDetails } from "@/components/tasks/ProductionDetailsStep";
import { TASK_TITLE_MAX } from "@/lib/projects/rules";
import { getTaskType, taskTypes } from "@/lib/tasks/types";
import { STANDALONE_LABEL, keepAssignee } from "@/lib/tasks/standalone";
import { FieldError, input, label } from "./ProjectForm";

const TITLE_ID = "create-task-title";

/** Step 2 forms available on the client, keyed by type (server decides via detailTypes). */
const DETAIL_FORMS = {
  // Create: Related Production pre-selected when the content has exactly one (round 45),
  // with that Production's Related.
  clip: {
    Form: ClipDetailsStep,
    empty: (drawer) => {
      const id = drawer?.defaultRelatedProduction ?? "";
      return emptyClipDetails(id, drawer?.productions?.find((p) => p.id === id)?.related ?? null);
    },
  },
  graphic: { Form: GraphicDetailsStep, empty: emptyGraphicDetails },
  post: { Form: PostDetailsStep, empty: emptyPostDetails },
  article: { Form: ArticleDetailsStep, empty: emptyArticleDetails },
  photo: { Form: PhotoDetailsStep, empty: emptyPhotoDetails },
  production: { Form: ProductionDetailsStep, empty: emptyProductionDetails },
};

/** Fields shown on Step 1 (a Step 2 save that fails on these goes back to Step 1). */
const STEP1_FIELDS = ["title", "type", "projectId", "contentId"];

/** Who the person list is about, per type (the สังกัด card's helper). */
const SCOPE_PERSON = { article: "Writer", post: "ผู้รับผิดชอบ" };

/**
 * @param {{ projectId: string, contentId: string, projectName: string,
 *           contentName: string, allowedTypes: string[],
 *           returnFocusId: string, drawer: object | null }} props
 *   drawer: queries.js loadTaskDrawer() — mode, editing, detailTypes, options, people.
 */
export default function CreateTaskDrawer({ returnFocusId, drawer, ...rest }) {
  // Open = the URL asks for it (read live, so a close is instant) AND the server
  // rendered the drawer data for it. Closing removes only ?newTask / ?editTask
  // with replaceState — no server round-trip, so the UI and the URL can never
  // disagree (round 35); every other param (filters, an open ?task= panel) stays.
  // Opening is a real navigation (a Link), which renders `drawer` on the server.
  const sp = useSearchParams();
  // Round 37: the server data must be FOR the URL's request — create data for
  // ?newTask=1, that exact task for ?editTask=<id>. A payload left from an earlier
  // drawer (closes are shallow) never opens the form with another task's values.
  const editId = sp.get("editTask");
  const urlOpen =
    (sp.get("newTask") === "1" && drawer?.mode === "create") || (!!editId && drawer?.mode === "edit" && drawer.editing?.id === editId);
  // `focus=relatedProduction` (round 45, Task Detail "เชื่อม"): open Edit on Step 2 at that field.
  const focus = sp.get("focus") ?? "";
  const close = () => {
    const { pathname, search, hash } = window.location;
    window.history.replaceState(null, "", `${pathname}${withSearchParams(search, { newTask: null, editTask: null, focus: null, fromAsset: null })}${hash}`);
  };
  return (
    <Drawer open={urlOpen && !!drawer} labelledBy={TITLE_ID} returnFocusId={returnFocusId} onClose={close} liveHold>
      {drawer && <TaskForm key={drawer.editing?.id ?? `new:${drawer.prefill?.key ?? ""}`} drawer={drawer} focus={focus} {...rest} />}
    </Drawer>
  );
}

function TaskForm({ projectId, contentId, projectName, contentName, allowedTypes, drawer, focus, pageLabel = "", fixedType = "" }) {
  const requestClose = useDrawerClose();
  const editing = drawer.editing;
  const isEdit = !!editing;
  // Round 63: the สังกัด card's choice ("" = standalone). Without a card the
  // task stays where the page put it (projectId / contentId props).
  const scope = drawer.scope ?? null;
  const [scopeProject, setScopeProject] = useState(scope?.value.projectId ?? "");
  const [scopeContent, setScopeContent] = useState(scope?.value.contentId ?? "");
  const scopeDirty = !!scope && (scopeProject !== scope.value.projectId || scopeContent !== scope.value.contentId);
  // Deep link to one Step 2 field (Task Detail → Related Production "เชื่อม").
  const focusField = isEdit && editing.type === "clip" && focus === "relatedProduction" ? focus : "";
  const [step, setStep] = useState(focusField ? 2 : 1);
  // Round 37: once Step 2 has been opened, its values are part of the save even
  // when the user goes Back and submits from Step 1 (they were silently dropped).
  // Round 80: a create started from a library item (Content Inventory "สร้างโพสต์")
  // carries that item as a Related Asset + its Related; they count as Step 2
  // values from the start, so a save from Step 1 keeps them. Nothing is written
  // before Save.
  const prefill = !isEdit && drawer.prefill && DETAIL_FORMS[drawer.prefill.type] && (!fixedType || fixedType === drawer.prefill.type) ? drawer.prefill : null;
  const [detailsOpened, setDetailsOpened] = useState(!!focusField || !!prefill);
  const [title, setTitle] = useState(editing?.title ?? "");
  const [type, setType] = useState(editing?.type ?? fixedType);
  const [details, setDetails] = useState(() =>
    editing && DETAIL_FORMS[editing.type]
      ? { ...DETAIL_FORMS[editing.type].empty(), ...editing.details, __type: editing.type }
      : prefill
        ? { ...DETAIL_FORMS[prefill.type].empty(drawer), ...prefill.details, __type: prefill.type }
        : null
  );
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [pending, startTransition] = useTransition();

  const detailForm = drawer.detailTypes.includes(type) ? DETAIL_FORMS[type] : null;
  // The chosen scope's candidates (the stored scope keeps the server's list, which
  // also flags a stored person who is no longer eligible).
  const scopeIds = (pid) => scope?.byScope[pid] ?? [];
  const people =
    scope && scopeProject !== scope.value.projectId && drawer.people[type]
      ? { ...drawer.people[type], assignee: scope.people.filter((u) => scopeIds(scopeProject).includes(u.id)) }
      : drawer.people[type];
  const chooseProject = (pid) => {
    setScopeProject(pid);
    setScopeContent("");
    // An assignee / Writer who can't work in the new scope is cleared.
    if (details?.assignee) {
      const ok = pid === scope.value.projectId ? drawer.people[type]?.assignee.map((u) => u.id) ?? [] : scopeIds(pid);
      if (!keepAssignee(details.assignee, ok)) setDetails((d) => ({ ...d, assignee: "" }));
    }
  };
  // `value` may be an updater (cur → next), for fields that change asynchronously (photo uploads).
  const setField = (field, value) =>
    setDetails((d) => ({ ...d, [field]: typeof value === "function" ? value(d[field]) : value }));

  const goToDetails = () => {
    if (!detailForm) return;
    // Switching type resets Step 2 values (they belong to one type).
    if (!details || details.__type !== type) setDetails({ ...detailForm.empty(drawer), __type: type });
    setDetailsOpened(true);
    setStep(2);
  };

  const save = (withDetails) => {
    setFormError("");
    const fd = new FormData();
    if (scope && !isEdit) {
      // Create: the card's choice IS the scope.
      fd.set("projectId", scopeProject);
      fd.set("contentId", scopeContent);
    } else {
      fd.set("projectId", projectId);
      fd.set("contentId", contentId);
    }
    if (scope && isEdit) {
      fd.set("withScope", "1");
      fd.set("targetProjectId", scopeProject);
      fd.set("targetContentId", scopeContent);
    }
    fd.set("title", title);
    if (isEdit) fd.set("taskId", editing.id);
    else fd.set("type", type);
    if (withDetails && details) {
      const payload = { ...details };
      delete payload.__type;
      delete payload.hasDetails;
      delete payload.relatedHadMultiple;
      // `folder` ({ mode, folderId }) IS posted: New / Choose / keep (server re-validates).
      fd.set("withDetails", "1");
      fd.set("details", JSON.stringify(payload));
    }

    startTransition(async () => {
      const res = await (isEdit ? updateTaskAction(fd) : createTaskAction(fd));
      if (res?.ok) {
        if (isEdit) invalidateTaskPanel(); // an open Task Detail panel refetches
        requestClose();
        return;
      }
      const fieldErrors = res?.fieldErrors ?? {};
      setErrors(fieldErrors);
      setFormError(res?.error ?? "Something went wrong.");
      // Show the step that holds the errors.
      if (STEP1_FIELDS.some((f) => fieldErrors[f])) setStep(1);
      else if (withDetails && Object.keys(fieldErrors).length) setStep(2);
    });
  };

  const onSubmit = (e) => {
    e.preventDefault();
    // Round 58.1: only THIS form's submit saves the task (never one from a nested modal).
    if (e.target !== e.currentTarget) return;
    // Step 2 values go with the save whenever Step 2 was opened for THIS type
    // (also from Step 1 after Back). Switching the type drops them.
    // Round 63: an edit that moves the task sends its (stored) Step 2 values too,
    // so a person cleared by the สังกัด card is cleared on the server.
    save((detailsOpened || (isEdit && scopeDirty)) && !!detailForm && details?.__type === type);
  };

  const heading = isEdit ? "Edit Task" : "Create Task";
  const primaryLabel = isEdit ? "Save changes" : "Create task";
  const typeInfo = getTaskType(type);
  const TypeIcon = typeInfo?.icon;

  return (
    <form onSubmit={onSubmit} noValidate className="flex h-full min-h-0 flex-col">
      <header className="flex shrink-0 items-start gap-3 border-b border-line px-5 py-5 sm:px-6">
        <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-[12px] bg-accent-soft text-brand-500">
          {isEdit ? <Pencil className="size-5" /> : <Plus className="size-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <h2 id={TITLE_ID} className="text-[22px] font-semibold leading-tight text-fg">{heading}</h2>
          <p className="mt-1 truncate text-sm text-fg-muted">
            {scope ? (
              <ScopeCrumb scope={scope} projectId={scopeProject} contentId={scopeContent} pageLabel={pageLabel} fallback={{ projectName, contentName }} />
            ) : (
              <>
                {projectName} <span aria-hidden="true">›</span>
                <span className="sr-only">,</span> {contentName}
              </>
            )}
            {isEdit && <> · TASK {editing.numberLabel}</>}
          </p>
        </div>
        <button
          type="button"
          onClick={requestClose}
          aria-label="Close"
          className="flex size-10 shrink-0 items-center justify-center rounded-[10px] border border-line text-fg-muted transition-colors hover:bg-card-inset hover:text-fg focus-visible:outline-2 focus-visible:outline-brand-500"
        >
          <X className="size-5" aria-hidden="true" />
        </button>
      </header>

      {/* relative: the containing block for absolutely positioned descendants
          (sr-only text, popovers) so they scroll and clip with this body instead
          of overflowing the dialog. */}
      <div className="relative flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto overscroll-contain px-5 py-6 sm:px-6">
        {step === 1 && scope && (
          <ScopeCard
            scope={scope}
            type={type}
            projectId={scopeProject}
            contentId={scopeContent}
            onProject={chooseProject}
            onContent={setScopeContent}
            errors={errors}
            fallback={{ projectName, contentName }}
          />
        )}
        {step === 1 && prefill && details?.__type === type && (details.relatedAssets ?? []).length > 0 && (
          <p className="rounded-[12px] border border-line bg-card-inset px-3.5 py-2.5 text-sm text-fg">
            ผูก <strong>{details.relatedAssets.map((a) => a.title).join(", ")}</strong> เป็น Related Asset แล้ว
            {details.related ? <> · Related: {details.related.name || details.related.code}</> : null}
            <span className="block text-xs text-fg-muted">ดูหรือแก้ได้ใน Step 2 · ยังไม่บันทึกจนกว่าจะกดสร้าง</span>
          </p>
        )}
        {step === 1 ? (
          <StepBasics
            isEdit={isEdit}
            fixedType={fixedType}
            title={title}
            setTitle={setTitle}
            type={type}
            setType={setType}
            allowedTypes={allowedTypes}
            errors={errors}
          />
        ) : (
          <>
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-accent-fg">Task detail</p>
              {typeInfo && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-3 py-1 text-xs font-semibold text-accent-fg">
                  <TypeIcon className="size-3.5" aria-hidden="true" />
                  {typeInfo.label}
                </span>
              )}
            </div>
            {detailForm && details && (
              <detailForm.Form
                values={details}
                setField={setField}
                errors={errors}
                projectId={scope ? scopeProject : projectId}
                isEdit={isEdit}
                options={drawer.options}
                people={people}
                folders={drawer.folders?.[type] ?? []}
                externals={drawer.externals ?? []}
                productions={drawer.productions ?? []}
                locationSuggestions={drawer.locationSuggestions ?? []}
                postWording={drawer.postWording ?? null}
                focusField={focusField}
              />
            )}
          </>
        )}
      </div>

      <footer className="shrink-0 border-t border-line bg-card px-5 py-4 sm:px-6">
        {formError && (
          <p role="alert" className="mb-3 text-sm text-danger">
            {formError}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={requestClose} className={buttonClass("outline")}>
            Cancel
          </button>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {step === 1 ? (
              <button
                type="button"
                onClick={goToDetails}
                disabled={!detailForm}
                title={detailForm ? undefined : type ? "Coming soon" : "Choose a type first"}
                className={buttonClass("outline")}
              >
                {isEdit ? "Edit details" : "Add details"}
              </button>
            ) : (
              <button type="button" onClick={() => setStep(1)} className={buttonClass("outline")}>
                <ArrowLeft className="size-4" aria-hidden="true" />
                Back
              </button>
            )}
            <button type="submit" disabled={pending} className={buttonClass("primary")}>
              {pending ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : isEdit ? (
                <Check className="size-4" aria-hidden="true" />
              ) : (
                <Plus className="size-4" aria-hidden="true" />
              )}
              {primaryLabel}
            </button>
          </div>
        </div>
      </footer>
    </form>
  );
}

/** The scope's projects, plus the task's stored one when it isn't listed (edit). */
function scopeProjects(scope, fallback) {
  const { projectId, contentId } = scope.value;
  if (!projectId || scope.projects.some((p) => p.id === projectId)) return scope.projects;
  return [{ id: projectId, name: fallback.projectName, icon: null, contents: [{ id: contentId, name: fallback.contentName }] }, ...scope.projects];
}

/** Header line: "Article Management · ไม่สังกัดโปรเจกต์" or "<Project> · <Content>". */
function ScopeCrumb({ scope, projectId, contentId, pageLabel, fallback }) {
  if (!projectId) {
    return (
      <>
        {pageLabel && <>{pageLabel} · </>}
        {STANDALONE_LABEL}
      </>
    );
  }
  const project = scopeProjects(scope, fallback).find((p) => p.id === projectId);
  const content = project?.contents.find((c) => c.id === contentId);
  return (
    <>
      {project?.name ?? "—"} · {content?.name ?? "เลือก Content"}
    </>
  );
}

/**
 * Round 63 — "สังกัด": โปรเจกต์ (ไม่บังคับ) and its Content. Native selects (the
 * lists are short; keyboard and screen readers for free). Content stays disabled
 * ("เลือกโปรเจกต์ก่อน") until a project is chosen, then it is required.
 */
function ScopeCard({ scope, type, projectId, contentId, onProject, onContent, errors, fallback }) {
  const projects = scopeProjects(scope, fallback);
  const project = projects.find((p) => p.id === projectId) ?? null;
  const who = SCOPE_PERSON[type] ?? "ผู้รับผิดชอบ";
  const typeLabel = getTaskType(type)?.label ?? type;
  return (
    <section aria-labelledby="task-scope-title" className="flex flex-col gap-4 rounded-[14px] border border-line p-4">
      <div>
        <h3 id="task-scope-title" className="text-base font-semibold text-fg">
          สังกัด
        </h3>
        <p className="mt-0.5 text-xs text-fg-muted">ไม่เลือกโปรเจกต์ = งานเดี่ยว ไม่อยู่ในโปรเจกต์ใด</p>
      </div>
      <div>
        <label htmlFor="task-scope-project" className={label}>
          โปรเจกต์ <span className="font-normal text-fg-muted">(ไม่บังคับ)</span>
        </label>
        <select
          id="task-scope-project"
          value={projectId}
          onChange={(e) => onProject(e.target.value)}
          className={input}
          aria-invalid={!!errors.projectId || undefined}
          aria-describedby="task-scope-project-error"
        >
          <option value="">— ไม่สังกัดโปรเจกต์ —</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <FieldError id="task-scope-project-error" error={errors.projectId} />
      </div>
      <div>
        <label htmlFor="task-scope-content" className={label}>
          Content {project && <span className="text-danger" aria-hidden="true">*</span>}
        </label>
        <select
          id="task-scope-content"
          value={project ? contentId : ""}
          onChange={(e) => onContent(e.target.value)}
          disabled={!project}
          required={!!project}
          className={`${input} disabled:cursor-not-allowed disabled:bg-card-inset disabled:text-fg-muted`}
          aria-invalid={!!errors.contentId || undefined}
          aria-describedby="task-scope-content-error task-scope-help"
        >
          <option value="">{project ? (project.contents.length ? "เลือก Content" : "โปรเจกต์นี้ยังไม่มี Content") : "เลือกโปรเจกต์ก่อน"}</option>
          {(project?.contents ?? []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <FieldError id="task-scope-content-error" error={errors.contentId} />
        <p id="task-scope-help" className="mt-1.5 text-xs text-fg-muted">
          {who} จะเลือกได้จากสมาชิก Studio ที่ role ทำงาน {typeLabel} ได้ · ถ้าเลือกโปรเจกต์ จะจำกัดเป็นสมาชิกโปรเจกต์นั้น
        </p>
      </div>
    </section>
  );
}

function StepBasics({ isEdit, fixedType = "", title, setTitle, type, setType, allowedTypes, errors }) {
  return (
    <>
      <p className="text-xs font-semibold uppercase tracking-wider text-accent-fg">Step 1 / Task basics</p>

      {!isEdit && (
        <div className="flex gap-3 rounded-[14px] border border-info/25 bg-info/10 p-4">
          <Info className="mt-0.5 size-5 shrink-0 text-info" aria-hidden="true" />
          <div className="text-sm">
            <p className="font-semibold text-fg">Start with the essentials</p>
            <p className="mt-1 text-fg-muted">Give your task a name and choose a type.</p>
            <p className="text-fg-muted">You can add a brief, assignee and due date later.</p>
          </div>
        </div>
      )}

      <div>
        <label htmlFor="task-title" className={label}>
          Task name <span className="text-danger" aria-hidden="true">*</span>
        </label>
        <input
          id="task-title"
          name="title"
          required
          maxLength={TASK_TITLE_MAX}
          placeholder="e.g. Edit HR onboarding video"
          autoComplete="off"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className={input}
          aria-invalid={!!errors.title || undefined}
          aria-describedby="task-title-help task-title-error"
        />
        <p id="task-title-help" className="mt-1.5 text-xs text-fg-muted">
          Use a clear name that tells your team what needs to be done.
        </p>
        <FieldError id="task-title-error" error={errors.title} />
      </div>

      <fieldset aria-describedby="task-type-help task-type-error">
        <legend className="text-sm font-medium text-fg">
          Task type <span className="text-danger" aria-hidden="true">*</span>
        </legend>
        <p id="task-type-help" className="mt-0.5 flex items-center gap-1.5 text-xs text-fg-muted">
          {isEdit ? (
            <>
              <Lock className="size-3" aria-hidden="true" />
              The type can&apos;t change after the task is created.
            </>
          ) : (
            "Choose one type of work."
          )}
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {taskTypes()
            .filter((t) => !fixedType || t.key === fixedType)
            .map((t) => (
            <TypeCard
              key={t.key}
              type={t}
              checked={type === t.key}
              onSelect={() => setType(t.key)}
              disabled={isEdit ? type !== t.key : !t.enabled || !allowedTypes.includes(t.key)}
              locked={isEdit}
            />
          ))}
        </div>
        <FieldError id="task-type-error" error={errors.type} />
      </fieldset>

      {!isEdit && (
        <div className="flex gap-3 rounded-[14px] bg-card-inset p-4">
          <FileText className="mt-0.5 size-5 shrink-0 text-fg-muted" aria-hidden="true" />
          <div className="text-sm">
            <p className="font-semibold text-fg">No need to fill everything in now</p>
            <p className="mt-0.5 text-fg-muted">Create now, or add more details before creating.</p>
          </div>
        </div>
      )}
    </>
  );
}

/**
 * One selectable type: a visually hidden native radio inside the card's label, so
 * the group gets arrow keys, Space and focus for free. Selected = accent border +
 * light accent fill + filled check circle; keyboard focus shows an outline.
 */
function TypeCard({ type, checked, onSelect, disabled, locked }) {
  const Icon = type.icon;
  const muted = disabled && !checked;
  return (
    <label
      className={`group relative flex flex-col gap-2 rounded-[14px] border border-line p-3.5 transition-colors has-[:checked]:border-brand-500 has-[:checked]:bg-accent-soft has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-500 ${
        muted ? "cursor-not-allowed opacity-55" : locked ? "cursor-default" : "cursor-pointer hover:bg-card-inset"
      }`}
    >
      <input
        type="radio"
        name="type"
        value={type.key}
        checked={checked}
        onChange={onSelect}
        disabled={disabled}
        className="sr-only"
      />
      <span className="flex items-center gap-2.5">
        <span
          aria-hidden="true"
          className={`flex size-8 shrink-0 items-center justify-center rounded-[10px] ${typeCapsule(type.key)}`}
        >
          <Icon className="size-4" />
        </span>
        <span className="min-w-0 flex-1 truncate text-sm font-semibold text-fg">{type.label}</span>
        {muted && !locked ? (
          <span className="shrink-0 rounded-full bg-track px-2 py-0.5 text-[10px] font-semibold text-fg-muted">
            {type.enabled ? "Not available" : "Coming soon"}
          </span>
        ) : muted ? null : (
          <span
            aria-hidden="true"
            className="flex size-5 shrink-0 items-center justify-center rounded-full border-2 border-line text-navy group-has-[:checked]:border-brand-500 group-has-[:checked]:bg-brand-500"
          >
            <Check className="hidden size-3 group-has-[:checked]:block" strokeWidth={3} />
          </span>
        )}
      </span>
      <span className="text-xs text-fg-muted">{type.description}</span>
    </label>
  );
}
