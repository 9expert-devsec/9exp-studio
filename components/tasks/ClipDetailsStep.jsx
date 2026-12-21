"use client";

// Create / Edit Task — Step 2 "Task Detail" for Clip (Figma node 126:2318).
// Controlled by the drawer (values + setField), so Back → Step 1 → Add details
// keeps everything. Sections (round 75 order): Video Overview (round 60: +
// ความยาวคลิป, วัตถุประสงค์คลิป) · Related Production (round 45; + File Location,
// round 75) · Brief & References · Related · Work & Assign · Reviewer Assign · Timeline.
// Candidate lists (assignee,
// reviewers) and option lists come from the server; the save re-validates all of
// it (lib/tasks/details.js).

import { useEffect } from "react";
import { PlayCircle, Timer, X } from "lucide-react";
import Combobox from "@/components/ui/Combobox";
import { DateTimeField, Field, ReferenceField, Section } from "@/components/tasks/DetailBlocks";
import PersonPicker from "@/components/tasks/PersonPicker";
import RelatedPicker from "@/components/tasks/RelatedPicker";
import RelatedProductionPicker from "@/components/tasks/RelatedProductionPicker";
import RichTextEditor from "@/components/ui/RichTextEditor";
import { FieldError, input, label } from "@/components/projects/ProjectForm";
import { WORK_LEVELS } from "@/lib/tasks/types";
import { clipFileLocation } from "@/lib/tasks/clipFlow";
import { CLIP_PURPOSES } from "@/lib/tasks/clipMeta";
import { clipRelatedAfterProductionChange } from "@/lib/tasks/related";
import PlatformIcon from "./PlatformIcon";

const FILE_LOCATION_MAX = 1000;

/**
 * Empty Step 2 values (also the shape posted as `details` JSON). A pre-selected
 * Production brings its Related along.
 */
export const emptyClipDetails = (relatedProduction = "", related = null) => ({
  videoType: "",
  platforms: [],
  fileLocation: "",
  duration: "", // ความยาวคลิป as typed: "12:30" / "12" (minutes) / "1:05:20" → details.durationSec
  purpose: "", // วัตถุประสงค์: "" | "pull" | "push" | "sell" → details.purpose
  editingRequirements: "",
  referenceUrl: "",
  related, // ONE item or null: { kind, refId, code, name, iconUrl, isInhouse } (lib/tasks/related.js)
  relatedProduction, // a Production task id of this project, or "" (round 45)
  productionLocationId: "", // round 75: which of the Production's File Locations ("" = its first)
  workLevel: "",
  assignee: "",
  contentReviewer: "",
  videoReviewer: "",
  startDate: "",
  startTime: "",
  dueDate: "",
  dueTime: "",
});

/**
 * @param {{ values: object, setField: (field: string, value: unknown) => void,
 *           errors: Record<string, string>, projectId: string, isEdit?: boolean,
 *           options: { video_type: object[], platform: object[] },
 *           people: { assignee: object[], contentReviewer: object[], videoReviewer: object[] } }} props
 */
export default function ClipDetailsStep({ values, setField, errors, projectId, isEdit = false, options, people, productions = [], focusField = "" }) {
  // Round 59: the one Clip File Location rule (lib/tasks/clipFlow.js clipFileLocation).
  const linkedLocation = clipFileLocation(
    { relatedProductionId: values.relatedProduction, fileLocation: values.fileLocation, productionLocationId: values.productionLocationId || null },
    productions.find((p) => p.id === values.relatedProduction) ?? null
  );
  // Create only: Related follows the Production until the user picks their own.
  const chooseProduction = (id) => {
    const relatedOf = (pid) => productions.find((p) => p.id === pid)?.related ?? null;
    const before = values.relatedProduction ?? "";
    setField("relatedProduction", id);
    if (!isEdit && id !== before) setField("related", (cur) => clipRelatedAfterProductionChange(cur, relatedOf(before), relatedOf(id)));
  };

  // Opened from Task Detail "เชื่อม": bring the Related Production field into view.
  useEffect(() => {
    if (focusField !== "relatedProduction") return;
    // Round 50: after the drawer's own initial focus (its effect runs after this
    // child's and would focus the first field, Video Type), so wait a frame.
    const raf = requestAnimationFrame(() => {
      document.getElementById("sec-related-production")?.scrollIntoView({ block: "start" });
      document.getElementById("clip-related-production")?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(raf);
  }, [focusField]);

  const videoTypes = options.video_type ?? [];
  const platforms = options.platform ?? [];
  const activeVideoTypes = videoTypes.filter((o) => o.active);
  const activePlatforms = platforms.filter((o) => o.active);
  const selectedVideoType = videoTypes.find((o) => o.id === values.videoType) ?? null;
  const selectedPlatforms = values.platforms.map((pid) => platforms.find((o) => o.id === pid)).filter(Boolean);
  const err = (f) => errors[f];

  return (
    <div className="flex flex-col gap-4">
      <Section id="sec-video" title="Video Overview" subtitle="Define the video format and key specs.">
        <Field id="clip-video-type" title="Video Type" required error={err("videoType")}>
          <Combobox
            id="clip-video-type"
            value={selectedVideoType}
            onChange={(o) => setField("videoType", o?.id ?? "")}
            options={activeVideoTypes}
            leadingIcon={PlayCircle}
            placeholder="Choose a video type"
            emptyText={videoTypes.length ? "No matches" : "No video types yet — ask an admin to add some."}
            listLabel="Video types"
            invalid={!!err("videoType")}
            describedBy="clip-video-type-error"
          />
        </Field>
        <Field id="clip-platforms" title="Platform (Target)" required error={err("platforms")}>
          <Combobox
            id="clip-platforms"
            multiple
            value={selectedPlatforms}
            onChange={(list) => setField("platforms", list.map((o) => o.id))}
            options={activePlatforms}
            renderOption={(o) => (
              <>
                <PlatformIcon icon={o.icon} />
                {o.label}
              </>
            )}
            renderChip={(o) => (
              <>
                <PlatformIcon icon={o.icon} size={16} />
                <span className="truncate">{o.label}</span>
              </>
            )}
            placeholder="Choose platforms"
            emptyText={platforms.length ? "No more platforms" : "No platforms yet — ask an admin to add some."}
            listLabel="Platforms"
            invalid={!!err("platforms")}
            describedBy="clip-platforms-error"
          />
        </Field>
        <Field
          id="clip-duration"
          title="ความยาวคลิป (Optional)"
          error={err("duration")}
          hint="นาที:วินาที เช่น 12:30 · ใส่แค่ตัวเลข = นาที · เกินชั่วโมงใช้ ชม.:นาที:วินาที"
        >
          <div className="relative">
            <Timer className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-muted" aria-hidden="true" />
            <input
              id="clip-duration"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              maxLength={10}
              placeholder="12:30"
              value={values.duration ?? ""}
              onChange={(e) => setField("duration", e.target.value)}
              className={`${input} pl-9`}
              aria-invalid={!!err("duration") || undefined}
              aria-describedby="clip-duration-error"
            />
          </div>
        </Field>
        <PurposeField value={values.purpose ?? ""} onChange={(v) => setField("purpose", v)} error={err("purpose")} />
      </Section>

      {/* Round 75: Related Production is the 2nd card, and File Location lives here. */}
      <Section id="sec-related-production" title="Related Production" subtitle="The shoot this clip is edited from.">
        <Field
          id="clip-related-production"
          title="Production task"
          error={err("relatedProduction")}
          hint="When it's marked เสร็จสมบูรณ์, this clip moves from รอ Source to รอตัดต่อ automatically."
        >
          <RelatedProductionPicker
            id="clip-related-production"
            productions={productions}
            value={values.relatedProduction ?? ""}
            onChange={chooseProduction}
            error={err("relatedProduction")}
          />
        </Field>
        <ClipLocationField linked={linkedLocation} values={values} setField={setField} error={err("fileLocation")} />
      </Section>

      <Section id="sec-brief" title="Brief & References" subtitle="Tell what it should be about and how it should look.">
        <div>
          <p id="clip-requirements-label" className={label}>Editing Requirements</p>
          <RichTextEditor
            id="clip-requirements"
            value={values.editingRequirements}
            onChange={(html) => setField("editingRequirements", html)}
            labelledBy="clip-requirements-label"
            describedBy="clip-requirements-error"
            invalid={!!err("editingRequirements")}
          />
          <FieldError id="clip-requirements-error" error={err("editingRequirements")} />
        </div>
        <ReferenceField
          id="clip-reference"
          value={values.referenceUrl}
          onChange={(v) => setField("referenceUrl", v)}
          error={err("referenceUrl")}
        />
      </Section>

      <Section id="sec-related" title="Related" subtitle="Link this task to a course, program or skill.">
        <RelatedPicker
          id="clip-related"
          projectId={projectId}
          value={values.related}
          onChange={(s) => setField("related", s)}
          error={err("related")}
          legacyNote={!!values.relatedHadMultiple}
        />
      </Section>

      <Section id="sec-work" title="Work & Assign" subtitle="Set the difficulty and who does the work.">
        <Field id="clip-work-level" title="Work Level" required error={err("workLevel")}>
          <select
            id="clip-work-level"
            value={values.workLevel}
            onChange={(e) => setField("workLevel", e.target.value)}
            className={input}
            aria-invalid={!!err("workLevel") || undefined}
            aria-describedby="clip-work-level-error"
          >
            <option value="" disabled>
              Choose a work level
            </option>
            {WORK_LEVELS.map((w) => (
              <option key={w.key} value={w.key}>
                {w.label}
              </option>
            ))}
          </select>
        </Field>
        <Field id="clip-assignee" title="Assign to" error={err("assignee")}>
          <PersonPicker
            id="clip-assignee"
            people={people.assignee}
            value={values.assignee}
            onChange={(v) => setField("assignee", v)}
            error={err("assignee")}
            emptyText="No project members work on clips"
          />
        </Field>
      </Section>

      <Section id="sec-review" title="Reviewer Assign" subtitle="Who checks the content and the video.">
        <Field id="clip-content-review" title="Content Review" error={err("contentReviewer")}>
          <PersonPicker
            id="clip-content-review"
            people={people.contentReviewer}
            value={values.contentReviewer}
            onChange={(v) => setField("contentReviewer", v)}
            error={err("contentReviewer")}
            emptyText="No project members can review content"
          />
        </Field>
        <Field id="clip-video-review" title="Video Review" error={err("videoReviewer")}>
          <PersonPicker
            id="clip-video-review"
            people={people.videoReviewer}
            value={values.videoReviewer}
            onChange={(v) => setField("videoReviewer", v)}
            error={err("videoReviewer")}
            emptyText="No project members can review video"
          />
        </Field>
      </Section>

      <Section id="sec-timeline" title="Timeline" subtitle="When the work starts and is due.">
        <DateTimeField
          id="clip-start"
          title="Start Date"
          date={values.startDate}
          time={values.startTime}
          onDate={(v) => setField("startDate", v)}
          onTime={(v) => setField("startTime", v)}
          error={err("startAt")}
          hint="Time defaults to 09:00 (Bangkok)."
        />
        <DateTimeField
          id="clip-due"
          title="Due Date"
          date={values.dueDate}
          time={values.dueTime}
          min={values.startDate}
          onDate={(v) => setField("dueDate", v)}
          onTime={(v) => setField("dueTime", v)}
          error={err("dueAt")}
          hint="Time defaults to 18:00 (Bangkok)."
        />
      </Section>
    </div>
  );
}

/**
 * Round 60: วัตถุประสงค์คลิป — single choice, optional (no option checked = none),
 * cleared with ×. Every Video Type may use it.
 */
function PurposeField({ value, onChange, error }) {
  return (
    <fieldset className="relative min-w-0" aria-describedby="clip-purpose-error">
      <legend className={label}>วัตถุประสงค์คลิป (Optional)</legend>
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label="ล้างวัตถุประสงค์คลิป"
          className="absolute -top-1.5 right-0 inline-flex min-h-8 items-center gap-1 rounded-full px-2 text-xs text-fg-muted transition-colors hover:bg-card-inset hover:text-fg focus-visible:outline-2 focus-visible:outline-brand-500"
        >
          <X className="size-3.5" aria-hidden="true" />
          ล้าง
        </button>
      )}
      <div role="radiogroup" aria-label="วัตถุประสงค์คลิป" className="grid grid-cols-3 gap-1 rounded-[12px] border border-line p-1">
        {CLIP_PURPOSES.map((o) => (
          <label
            key={o.key}
            className="flex min-h-12 cursor-pointer flex-col items-center justify-center rounded-[10px] border border-transparent px-2 py-1.5 text-center text-fg-muted transition-colors hover:text-fg has-[:checked]:border-brand-500 has-[:checked]:bg-accent-soft has-[:checked]:text-accent-fg has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand-500"
          >
            <input
              type="radio"
              name="clip-purpose"
              value={o.key}
              checked={value === o.key}
              onChange={() => onChange(o.key)}
              className="sr-only"
            />
            <span className="text-sm font-semibold">{o.label}</span>
            <span className="mt-0.5 text-[11px] leading-tight">{o.hint}</span>
          </label>
        ))}
      </div>
      <FieldError id="clip-purpose-error" error={error} />
    </fieldset>
  );
}

/**
 * Round 75 — the Clip's File Location, inside the Related Production card:
 *   linked, 1 location   → read-only "File Location · จาก Production"
 *   linked, 2+ locations → choose which one (1, 2, 3…; stored as productionLocationId)
 *   linked, none yet     → "Production ยังไม่มี File Location"
 *   not linked           → the Clip's own File Location input, as before
 * If the chosen one was removed from the Production: location 1 + a small hint.
 */
function ClipLocationField({ linked, values, setField, error }) {
  if (!linked.fromProduction) {
    return (
      <Field id="clip-file-location" title="File Location" error={error}>
        <textarea
          id="clip-file-location"
          rows={2}
          maxLength={FILE_LOCATION_MAX}
          placeholder="Path or link to the source files"
          value={values.fileLocation}
          onChange={(e) => setField("fileLocation", e.target.value)}
          className={`${input} resize-y`}
          aria-invalid={!!error || undefined}
          aria-describedby="clip-file-location-error"
        />
      </Field>
    );
  }
  if (linked.count > 1) {
    return (
      <Field id="clip-production-location" title="File Location · จาก Production" hint={linked.fellBack ? "ที่เลือกไว้ถูกลบออกจาก Production แล้ว — ใช้ที่ 1 แทน" : "Production นี้มีหลาย File Location — เลือกที่ใช้กับคลิปนี้"}>
        <select
          id="clip-production-location"
          value={linked.id ?? ""}
          onChange={(e) => setField("productionLocationId", e.target.value)}
          className={`${input} font-mono text-sm`}
        >
          {linked.options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.number} · {o.value}
            </option>
          ))}
        </select>
      </Field>
    );
  }
  return (
    <div className="min-w-0">
      <p className={label}>
        File Location <span className="font-normal text-fg-muted">· จาก Production</span>
      </p>
      <p className={`rounded-[10px] border border-line bg-card-inset px-3 py-2.5 text-sm ${linked.value ? "break-all font-mono text-fg" : "text-fg-muted"}`}>
        {linked.value || "Production ยังไม่มี File Location"}
      </p>
    </div>
  );
}
