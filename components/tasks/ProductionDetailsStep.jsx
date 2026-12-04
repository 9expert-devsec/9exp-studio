"use client";

// Create / Edit Task — Step 2 "Task Detail" for Production (Figma 208:185, rounds
// 38 / 59). Controlled by the drawer (values + setField). Cards: Idea Content
// (Brief · Idea = scriptUrl; round 60: Note = recordUrl removed) ·
// Related · Roles & Assignments · ช่วงเวลางาน · Location · File Location (Edit only,
// round 75). The save re-validates
// everything (lib/tasks/details.js parseProductionDetails).
//   - Videographer: one or more accounts whose role may do Production; the FIRST
//     one becomes the task's assignee.
//   - ผู้ดำเนินรายการหลัก (ONE person since round 78) / ผู้ร่วมดำเนินรายการ (Optional; round 78 name) (round 59; stored as
//     presenters / presentersSecondary): accounts (any active one) or external
//     people typed by name — saved for reuse when the task is saved.
//   - Start / Due Date = the task's start / due (09:00 / 18:00 Bangkok).
//   - สถานที่ถ่ายทำ: REQUIRED, ≥ 1 (components/tasks/LocationPicker.jsx).
// Round 59: no นัดถ่าย here — shoot sessions are set from the Status card /
// Work Plan tab dialog ("ตั้งวันถ่ายทำ").

import { DateTimeField, Field, ReferenceField, Section } from "@/components/tasks/DetailBlocks";
import MultiPersonPicker from "@/components/tasks/MultiPersonPicker";
import RelatedPicker from "@/components/tasks/RelatedPicker";
import RichTextEditor from "@/components/ui/RichTextEditor";
import { FieldError, label } from "@/components/projects/ProjectForm";
import { PRODUCTION_PEOPLE_MAX } from "@/lib/tasks/production";
import LocationPicker from "@/components/tasks/LocationPicker";
import FileLocationList from "@/components/tasks/FileLocationList";

/** Empty Step 2 values (also the shape posted as `details` JSON). */
export const emptyProductionDetails = () => ({
  brief: "",
  scriptUrl: "",
  related: null,
  videographers: [], // [{ kind: "user", id }]
  presenters: [], // ผู้ดำเนินรายการหลัก: [{ kind: "user" | "external", id } | { kind: "external", name }]
  presentersSecondary: [], // ผู้ร่วมดำเนินรายการ (same shape)
  startDate: "",
  startTime: "",
  dueDate: "",
  dueTime: "",
  locations: [], // สถานที่ถ่ายทำ (round 59)
});

/**
 * Posted as-is: videographers and presenters as picker entries (the server
 * reads both shapes — lib/tasks/production.js readProductionPeople).
 * @param {{ values: object, setField: (field: string, value: unknown) => void,
 *           errors: Record<string, string>, projectId: string, externals?: object[],
 *           people: { videographer: object[], presenter: object[] },
 *           locationSuggestions?: { label: string, count: number }[] }} props
 */
export default function ProductionDetailsStep({ values, setField, errors, projectId, people, externals = [], locationSuggestions = [] }) {
  const err = (f) => errors[f];
  return (
    <div className="flex flex-col gap-4">
      <Section id="sec-production-brief" title="Idea Content" subtitle="Tell what should be about and how it should look.">
        <div>
          <p id="production-brief-label" className={label}>Brief</p>
          <RichTextEditor
            id="production-brief"
            value={values.brief}
            onChange={(html) => setField("brief", html)}
            labelledBy="production-brief-label"
            describedBy="production-brief-error"
            invalid={!!err("brief")}
          />
          <FieldError id="production-brief-error" error={err("brief")} />
        </div>
        <ReferenceField
          id="production-script"
          title="Idea"
          value={values.scriptUrl}
          onChange={(v) => setField("scriptUrl", v)}
          error={err("scriptUrl")}
        />
      </Section>

      <Section id="sec-production-related" title="Related" subtitle="Link this task to a course, program or skill.">
        <RelatedPicker
          id="production-related"
          projectId={projectId}
          value={values.related}
          onChange={(s) => setField("related", s)}
          error={err("related")}
          legacyNote={!!values.relatedHadMultiple}
        />
      </Section>

      <Section id="sec-production-roles" title="Roles & Assignments" subtitle="Who films and who presents. The first videographer is the task's assignee.">
        <Field id="production-videographers" title="Videographer" error={err("videographers")}>
          <MultiPersonPicker
            id="production-videographers"
            people={people.videographer ?? []}
            value={values.videographers ?? []}
            onChange={(next) => setField("videographers", next)}
            max={PRODUCTION_PEOPLE_MAX}
            error={err("videographers")}
            emptyText="No project members work on production"
          />
        </Field>
        <Field id="production-presenters" title="ผู้ดำเนินรายการหลัก" error={err("presenters")}>
          <MultiPersonPicker
            id="production-presenters"
            people={people.presenter ?? []}
            externals={externals}
            allowExternal
            value={values.presenters ?? []}
            onChange={(next) => setField("presenters", next)}
            single
            error={err("presenters")}
          />
        </Field>
        <Field id="production-presenters-secondary" title="ผู้ร่วมดำเนินรายการ (Optional)" error={err("presentersSecondary")}>
          <MultiPersonPicker
            id="production-presenters-secondary"
            people={people.presenter ?? []}
            externals={externals}
            allowExternal
            value={values.presentersSecondary ?? []}
            onChange={(next) => setField("presentersSecondary", next)}
            max={PRODUCTION_PEOPLE_MAX}
            error={err("presentersSecondary")}
          />
        </Field>
      </Section>

      {/* Stacked like Graphic: date + time side by side need the full drawer width. */}
      <Section id="sec-production-schedule" title="ช่วงเวลางาน" subtitle="ใช้คำนวณกำหนดส่งและแสดงในปฏิทิน">
        <div className="flex flex-col gap-4">
          <DateTimeField
            id="production-start"
            title="Start Date"
            date={values.startDate}
            time={values.startTime}
            onDate={(v) => setField("startDate", v)}
            onTime={(v) => setField("startTime", v)}
            error={err("startAt")}
            hint="Time defaults to 09:00 (Bangkok)."
          />
          <DateTimeField
            id="production-due"
            title="Due Date"
            date={values.dueDate}
            time={values.dueTime}
            min={values.startDate}
            onDate={(v) => setField("dueDate", v)}
            onTime={(v) => setField("dueTime", v)}
            error={err("dueAt")}
            hint="Time defaults to 18:00 (Bangkok)."
          />
        </div>
      </Section>
      <Section id="sec-production-location" title="Location" subtitle="สถานที่ถ่ายทำ เพิ่มได้หลายแห่ง">
        <Field id="production-locations" title="สถานที่ถ่ายทำ" required error={err("locations")}>
          <LocationPicker
            id="production-locations"
            value={values.locations ?? []}
            onChange={(next) => setField("locations", next)}
            suggestions={locationSuggestions}
            error={err("locations")}
          />
        </Field>
      </Section>
      {/* Round 75: Edit Task only (values.fileLocations comes from the stored task):
          every File Location, numbered, each copyable; more can be added. Set first at
          "ลงการ์ดแล้ว"; the save logs the change in Activity. */}
      {Array.isArray(values.fileLocations) && (
        <Section id="sec-production-files" title="File Location" subtitle="ไฟล์ที่ถ่ายแล้ว · เพิ่มได้หลายที่ ที่ 1 ใช้เป็นค่าหลัก">
          <div>
            <FileLocationList
              id="production-file-locations"
              value={values.fileLocations}
              onChange={(next) => setField("fileLocations", next)}
              requireFirst={values.fileLocations.length > 0}
              invalid={!!err("fileLocations")}
              describedBy="production-file-locations-error"
            />
            <FieldError id="production-file-locations-error" error={err("fileLocations")} />
          </div>
        </Section>
      )}
    </div>
  );
}
