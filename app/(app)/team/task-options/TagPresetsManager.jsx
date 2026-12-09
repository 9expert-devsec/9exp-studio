"use client";

// Task Options → Tag Presets (round 62, superadmin): named tag sets for YouTube
// Posts, optionally tied to courses / programs / skills (the task Related picker
// and icons). A Post's "เลือก Preset" lists the presets matching its Related
// first and MERGES the picked tags. Table: order, name, tag count, related chips,
// Active, Edit / Delete. Every action is re-checked server-side (./actions.js).

import { useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Loader2, Pencil, Plus, Tags, Trash2, X } from "lucide-react";
import Modal from "@/components/ui/Modal";
import MsdbIcon from "@/components/tasks/MsdbIcon";
import RelatedPicker from "@/components/tasks/RelatedPicker";
import TagInput from "@/components/tasks/TagInput";
import { btnDanger, btnPrimary, btnRow, btnSecondary, card, errorText, input, label, pill, td, th } from "@/components/team/styles";
import { PRESET_NAME_MAX } from "@/lib/tasks/postWording";
import { deletePresetAction, movePresetAction, savePresetAction, searchPresetRelatedAction, togglePresetAction } from "./actions";
import OptionTabs from "./OptionTabs";
import { ActiveSwitch } from "./PlaylistsManager";

const relKey = (r) => `${r.kind}:${r.refId}`;

function RelatedChip({ r, onRemove }) {
  return (
    <span className="inline-flex max-w-56 items-center gap-1.5 rounded-full border border-line py-0.5 pl-1.5 pr-1 text-xs text-fg">
      <MsdbIcon url={r.iconUrl} code={r.code} name={r.name} />
      <span className="truncate">{r.name}</span>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`ลบ ${r.name}`}
          className="flex size-5 shrink-0 items-center justify-center rounded-full text-fg-muted hover:bg-card-inset hover:text-fg focus-visible:outline-2 focus-visible:outline-brand-500"
        >
          <X className="size-3" aria-hidden="true" />
        </button>
      )}
    </span>
  );
}

/** @param {{ tabs: object[], current: string, presets: { id, name, tags, related, active }[] }} props */
export default function TagPresetsManager({ tabs, current, presets }) {
  const [modal, setModal] = useState(null); // { type: "add" | "edit" | "delete", preset? }
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const close = () => setModal(null);

  const run = (action, fields) => {
    setError("");
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) fd.set(k, v);
    startTransition(async () => {
      const res = await action(fd);
      if (!res?.ok) setError(res?.error ?? "Something went wrong.");
    });
  };

  return (
    <section aria-labelledby="options-heading" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="options-heading" className="text-lg font-semibold text-fg">Task Options</h2>
          <p className="text-sm text-fg-muted">Tag sets for YouTube Posts. Presets linked to a Post&apos;s Related show first as “แนะนำ”.</p>
        </div>
        <button type="button" onClick={() => setModal({ type: "add" })} className={btnPrimary}>
          <Plus className="size-4" aria-hidden="true" />
          Add tag preset
        </button>
      </div>

      <OptionTabs tabs={tabs} current={current} />
      <p role="alert" className={error ? errorText : "sr-only"}>{error}</p>

      {presets.length === 0 ? (
        <div className={`${card} flex flex-col items-center gap-3 px-6 py-14 text-center`}>
          <span className="flex size-12 items-center justify-center rounded-[18px] bg-accent-soft text-brand-500">
            <Tags className="size-6" aria-hidden="true" />
          </span>
          <p className="text-sm text-fg-muted">No tag presets yet.</p>
        </div>
      ) : (
        <div className={`${card} overflow-x-auto`}>
          <table className="w-full min-w-[720px] max-lg:[&_tr>*:first-child]:sticky max-lg:[&_tr>*:first-child]:left-0 max-lg:[&_tr>*:first-child]:z-[1] max-lg:[&_tr>*:first-child]:bg-card relative">
            <thead className="border-b border-line">
              <tr>
                <th scope="col" className={`${th} w-24`}>Order</th>
                <th scope="col" className={th}>Name</th>
                <th scope="col" className={th}>Tags</th>
                <th scope="col" className={th}>Related</th>
                <th scope="col" className={th}>Active</th>
                <th scope="col" className={`${th} text-right`}>Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-subtle">
              {presets.map((p, i) => (
                <tr key={p.id}>
                  <td className={td}>
                    <span className="flex gap-1">
                      <button type="button" disabled={pending || i === 0} onClick={() => run(movePresetAction, { id: p.id, direction: "up" })} className={btnRow} aria-label={`Move ${p.name} up`}>
                        <ArrowUp className="size-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={pending || i === presets.length - 1}
                        onClick={() => run(movePresetAction, { id: p.id, direction: "down" })}
                        className={btnRow}
                        aria-label={`Move ${p.name} down`}
                      >
                        <ArrowDown className="size-3.5" aria-hidden="true" />
                      </button>
                    </span>
                  </td>
                  <td className={td}>
                    <span className="font-medium text-fg">{p.name}</span>
                  </td>
                  <td className={td}>
                    <span className={pill.slate} title={p.tags.join(", ")}>
                      {p.tags.length} {p.tags.length === 1 ? "tag" : "tags"}
                    </span>
                  </td>
                  <td className={td}>
                    {p.related.length ? (
                      <span className="flex flex-wrap gap-1">
                        {p.related.map((r) => (
                          <RelatedChip key={relKey(r)} r={r} />
                        ))}
                      </span>
                    ) : (
                      <span className="text-sm text-fg-muted">—</span>
                    )}
                  </td>
                  <td className={td}>
                    <ActiveSwitch on={p.active} label={p.name} disabled={pending} onClick={() => run(togglePresetAction, { id: p.id })} />
                  </td>
                  <td className={`${td} text-right`}>
                    <span className="flex justify-end gap-1">
                      <button type="button" onClick={() => setModal({ type: "edit", preset: p })} className={btnRow} aria-label={`Edit ${p.name}`}>
                        <Pencil className="size-3.5" aria-hidden="true" />
                        Edit
                      </button>
                      <button type="button" onClick={() => setModal({ type: "delete", preset: p })} className={`${btnRow} hover:text-danger`} aria-label={`Delete ${p.name}`}>
                        <Trash2 className="size-3.5" aria-hidden="true" />
                        Delete
                      </button>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={modal?.type === "add"} onClose={close} title="Add tag preset" size="md">
        {modal?.type === "add" && <PresetForm onDone={close} />}
      </Modal>
      <Modal open={modal?.type === "edit"} onClose={close} title="Edit tag preset" size="md">
        {modal?.type === "edit" && <PresetForm preset={modal.preset} onDone={close} />}
      </Modal>
      <Modal open={modal?.type === "delete"} onClose={close} closeOnBackdrop title="Delete tag preset?" description={modal?.type === "delete" ? `“${modal.preset.name}” will be permanently deleted. Tags already on Posts stay.` : undefined}>
        {modal?.type === "delete" && <DeletePreset preset={modal.preset} onDone={close} />}
      </Modal>
    </section>
  );
}

function PresetForm({ preset, onDone }) {
  const [name, setName] = useState(preset?.name ?? "");
  const [tags, setTags] = useState(preset?.tags ?? []);
  const [related, setRelated] = useState(preset?.related ?? []);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  // The Related picker holds ONE pick; each pick is added to the list, then cleared.
  const addRelated = (r) => {
    if (r && !related.some((x) => relKey(x) === relKey(r))) setRelated([...related, r]);
  };

  const onSubmit = (e) => {
    e.preventDefault();
    setError("");
    const fd = new FormData();
    if (preset) fd.set("id", preset.id);
    fd.set("name", name);
    fd.set("tags", JSON.stringify(tags));
    fd.set("related", JSON.stringify(related.map((r) => ({ kind: r.kind, refId: r.refId }))));
    startTransition(async () => {
      const res = await savePresetAction(fd);
      if (res?.ok) onDone();
      else setError(res?.error ?? "Something went wrong.");
    });
  };

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <div>
        <label htmlFor="preset-name" className={label}>Name</label>
        <input id="preset-name" required maxLength={PRESET_NAME_MAX} value={name} onChange={(e) => setName(e.target.value)} className={input} autoComplete="off" />
      </div>
      <div>
        <p id="preset-tags-label" className={label}>
          Tags <span className="text-danger" aria-hidden="true">*</span>
        </p>
        <TagInput id="preset-tags" value={tags} onChange={setTags} labelledBy="preset-tags-label" />
        <p className="mt-1.5 text-xs text-fg-muted">Enter หรือ , เพื่อเพิ่ม · วาง “a, b, c” ได้ · ตัด # และแท็กซ้ำให้อัตโนมัติ</p>
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className={label}>Related (Optional)</legend>
        <p className="-mt-1 text-xs text-fg-muted">Posts whose Related is one of these see this preset first (“แนะนำ”).</p>
        {related.length > 0 && (
          <span className="flex flex-wrap gap-1.5">
            {related.map((r) => (
              <RelatedChip key={relKey(r)} r={r} onRemove={() => setRelated(related.filter((x) => relKey(x) !== relKey(r)))} />
            ))}
          </span>
        )}
        <RelatedPicker id="preset-related" value={null} onChange={addRelated} search={searchPresetRelatedAction} />
      </fieldset>
      <p role="alert" className={`min-h-5 ${errorText}`}>{error}</p>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onDone} className={btnSecondary}>Cancel</button>
        <button type="submit" disabled={pending || !name.trim() || tags.length === 0} className={btnPrimary}>
          {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          {preset ? "Save changes" : "Add"}
        </button>
      </div>
    </form>
  );
}

function DeletePreset({ preset, onDone }) {
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const confirm = () => {
    setError("");
    const fd = new FormData();
    fd.set("id", preset.id);
    startTransition(async () => {
      const res = await deletePresetAction(fd);
      if (res?.ok) onDone();
      else setError(res?.error ?? "Something went wrong.");
    });
  };
  return (
    <div className="flex flex-col gap-4">
      <p role="alert" className={`min-h-5 ${errorText}`}>{error}</p>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onDone} className={btnSecondary} data-autofocus>
          Cancel
        </button>
        <button type="button" onClick={confirm} disabled={pending} className={btnDanger}>
          {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          Delete
        </button>
      </div>
    </div>
  );
}
