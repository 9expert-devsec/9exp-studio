"use client";

// Task Options → Playlist (round 62, superadmin): the Post playlists (YouTube
// wording). Add, rename, Active toggle, ↑/↓ order, "N tasks" usage, delete only
// while unused (else deactivate). New names are usually created from a Post on
// save. Every action is re-checked server-side (./actions.js).

import { useState, useTransition } from "react";
import { ArrowDown, ArrowUp, ListVideo, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import Modal from "@/components/ui/Modal";
import { btnDanger, btnPrimary, btnRow, btnSecondary, card, errorText, input, label, pill, td, th } from "@/components/team/styles";
import { PLAYLIST_NAME_MAX } from "@/lib/tasks/postWording";
import {
  createPlaylistAction,
  deletePlaylistAction,
  movePlaylistAction,
  renamePlaylistAction,
  togglePlaylistAction,
} from "./actions";
import OptionTabs from "./OptionTabs";

export function ActiveSwitch({ on, label: name, disabled, onClick }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={`${name} active`}
      disabled={disabled}
      onClick={onClick}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:opacity-60 ${on ? "bg-brand-500" : "bg-track"}`}
    >
      <span aria-hidden="true" className={`inline-block size-5 rounded-full bg-white shadow transition-transform ${on ? "translate-x-5.5" : "translate-x-0.5"}`} />
    </button>
  );
}

/** @param {{ tabs: object[], current: string, playlists: { id, name, active, usedBy }[] }} props */
export default function PlaylistsManager({ tabs, current, playlists }) {
  const [modal, setModal] = useState(null); // { type: "add" | "edit" | "delete", playlist? }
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
          <p className="text-sm text-fg-muted">Playlists for YouTube Posts. People can also add a new one from a Post. Inactive playlists leave the picker but stay on tasks.</p>
        </div>
        <button type="button" onClick={() => setModal({ type: "add" })} className={btnPrimary}>
          <Plus className="size-4" aria-hidden="true" />
          Add playlist
        </button>
      </div>

      <OptionTabs tabs={tabs} current={current} />
      <p role="alert" className={error ? errorText : "sr-only"}>{error}</p>

      {playlists.length === 0 ? (
        <div className={`${card} flex flex-col items-center gap-3 px-6 py-14 text-center`}>
          <span className="flex size-12 items-center justify-center rounded-[18px] bg-accent-soft text-brand-500">
            <ListVideo className="size-6" aria-hidden="true" />
          </span>
          <p className="text-sm text-fg-muted">No playlists yet.</p>
        </div>
      ) : (
        <div className={`${card} overflow-x-auto`}>
          <table className="w-full min-w-[560px] max-lg:[&_tr>*:first-child]:sticky max-lg:[&_tr>*:first-child]:left-0 max-lg:[&_tr>*:first-child]:z-[1] max-lg:[&_tr>*:first-child]:bg-card relative">
            <thead className="border-b border-line">
              <tr>
                <th scope="col" className={`${th} w-24`}>Order</th>
                <th scope="col" className={th}>Name</th>
                <th scope="col" className={th}>Active</th>
                <th scope="col" className={`${th} text-right`}>Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-subtle">
              {playlists.map((p, i) => (
                <tr key={p.id}>
                  <td className={td}>
                    <span className="flex gap-1">
                      <button type="button" disabled={pending || i === 0} onClick={() => run(movePlaylistAction, { id: p.id, direction: "up" })} className={btnRow} aria-label={`Move ${p.name} up`}>
                        <ArrowUp className="size-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={pending || i === playlists.length - 1}
                        onClick={() => run(movePlaylistAction, { id: p.id, direction: "down" })}
                        className={btnRow}
                        aria-label={`Move ${p.name} down`}
                      >
                        <ArrowDown className="size-3.5" aria-hidden="true" />
                      </button>
                    </span>
                  </td>
                  <td className={td}>
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-fg">{p.name}</span>
                      {p.usedBy > 0 && (
                        <span className={pill.slate}>
                          {p.usedBy} {p.usedBy === 1 ? "task" : "tasks"}
                        </span>
                      )}
                    </span>
                  </td>
                  <td className={td}>
                    <ActiveSwitch on={p.active} label={p.name} disabled={pending} onClick={() => run(togglePlaylistAction, { id: p.id })} />
                  </td>
                  <td className={`${td} text-right`}>
                    <span className="flex justify-end gap-1">
                      <button type="button" onClick={() => setModal({ type: "edit", playlist: p })} className={btnRow} aria-label={`Rename ${p.name}`}>
                        <Pencil className="size-3.5" aria-hidden="true" />
                        Rename
                      </button>
                      <button type="button" onClick={() => setModal({ type: "delete", playlist: p })} className={`${btnRow} hover:text-danger`} aria-label={`Delete ${p.name}`}>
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

      <Modal open={modal?.type === "add"} onClose={close} title="Add playlist">
        {modal?.type === "add" && <NameForm onDone={close} />}
      </Modal>
      <Modal open={modal?.type === "edit"} onClose={close} title="Rename playlist" description="Tasks keep the playlist — the new name shows on all of them.">
        {modal?.type === "edit" && <NameForm playlist={modal.playlist} onDone={close} />}
      </Modal>
      <Modal
        open={modal?.type === "delete"}
        onClose={close}
        closeOnBackdrop
        title="Delete playlist?"
        description={
          modal?.type === "delete"
            ? modal.playlist.usedBy > 0
              ? `“${modal.playlist.name}” is used by ${modal.playlist.usedBy} ${modal.playlist.usedBy === 1 ? "task" : "tasks"}, so it can't be deleted. Deactivate it instead.`
              : `“${modal.playlist.name}” will be permanently deleted.`
            : undefined
        }
      >
        {modal?.type === "delete" && <DeletePlaylist playlist={modal.playlist} onDone={close} />}
      </Modal>
    </section>
  );
}

function NameForm({ playlist, onDone }) {
  const [name, setName] = useState(playlist?.name ?? "");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const onSubmit = (e) => {
    e.preventDefault();
    setError("");
    const fd = new FormData();
    fd.set("name", name);
    if (playlist) fd.set("id", playlist.id);
    startTransition(async () => {
      const res = await (playlist ? renamePlaylistAction(fd) : createPlaylistAction(fd));
      if (res?.ok) onDone();
      else setError(res?.error ?? "Something went wrong.");
    });
  };
  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <div>
        <label htmlFor="playlist-name" className={label}>Name</label>
        <input id="playlist-name" required maxLength={PLAYLIST_NAME_MAX} value={name} onChange={(e) => setName(e.target.value)} className={input} autoComplete="off" />
      </div>
      <p role="alert" className={`min-h-5 ${errorText}`}>{error}</p>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onDone} className={btnSecondary}>Cancel</button>
        <button type="submit" disabled={pending || !name.trim()} className={btnPrimary}>
          {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          {playlist ? "Save changes" : "Add"}
        </button>
      </div>
    </form>
  );
}

function DeletePlaylist({ playlist, onDone }) {
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const blocked = playlist.usedBy > 0;
  const confirm = () => {
    setError("");
    const fd = new FormData();
    fd.set("id", playlist.id);
    startTransition(async () => {
      const res = await deletePlaylistAction(fd);
      if (res?.ok) onDone();
      else setError(res?.error ?? "Something went wrong.");
    });
  };
  return (
    <div className="flex flex-col gap-4">
      <p role="alert" className={`min-h-5 ${errorText}`}>{error}</p>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onDone} className={btnSecondary} data-autofocus>
          {blocked ? "Close" : "Cancel"}
        </button>
        {!blocked && (
          <button type="button" onClick={confirm} disabled={pending} className={btnDanger}>
            {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
            Delete
          </button>
        )}
      </div>
    </div>
  );
}
