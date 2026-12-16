"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { AlertTriangle, KeyRound, Loader2, LockOpen, MoreHorizontal, Pencil, Plus, Search, UserPlus } from "lucide-react";
import Fab from "@/components/ui/Fab";
import Modal from "@/components/ui/Modal";
import PasswordChoice, { passwordChoiceError } from "@/components/team/PasswordChoice";
import TempPasswordNotice from "@/components/team/TempPasswordNotice";
import {
  btnPrimary,
  btnRow,
  btnSecondary,
  card,
  errorText,
  input,
  label,
  pill,
  td,
  th,
} from "@/components/team/styles";
import Avatar from "@/components/ui/Avatar";
import AvatarUploader from "@/components/ui/AvatarUploader";
import { canAssignRole, canManageAccount } from "@/lib/permissionRules";
import { WEEKLY_HOURS_DEFAULT, WEEKLY_HOURS_MAX, WEEKLY_HOURS_MIN } from "@/lib/weeklyHours";
import {
  createAccountAction,
  resetPasswordAction,
  removeAccountAvatarAction,
  setAccountLineAction,
  unlockAccountAction,
  updateAccountAvatarAction,
  updateAccountAction,
} from "./actions";

const STATUS = {
  active: { label: "Active", className: pill.green },
  inactive: { label: "Inactive", className: pill.slate },
  locked: { label: "Locked", className: pill.amber },
};

const READ_ONLY_TIP = "Only a Super Admin can change this account";

// Round LINE-02: the LINE user the account is bound to.
function LineName({ line }) {
  if (!line.bound) return <span className="text-fg-muted">ยังไม่ผูก</span>;
  return <span className="text-fg">{line.displayName ?? "ผูกแล้ว"}</span>;
}

export default function AccountsManager({ accounts, roles, lineMembers, meId, viewerRole }) {
  // Same pure rules the server actions enforce (lib/permissionRules.js). For a
  // manager: superadmin rows are read-only and "superadmin" is not offered in the
  // role pickers. A superadmin viewer sees exactly what they saw before.
  const viewer = { role: viewerRole };
  const canManage = (a) => canManageAccount(viewer, { role: a.roleKey });
  const assignableRoles = roles.filter((r) => canAssignRole(viewer, r.key));

  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  // { type: "add" | "edit" | "reset", account? } | null
  const [modal, setModal] = useState(null);
  const close = () => setModal(null);

  const [rowError, setRowError] = useState("");
  const [unlockingId, setUnlockingId] = useState(null);
  const [, startUnlock] = useTransition();

  // Role filter options: DB roles plus any unknown keys still referenced by accounts.
  const unknownKeys = [...new Set(accounts.filter((a) => !a.roleKnown).map((a) => a.roleKey))];

  const q = query.trim().toLowerCase();
  const visible = accounts.filter(
    (a) =>
      (!q || a.name.toLowerCase().includes(q) || a.email.includes(q)) &&
      (!roleFilter || a.roleKey === roleFilter) &&
      (!statusFilter || a.status === statusFilter)
  );

  const unlock = (account) => {
    setRowError("");
    setUnlockingId(account.id);
    const fd = new FormData();
    fd.set("id", account.id);
    startUnlock(async () => {
      const result = await unlockAccountAction(fd);
      if (!result?.ok) setRowError(result?.error ?? "Could not unlock the account.");
      setUnlockingId(null);
    });
  };

  return (
    <section aria-labelledby="accounts-heading" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="accounts-heading" className="text-lg font-semibold text-fg">
            Accounts
          </h2>
          <p className="text-sm text-fg-muted">
            {accounts.length} account{accounts.length === 1 ? "" : "s"}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModal({ type: "add" })}
          disabled={assignableRoles.length === 0}
          title={assignableRoles.length === 0 ? "Add a role first (Roles tab)" : undefined}
          className={`${btnPrimary} max-lg:hidden`}
        >
          <Plus className="size-4" aria-hidden="true" />
          Add account
        </button>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative min-w-0 flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-muted"
            aria-hidden="true"
          />
          <label htmlFor="account-search" className="sr-only">Search by name or email</label>
          <input
            id="account-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name or email"
            className={`${input} pl-9`}
          />
        </div>
        <div className="grid grid-cols-2 gap-3 sm:flex">
          <label htmlFor="role-filter" className="sr-only">Filter by role</label>
          <select
            id="role-filter"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className={`${input} sm:w-44`}
          >
            <option value="">All roles</option>
            {roles.map((r) => (
              <option key={r.key} value={r.key}>{r.name}</option>
            ))}
            {unknownKeys.map((k) => (
              <option key={k} value={k}>{k} (unknown)</option>
            ))}
          </select>
          <label htmlFor="status-filter" className="sr-only">Filter by status</label>
          <select
            id="status-filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className={`${input} sm:w-40`}
          >
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="locked">Locked</option>
          </select>
        </div>
      </div>

      <p role="alert" className={rowError ? errorText : "sr-only"}>{rowError}</p>

      {/* Round 90 (< lg, Figma 584:1755): one bordered list; ⋯ opens the row's actions in a bottom sheet. */}
      <ul className={`${card} divide-y divide-line-subtle lg:hidden`}>
        {visible.length === 0 && (
          <li className="px-4 py-10 text-center text-sm text-fg-muted">{accounts.length === 0 ? "No accounts yet." : "No accounts match these filters."}</li>
        )}
        {visible.map((a) => (
          <li key={a.id} className="flex items-start gap-3 px-3.5 py-3">
            <Avatar name={a.name} url={a.avatarUrl} size={40} round />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <p className="truncate text-sm font-semibold text-fg">
                {a.name}
                {a.id === meId && <span className="ml-1.5 text-xs font-normal text-fg-muted">(you)</span>}
              </p>
              <p className="truncate text-meta text-fg-muted">{a.email}</p>
              <span className="flex flex-wrap items-center gap-1.5">
                <span className={pill.slate}>{a.roleName}</span>
                {!a.roleKnown && <span className={pill.amber}>Unknown role</span>}
                <span className={STATUS[a.status].className}>{STATUS[a.status].label}</span>
              </span>
              <p className="text-meta text-fg-muted">Last sign-in: {a.lastLoginLabel || "—"}</p>
              <p className="truncate text-meta text-fg-muted">LINE: <LineName line={a.line} /></p>
            </div>
            {canManage(a) ? (
              <button
                type="button"
                onClick={() => setModal({ type: "sheet", account: a })}
                aria-label={`Actions for ${a.name}`}
                className="flex size-10 shrink-0 items-center justify-center rounded-full border border-line text-fg-muted hover:bg-card-inset hover:text-fg focus-visible:outline-2 focus-visible:outline-brand-500"
              >
                <MoreHorizontal className="size-5" aria-hidden="true" />
              </button>
            ) : (
              <span className="shrink-0 text-xs text-fg-muted" title={READ_ONLY_TIP}>
                Read only
              </span>
            )}
          </li>
        ))}
      </ul>
      <Fab onClick={() => setModal({ type: "add" })} disabled={assignableRoles.length === 0} label="Add Account" />

      <div className={`${card} overflow-x-auto max-lg:hidden`}>
        <table className="w-full min-w-[980px]">
          <thead className="border-b border-line">
            <tr>
              <th scope="col" className={th}>Account</th>
              <th scope="col" className={th}>Role</th>
              <th scope="col" className={th}>Status</th>
              <th scope="col" className={th}>LINE</th>
              <th scope="col" className={th}>Last sign-in</th>
              <th scope="col" className={th}>Created</th>
              <th scope="col" className={`${th} text-right`}>Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line-subtle">
            {visible.length === 0 && (
              <tr>
                <td colSpan={7} className={`${td} py-10 text-center text-fg-muted`}>
                  {accounts.length === 0 ? "No accounts yet." : "No accounts match these filters."}
                </td>
              </tr>
            )}
            {visible.map((a) => (
              <tr key={a.id}>
                <td className={td}>
                  <div className="flex items-center gap-3">
                    <Avatar name={a.name} url={a.avatarUrl} size={36} />
                    <div className="min-w-0">
                      <p className="truncate font-medium text-fg">
                        {a.name}
                        {a.id === meId && (
                          <span className="ml-2 text-xs font-normal text-fg-muted">(you)</span>
                        )}
                      </p>
                      <p className="truncate text-xs text-fg-muted">{a.email}</p>
                    </div>
                  </div>
                </td>
                <td className={td}>
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-fg">{a.roleName}</span>
                    {!a.roleKnown && (
                      <span className={pill.amber}>
                        <AlertTriangle className="mr-1 size-3" aria-hidden="true" />
                        Unknown role
                      </span>
                    )}
                  </span>
                </td>
                <td className={td}>
                  <span className={STATUS[a.status].className}>{STATUS[a.status].label}</span>
                </td>
                <td className={td}>
                  <p className="max-w-40 truncate" title={a.line.displayName ?? undefined}>
                    <LineName line={a.line} />
                  </p>
                </td>
                <td className={`${td} whitespace-nowrap text-fg-muted`}>{a.lastLoginLabel}</td>
                <td className={`${td} whitespace-nowrap text-fg-muted`}>{a.createdLabel}</td>
                <td className={`${td} text-right`}>
                  {!canManage(a) ? (
                    <span className="text-xs text-fg-muted" title={READ_ONLY_TIP}>
                      Read only<span className="sr-only">: {READ_ONLY_TIP}</span>
                    </span>
                  ) : (
                  <div className="flex justify-end gap-1">
                    {a.locked && (
                      <button
                        type="button"
                        onClick={() => unlock(a)}
                        disabled={unlockingId === a.id}
                        className={btnRow}
                        aria-label={`Unlock ${a.name}`}
                      >
                        {unlockingId === a.id ? (
                          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <LockOpen className="size-3.5" aria-hidden="true" />
                        )}
                        Unlock
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setModal({ type: "edit", account: a })}
                      className={btnRow}
                      aria-label={`Edit ${a.name}`}
                    >
                      <Pencil className="size-3.5" aria-hidden="true" />
                      Edit
                    </button>
                    {a.id !== meId && (
                      <button
                        type="button"
                        onClick={() => setModal({ type: "reset", account: a })}
                        className={btnRow}
                        aria-label={`Reset password for ${a.name}`}
                      >
                        <KeyRound className="size-3.5" aria-hidden="true" />
                        Reset password
                      </button>
                    )}
                  </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Round 90: the mobile row actions (same permissions as the table's buttons). */}
      <Modal open={modal?.type === "sheet"} onClose={close} title={modal?.type === "sheet" ? modal.account.name : ""} description={modal?.type === "sheet" ? modal.account.email : undefined} closeOnBackdrop handle>
        {modal?.type === "sheet" && (
          <div className="flex flex-col gap-1">
            {modal.account.locked && (
              <button
                type="button"
                onClick={() => {
                  const a = modal.account;
                  close();
                  unlock(a);
                }}
                className="flex min-h-12 items-center gap-3 rounded-[12px] px-3 text-left text-sm font-medium text-fg hover:bg-card-inset"
              >
                <LockOpen className="size-5 text-fg-muted" aria-hidden="true" />
                Unlock
              </button>
            )}
            <button
              type="button"
              onClick={() => setModal({ type: "edit", account: modal.account })}
              className="flex min-h-12 items-center gap-3 rounded-[12px] px-3 text-left text-sm font-medium text-fg hover:bg-card-inset"
            >
              <Pencil className="size-5 text-fg-muted" aria-hidden="true" />
              Edit
            </button>
            {modal.account.id !== meId && (
              <button
                type="button"
                onClick={() => setModal({ type: "reset", account: modal.account })}
                className="flex min-h-12 items-center gap-3 rounded-[12px] px-3 text-left text-sm font-medium text-fg hover:bg-card-inset"
              >
                <KeyRound className="size-5 text-fg-muted" aria-hidden="true" />
                Reset password
              </button>
            )}
          </div>
        )}
      </Modal>

      <Modal open={modal?.type === "add"} onClose={close} title="Add account">
        <AddAccountForm roles={assignableRoles} onDone={close} />
      </Modal>

      <Modal open={modal?.type === "edit"} onClose={close} title="Edit account">
        {modal?.type === "edit" && (
          <EditAccountForm
            account={modal.account}
            // Fresh from props (refresh() after an avatar / LINE change re-sends the list).
            avatarUrl={accounts.find((x) => x.id === modal.account.id)?.avatarUrl ?? null}
            line={accounts.find((x) => x.id === modal.account.id)?.line ?? modal.account.line}
            lineMembers={lineMembers}
            roles={assignableRoles}
            isSelf={modal.account.id === meId}
            onDone={close}
          />
        )}
      </Modal>

      <Modal
        open={modal?.type === "reset"}
        onClose={close}
        title="Reset password?"
        description={
          modal?.type === "reset"
            ? `${modal.account.name} (${modal.account.email}) gets a new password. Their current password stops working, the account is unlocked, and they must change it at their next sign-in.`
            : undefined
        }
      >
        {modal?.type === "reset" && <ResetPasswordFlow account={modal.account} onDone={close} />}
      </Modal>
    </section>
  );
}

// Result screen after create/reset. Generated passwords are shown ONCE; a chosen
// password is never echoed back. Takes focus because it replaces the form.
function ProvisionResult({ intro, result, onDone }) {
  if (result.password) {
    return (
      <div className="flex flex-col gap-4">
        {intro}
        {result.warning && <p role="alert" className="text-sm text-warning">{result.warning}</p>}
        <TempPasswordNotice password={result.password} onDone={onDone} />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      {intro}
      {result.warning && <p role="alert" className="text-sm text-warning">{result.warning}</p>}
      <p className="text-sm text-fg-muted">
        Share the password you set securely. The person must change it the first time they sign in.
      </p>
      <DoneButton onDone={onDone} />
    </div>
  );
}

function DoneButton({ onDone }) {
  const ref = useRef(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <button ref={ref} type="button" onClick={onDone} className={`${btnPrimary} sm:self-end`}>
      Done
    </button>
  );
}

function AddAccountForm({ roles, onDone }) {
  const [photo, setPhoto] = useState(null); // prepared Blob from AvatarUploader (deferred)
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("");
  const [hours, setHours] = useState(String(WEEKLY_HOURS_DEFAULT));
  const [passwordMode, setPasswordMode] = useState("generate");
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [pending, startTransition] = useTransition();

  if (result) {
    return (
      <ProvisionResult
        result={result}
        onDone={onDone}
        intro={
          <p className="text-sm text-fg">
            Account created for <strong>{name.trim()}</strong> ({email.trim().toLowerCase()}).
          </p>
        }
      />
    );
  }

  const choiceError = passwordChoiceError(passwordMode, password, passwordConfirm);

  const onSubmit = (e) => {
    e.preventDefault();
    setError("");
    if (choiceError) {
      setError(choiceError);
      return;
    }
    const fd = new FormData();
    fd.set("name", name);
    fd.set("email", email);
    fd.set("role", role);
    fd.set("weeklyHours", hours);
    fd.set("passwordMode", passwordMode);
    if (passwordMode === "set") {
      fd.set("password", password);
      fd.set("passwordConfirm", passwordConfirm);
    }
    if (photo) {
      const ext = photo.type === "image/webp" ? "webp" : "jpg";
      fd.set("avatar", new File([photo], `avatar.${ext}`, { type: photo.type }));
    }
    startTransition(async () => {
      const res = await createAccountAction(fd);
      if (res?.ok) {
        setPassword("");
        setPasswordConfirm("");
        setResult(res);
      } else {
        setError(res?.error ?? "Something went wrong.");
      }
    });
  };

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <div>
        <p className={label}>
          Profile photo <span className="font-normal text-fg-muted">(optional)</span>
        </p>
        <AvatarUploader name={name} size={96} deferred onPrepared={setPhoto} />
      </div>
      <div>
        <label htmlFor="acc-name" className={label}>Name</label>
        <input id="acc-name" required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} className={input} autoComplete="off" />
      </div>
      <div>
        <label htmlFor="acc-email" className={label}>Email</label>
        <input id="acc-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={input} autoComplete="off" spellCheck={false} />
      </div>
      <div>
        <label htmlFor="acc-role" className={label}>Role</label>
        <select id="acc-role" required value={role} onChange={(e) => setRole(e.target.value)} className={input}>
          <option value="" disabled>Choose a role…</option>
          {roles.map((r) => (
            <option key={r.key} value={r.key}>{r.name}</option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="acc-hours" className={label}>ชั่วโมงทำงานต่อสัปดาห์</label>
        <input
          id="acc-hours"
          type="number"
          inputMode="numeric"
          min={WEEKLY_HOURS_MIN}
          max={WEEKLY_HOURS_MAX}
          step={1}
          value={hours}
          onChange={(e) => setHours(e.target.value)}
          aria-describedby="acc-hours-note"
          className={input}
        />
        <p id="acc-hours-note" className="mt-1 text-xs text-fg-muted">จำนวนเต็ม 1–80 (ค่าเริ่มต้น 40) · ใช้คิดภาระงานในรายงาน Team Workload</p>
      </div>
      <PasswordChoice
        idPrefix="acc"
        mode={passwordMode}
        onModeChange={setPasswordMode}
        password={password}
        onPassword={setPassword}
        confirm={passwordConfirm}
        onConfirm={setPasswordConfirm}
      />
      <p role="alert" className={`min-h-5 ${errorText}`}>{error}</p>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onDone} className={btnSecondary}>Cancel</button>
        <button
          type="submit"
          disabled={pending || !name.trim() || !email.trim() || !role || !!choiceError}
          className={btnPrimary}
        >
          {pending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <UserPlus className="size-4" aria-hidden="true" />}
          Create account
        </button>
      </div>
    </form>
  );
}

// Round LINE-02: which LINE user this account is (real @mentions in the team's LINE group).
// Saved on its own, like the photo: the account form is not touched.
function LineBinding({ account, line, members }) {
  const [choice, setChoice] = useState(line.memberId ?? "");
  const [done, setDone] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  const save = (memberId, message) => {
    setDone("");
    setError("");
    const fd = new FormData();
    fd.set("id", account.id);
    fd.set("lineMemberId", memberId);
    startTransition(async () => {
      const result = await setAccountLineAction(fd);
      if (result?.ok) {
        setChoice(memberId);
        setDone(message);
      } else {
        setError(result?.error ?? "Something went wrong.");
      }
    });
  };

  return (
    <div>
      <label htmlFor="edit-line" className={label}>LINE</label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <select
          id="edit-line"
          value={choice}
          onChange={(e) => {
            setChoice(e.target.value);
            setDone("");
            setError("");
          }}
          disabled={pending || members.length === 0}
          aria-describedby="edit-line-note"
          className={`${input} min-w-0 sm:flex-1`}
        >
          <option value="" disabled>เลือกชื่อ LINE…</option>
          {members.map((m) => {
            const taken = !!m.boundToName && m.id !== line.memberId;
            return (
              <option key={m.id} value={m.id} disabled={taken}>
                {m.displayName ?? "ไม่ทราบชื่อ"} · {taken ? `ผูกกับ ${m.boundToName}` : `เห็นล่าสุด ${m.lastSeenAt}`}
              </option>
            );
          })}
        </select>
        <button
          type="button"
          onClick={() => save(choice, "ผูก LINE แล้ว")}
          disabled={pending || !choice || choice === line.memberId}
          className={`${btnSecondary} shrink-0`}
        >
          {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          บันทึก LINE
        </button>
      </div>
      <div className="mt-1 flex min-h-9 flex-wrap items-center gap-x-2 text-xs text-fg-muted">
        <span>ตอนนี้: <LineName line={line} /></span>
        {line.bound && (
          <button type="button" onClick={() => save("", "ยกเลิกการผูกแล้ว")} disabled={pending} className={btnRow}>
            ยกเลิกการผูก
          </button>
        )}
      </div>
      <p id="edit-line-note" className="text-xs text-fg-muted">
        {members.length === 0
          ? "ยังไม่มีรายชื่อ — ให้คนนั้นพิมพ์อะไรก็ได้ในกลุ่ม LINE ของทีม 1 ครั้ง แล้วรีเฟรชหน้านี้"
          : "ใช้แท็กชื่อคนนี้ในกลุ่ม LINE ของทีม"}
      </p>
      <p role="status" className={done ? "mt-1 text-xs text-success" : "sr-only"}>{done}</p>
      <p role="alert" className={error ? `mt-1 ${errorText}` : "sr-only"}>{error}</p>
    </div>
  );
}

function EditAccountForm({ account, avatarUrl, line, lineMembers, roles, isSelf, onDone }) {
  const [name, setName] = useState(account.name);
  const [role, setRole] = useState(account.roleKey);
  const [isActive, setIsActive] = useState(account.isActive);
  const [hours, setHours] = useState(String(account.weeklyHours ?? WEEKLY_HOURS_DEFAULT));
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  const onSubmit = (e) => {
    e.preventDefault();
    setError("");
    const fd = new FormData();
    fd.set("id", account.id);
    fd.set("name", name);
    fd.set("role", role);
    fd.set("isActive", isActive ? "true" : "false");
    fd.set("weeklyHours", hours);
    startTransition(async () => {
      const result = await updateAccountAction(fd);
      if (result?.ok) onDone();
      else setError(result?.error ?? "Something went wrong.");
    });
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Round 90: the created date lives here (the mobile row doesn't show it). */}
      {account.createdLabel && <p className="-mt-3 text-meta text-fg-muted">Created {account.createdLabel}</p>}
      {/* Profile picture (96px); saved on its own, separate from the form below. */}
      <AvatarUploader
        name={account.name}
        url={avatarUrl}
        onSave={(fd) => {
          fd.set("id", account.id);
          return updateAccountAvatarAction(fd);
        }}
        onRemove={() => {
          const fd = new FormData();
          fd.set("id", account.id);
          return removeAccountAvatarAction(fd);
        }}
      />
      <LineBinding account={account} line={line} members={lineMembers} />
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <div>
          <label htmlFor="edit-email" className={label}>Email</label>
          <input id="edit-email" value={account.email} readOnly className={`${input} cursor-default bg-card-inset`} />
        </div>
        <div>
          <label htmlFor="edit-name" className={label}>Name</label>
          <input id="edit-name" required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} className={input} autoComplete="off" />
        </div>
        <div>
          <label htmlFor="edit-role" className={label}>Role</label>
          <select
            id="edit-role"
            value={role}
            onChange={(e) => setRole(e.target.value)}
            disabled={isSelf}
            aria-describedby={isSelf ? "self-note" : undefined}
            className={input}
          >
            {!account.roleKnown && (
              <option value={account.roleKey} disabled>{account.roleKey} (unknown role)</option>
            )}
            {roles.map((r) => (
              <option key={r.key} value={r.key}>{r.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="edit-hours" className={label}>ชั่วโมงทำงานต่อสัปดาห์</label>
          <input
            id="edit-hours"
            type="number"
            inputMode="numeric"
            min={WEEKLY_HOURS_MIN}
            max={WEEKLY_HOURS_MAX}
            step={1}
            value={hours}
            onChange={(e) => setHours(e.target.value)}
            aria-describedby="edit-hours-note"
            className={input}
          />
          <p id="edit-hours-note" className="mt-1 text-xs text-fg-muted">จำนวนเต็ม 1–80 (ค่าเริ่มต้น 40) · ใช้คิดภาระงานในรายงาน Team Workload</p>
        </div>
        <label className="flex min-h-11 items-center gap-3 text-sm text-fg">
          <input
            type="checkbox"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
            disabled={isSelf}
            aria-describedby={isSelf ? "self-note" : "active-note"}
            className="size-4 accent-brand-500"
          />
          Active
        </label>
        {isSelf ? (
          <p id="self-note" className="-mt-2 text-xs text-fg-muted">
            You cannot change your own role or deactivate your own account.
          </p>
        ) : (
          <p id="active-note" className="-mt-2 text-xs text-fg-muted">
            Inactive accounts cannot sign in. Role and status changes reach an already
            signed-in user at their next sign-in.
          </p>
        )}
        <p role="alert" className={`min-h-5 ${errorText}`}>{error}</p>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={onDone} className={btnSecondary}>Cancel</button>
          <button type="submit" disabled={pending || !name.trim()} className={btnPrimary}>
            {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
            Save changes
          </button>
        </div>
      </form>
    </div>
  );
}

function ResetPasswordFlow({ account, onDone }) {
  const [passwordMode, setPasswordMode] = useState("generate");
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [pending, startTransition] = useTransition();

  if (result) {
    return (
      <ProvisionResult
        result={result}
        onDone={onDone}
        intro={<p className="text-sm text-fg">Password reset for <strong>{account.name}</strong>.</p>}
      />
    );
  }

  const choiceError = passwordChoiceError(passwordMode, password, passwordConfirm);

  const onConfirm = (e) => {
    e.preventDefault();
    setError("");
    if (choiceError) {
      setError(choiceError);
      return;
    }
    const fd = new FormData();
    fd.set("id", account.id);
    fd.set("passwordMode", passwordMode);
    if (passwordMode === "set") {
      fd.set("password", password);
      fd.set("passwordConfirm", passwordConfirm);
    }
    startTransition(async () => {
      const res = await resetPasswordAction(fd);
      if (res?.ok) {
        setPassword("");
        setPasswordConfirm("");
        setResult(res);
      } else {
        setError(res?.error ?? "Something went wrong.");
      }
    });
  };

  return (
    <form onSubmit={onConfirm} noValidate className="flex flex-col gap-4">
      <PasswordChoice
        idPrefix="reset"
        mode={passwordMode}
        onModeChange={setPasswordMode}
        password={password}
        onPassword={setPassword}
        confirm={passwordConfirm}
        onConfirm={setPasswordConfirm}
      />
      <p role="alert" className={`min-h-5 ${errorText}`}>{error}</p>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onDone} className={btnSecondary}>Cancel</button>
        <button type="submit" disabled={pending || !!choiceError} className={btnPrimary}>
          {pending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <KeyRound className="size-4" aria-hidden="true" />}
          Reset password
        </button>
      </div>
    </form>
  );
}
