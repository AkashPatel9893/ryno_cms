"use client";

import Link from "next/link";
import { useState } from "react";
import { Copy, History, KeyRound, Plus } from "lucide-react";
import {
  api,
  dateTime,
  label,
  post,
  RequestError,
  useApi,
  useWorkspace,
  type Actions,
  type Page,
} from "@/lib/cms/client";
import { LoadState, Pager } from "@/components/cms/ui";
import { DashCard } from "@/components/cms/ops-ui";
import { attempt } from "@/components/cms/screen-utils";

type StaffItem = {
  id: string;
  name: string | null;
  email: string | null;
  phone: string;
  role_code: string | null;
  role_codes: string[];
  status: string;
  last_login_at: string | null;
  must_change_password: boolean;
  created_at: string;
};
type Role = {
  id: string;
  code: string;
  description: string;
  permission_codes: string[];
  staff_count: number;
};
type Permission = { code: string; description: string };

const STAFF_ERRORS: Record<string, string> = {
  CANNOT_MODIFY_SELF:
    "You can't change your own role, status or password here.",
  LAST_SUPER_ADMIN: "This is the last super admin. Add another one first.",
  STAFF_EMAIL_EXISTS: "Someone already uses that email.",
  STAFF_PHONE_EXISTS: "Someone already uses that phone number.",
  EMAIL_DOMAIN_NOT_ALLOWED: "That email domain isn't allowed for staff.",
  ROLE_NOT_EDITABLE: "This role's permissions can't be changed.",
  INVALID_PERMISSION_CODE: "One of the permissions isn't recognised.",
  SUPER_ADMIN_REQUIRES_STAFF_MANAGE:
    "The super admin role must keep staff.manage.",
  EMAIL_CHANGE_NOT_ALLOWED: "Staff can't change their own email.",
};

/** Turns a backend error code into a plain message; surfaces structured details when present. */
function staffError(error: unknown): Error {
  if (error instanceof RequestError) {
    if (error.code === "EMAIL_DOMAIN_NOT_ALLOWED") {
      const details = error.details as { allowed_domains?: unknown } | null;
      const domains = Array.isArray(details?.allowed_domains)
        ? details.allowed_domains.map((d) => String(d).trim()).filter(Boolean)
        : [];
      if (domains.length > 0) {
        return new Error(
          `That email domain isn't allowed for staff. Allowed domains: ${domains.join(", ")}.`,
        );
      }
    }
    if (error.code === "INVALID_PERMISSION_CODE") {
      const details = error.details as { unknown_codes?: unknown } | null;
      const unknown = Array.isArray(details?.unknown_codes)
        ? details.unknown_codes.map(String).filter(Boolean)
        : [];
      if (unknown.length > 0) {
        return new Error(`Unknown permission codes: ${unknown.join(", ")}.`);
      }
    }
    if (STAFF_ERRORS[error.code]) return new Error(STAFF_ERRORS[error.code]);
  }
  return error instanceof Error ? error : new Error("Request failed.");
}

function reasonOf(form: FormData) {
  const reason = String(form.get("reason") || "").trim();
  if (reason.length < 3)
    throw new Error("Give a reason (at least 3 characters).");
  return reason;
}

/** Shows a temporary password once. It is never stored; the admin passes it on. */
function showTemporaryPassword(
  actions: Actions,
  who: string,
  password: string,
  sessionsRevoked?: number,
) {
  actions.dialog({
    title: "Temporary password",
    body: (
      <div className="stack">
        <p className="muted">
          Give this to {who}. It is shown only once. They must choose a new
          password when they sign in.
        </p>
        {typeof sessionsRevoked === "number" && (
          <p className="muted">
            {sessionsRevoked === 0
              ? "No active sessions were signed out."
              : `Revoked ${sessionsRevoked} active ${sessionsRevoked === 1 ? "session" : "sessions"}.`}
          </p>
        )}
        <p className="staff-temp-password">
          <code>{password}</code>
          <button
            type="button"
            className="dash-button"
            onClick={() => {
              void navigator.clipboard
                ?.writeText(password)
                .then(() => actions.notify("Copied."))
                .catch(() => actions.notify("Copy failed. Select it instead."));
            }}
          >
            <Copy size={14} aria-hidden="true" /> Copy
          </button>
        </p>
      </div>
    ),
  });
}

const roleOptions = (roles: Role[]) =>
  roles.map((r) => ({ value: r.code, label: label(r.code) }));

function addStaffDialog(actions: Actions, roles: Role[]) {
  actions.dialog({
    title: "Add staff member",
    fields: [
      { name: "name", label: "Name", required: true },
      { name: "email", label: "Work email", type: "email", required: true },
      { name: "phone", label: "Phone (+91…)", type: "tel", required: true },
      { name: "role_code", label: "Role", options: roleOptions(roles) },
      { name: "reason", label: "Reason", required: true },
    ],
    submitLabel: "Add staff member",
    submit: async (form) => {
      const name = String(form.get("name") || "").trim();
      const email = String(form.get("email") || "").trim();
      let phone = String(form.get("phone") || "").replace(/[\s-]/g, "");
      if (/^\d{10}$/.test(phone)) phone = "+91" + phone;
      try {
        const created = await post<{ temporary_password: string }>(
          "/admin/staff",
          {
            name,
            email,
            phone,
            role_code: String(form.get("role_code") || ""),
            reason: reasonOf(form),
          },
        );
        actions.refresh();
        // Opened after this dialog closes.
        setTimeout(
          () =>
            showTemporaryPassword(actions, name, created.temporary_password),
          0,
        );
      } catch (error) {
        throw staffError(error);
      }
    },
  });
}

function editStaffDialog(
  actions: Actions,
  roles: Role[],
  s: StaffItem,
  isSelf: boolean,
) {
  actions.dialog({
    title: `Edit · ${s.name || s.email || s.phone}`,
    body: (
      <p className="muted">
        {isSelf
          ? "Only your display name can be edited on your own account. Ask another super admin to change your role or status."
          : "Changing the role or suspending signs this person out immediately."}
      </p>
    ),
    fields: [
      { name: "name", label: "Name", value: s.name ?? "" },
      {
        name: "role_code",
        label: isSelf ? "Role (locked on self)" : "Role",
        value: s.role_code ?? "",
        options: roleOptions(roles),
        disabled: isSelf,
      },
      {
        name: "status",
        label: isSelf ? "Status (locked on self)" : "Status",
        value: s.status === "SUSPENDED" ? "SUSPENDED" : "ACTIVE",
        options: [
          { value: "ACTIVE", label: "Active" },
          { value: "SUSPENDED", label: "Suspended" },
        ],
        disabled: isSelf,
      },
      { name: "reason", label: "Reason", required: true },
    ],
    submit: async (form) => {
      const body: Record<string, string> = { reason: reasonOf(form) };
      const name = String(form.get("name") || "").trim();
      if (name && name !== (s.name ?? "")) body.name = name;
      if (!isSelf) {
        const role = String(form.get("role_code") || "");
        const status = String(form.get("status") || "");
        if (role && role !== s.role_code) body.role_code = role;
        if (status && status !== s.status) body.status = status;
      }
      if (Object.keys(body).length === 1) throw new Error("Nothing changed.");
      try {
        await api(`/admin/staff/${s.id}`, {
          method: "PATCH",
          body: JSON.stringify(body),
        });
      } catch (error) {
        throw staffError(error);
      }
      actions.refresh();
      actions.notify("Staff member updated.");
    },
  });
}

function resetPasswordDialog(actions: Actions, s: StaffItem) {
  const who = s.name || s.email || s.phone;
  actions.dialog({
    title: `Reset password · ${who}`,
    body: (
      <p className="muted">
        Signs them out everywhere and gives a new temporary password.
      </p>
    ),
    fields: [{ name: "reason", label: "Reason", required: true }],
    submitLabel: "Reset password",
    submit: async (form) => {
      try {
        const res = await post<{
          temporary_password: string;
          sessions_revoked: number;
        }>(`/admin/staff/${s.id}/reset-password`, { reason: reasonOf(form) });
        actions.refresh();
        actions.notify(
          `Password reset. ${res.sessions_revoked} active ${res.sessions_revoked === 1 ? "session" : "sessions"} revoked.`,
        );
        setTimeout(
          () =>
            showTemporaryPassword(
              actions,
              who,
              res.temporary_password,
              res.sessions_revoked,
            ),
          0,
        );
      } catch (error) {
        throw staffError(error);
      }
    },
  });
}

export function StaffDirectory({
  actions,
  currentUserId,
  canAudit,
}: {
  actions: Actions;
  currentUserId?: string | null;
  canAudit?: boolean;
}) {
  const workspace = useWorkspace();
  const selfId =
    currentUserId !== undefined ? currentUserId : (workspace.user?.id ?? null);
  const allowAuditLink =
    canAudit !== undefined ? canAudit : workspace.can("audit.read");
  const timeZone = workspace.activeMarket?.timezone || "Asia/Kolkata";

  const [q, setQ] = useState("");
  const [role, setRole] = useState("");
  const [status, setStatus] = useState("");
  const [cursors, setCursors] = useState<string[]>([""]);
  const reset = () => setCursors([""]);
  const params = new URLSearchParams(
    Object.entries({
      q,
      role,
      status,
      cursor: cursors.at(-1) || "",
      limit: "20",
    }).filter(([, v]) => v),
  ).toString();
  const state = useApi<[Page<StaffItem>, Role[]]>([
    `/admin/staff?${params}`,
    "/admin/roles",
  ]);
  const roles = state.data?.[1] ?? [];

  return (
    <DashCard
      title="Staff"
      sub="Everyone who can sign in to the CMS."
      action={
        <button
          type="button"
          className="dash-button staff-card-action"
          disabled={!roles.length}
          onClick={() => addStaffDialog(actions, roles)}
        >
          <Plus size={14} aria-hidden="true" /> Add staff
        </button>
      }
    >
      <div className="orders-filters">
        <input
          aria-label="Search staff"
          placeholder="Search name or email"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            reset();
          }}
        />
        <select
          aria-label="Role"
          value={role}
          onChange={(e) => {
            setRole(e.target.value);
            reset();
          }}
        >
          <option value="">All roles</option>
          {roles.map((r) => (
            <option key={r.id} value={r.code}>
              {label(r.code)}
            </option>
          ))}
        </select>
        <select
          aria-label="Status"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            reset();
          }}
        >
          <option value="">Any status</option>
          <option value="ACTIVE">Active</option>
          <option value="SUSPENDED">Suspended</option>
        </select>
      </div>
      {!state.data ? (
        <LoadState error={state.error} retry={actions.refresh} />
      ) : state.data[0].items.length === 0 ? (
        <p className="dash-empty orders-empty">No staff match these filters.</p>
      ) : (
        <>
          <div className="orders-table-wrap">
            <table className="dash-table orders-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Roles</th>
                  <th>Status</th>
                  <th>Last sign-in</th>
                  <th>Created</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {state.data[0].items.map((s) => {
                  const isSelf = Boolean(selfId && s.id === selfId);
                  const roleList =
                    s.role_codes.length > 0
                      ? s.role_codes
                      : s.role_code
                        ? [s.role_code]
                        : [];
                  return (
                    <tr key={s.id}>
                      <td>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <strong>{s.name || "—"}</strong>
                          {isSelf && (
                            <span className="order-pill live">You</span>
                          )}
                        </div>
                        <small className="drivers-hint">{s.phone}</small>
                      </td>
                      <td>{s.email || "—"}</td>
                      <td>
                        {roleList.length === 0 ? (
                          "—"
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {roleList.map((code) => (
                              <span key={code} className="order-pill">
                                {label(code)}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td>
                        <span
                          className={
                            "order-pill " +
                            (s.status === "ACTIVE" ? "good" : "bad")
                          }
                        >
                          {label(s.status)}
                        </span>
                        {s.must_change_password && (
                          <small className="drivers-hint">
                            Temporary password
                          </small>
                        )}
                      </td>
                      <td className="orders-date">
                        {s.last_login_at
                          ? dateTime(s.last_login_at, timeZone)
                          : "Never"}
                      </td>
                      <td className="orders-date">
                        {dateTime(s.created_at, timeZone)}
                      </td>
                      <td className="staff-row-actions">
                        <button
                          type="button"
                          className="dash-button"
                          onClick={() =>
                            editStaffDialog(actions, roles, s, isSelf)
                          }
                        >
                          Edit
                        </button>
                        {isSelf ? (
                          <span
                            className="text-[11px] text-[var(--muted)]"
                            title="Change your own password from the account menu"
                          >
                            Your password: account menu
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="dash-button"
                            onClick={() => resetPasswordDialog(actions, s)}
                          >
                            <KeyRound size={14} aria-hidden="true" /> Reset
                          </button>
                        )}
                        {allowAuditLink && (
                          <Link
                            href={`/audit?admin_user_id=${encodeURIComponent(s.id)}`}
                            className="dash-button inline-flex items-center gap-1"
                          >
                            <History size={13} aria-hidden="true" /> View
                            actions
                          </Link>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pager
            count={state.data[0].total_count}
            cursor={cursors.at(-1) || ""}
            next={state.data[0].next_cursor}
            onPrevious={() => setCursors((c) => c.slice(0, -1))}
            onNext={(next) => setCursors((c) => [...c, next])}
          />
        </>
      )}
    </DashCard>
  );
}

export function RolePermissions({ actions }: { actions: Actions }) {
  const state = useApi<[Role[], Permission[]]>([
    "/admin/roles",
    "/admin/permissions",
  ]);
  const [roleId, setRoleId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Set<string> | null>(null);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  if (!state.data)
    return (
      <DashCard title="Roles and permissions">
        <LoadState error={state.error} retry={actions.refresh} />
      </DashCard>
    );
  const [roles, permissions] = state.data;
  const role = roles.find((r) => r.id === roleId) ?? roles[0];
  if (!role) return null;
  const isSuperRole = role.code === "ADMIN_SUPER";
  const chosen = draft ?? new Set(role.permission_codes);
  const changed =
    draft !== null &&
    (draft.size !== role.permission_codes.length ||
      role.permission_codes.some((c) => !draft.has(c)));
  const pick = (id: string) => {
    setRoleId(id);
    setDraft(null);
    setReason("");
  };

  return (
    <DashCard
      title="Roles and permissions"
      sub="Saving replaces the role's permissions. People with the role get them on their next request."
    >
      <div className="orders-filters">
        <select
          aria-label="Role"
          value={role.id}
          onChange={(e) => pick(e.target.value)}
        >
          {roles.map((r) => (
            <option key={r.id} value={r.id}>
              {label(r.code)} · {r.staff_count} staff
            </option>
          ))}
        </select>
      </div>
      <p className="drivers-hint">{role.description}</p>
      <fieldset className="staff-perms" disabled={saving}>
        <legend className="staff-perms-legend">
          Permissions for {label(role.code)}
        </legend>
        {permissions.map((p) => {
          const locked = isSuperRole && p.code === "staff.manage";
          return (
            <label
              key={p.code}
              title={locked ? `${p.code} (required for Super Admin)` : p.code}
            >
              <input
                type="checkbox"
                checked={locked || chosen.has(p.code)}
                disabled={saving || locked}
                onChange={(e) => {
                  if (locked) return;
                  const next = new Set(chosen);
                  if (e.target.checked) next.add(p.code);
                  else next.delete(p.code);
                  if (isSuperRole) next.add("staff.manage");
                  setDraft(next);
                }}
              />
              <span>
                <strong>{p.code}</strong>
                {locked && (
                  <small>Required for Super Admin (cannot be removed)</small>
                )}
                {p.description && p.description !== p.code && (
                  <small>{p.description}</small>
                )}
              </span>
            </label>
          );
        })}
      </fieldset>
      {changed && (
        <form
          className="orders-filters"
          onSubmit={(e) => {
            e.preventDefault();
            void attempt(actions, async () => {
              if (reason.trim().length < 3)
                throw new Error("Give a reason (at least 3 characters).");
              setSaving(true);
              try {
                const payloadCodes = new Set(chosen);
                if (isSuperRole) payloadCodes.add("staff.manage");
                const res = await api<{ sessions_refreshed?: number }>(
                  `/admin/roles/${role.id}/permissions`,
                  {
                    method: "PUT",
                    body: JSON.stringify({
                      permission_codes: [...payloadCodes],
                      reason: reason.trim(),
                    }),
                  },
                );
                const refreshed = res.sessions_refreshed ?? 0;
                setDraft(null);
                setReason("");
                actions.refresh();
                actions.notify(
                  `${label(role.code)} permissions saved. ${refreshed} active ${refreshed === 1 ? "session" : "sessions"} refreshed.`,
                );
              } catch (error) {
                throw staffError(error);
              } finally {
                setSaving(false);
              }
            });
          }}
        >
          <input
            aria-label="Reason"
            placeholder="Reason for the change"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <button type="submit" className="dash-button" disabled={saving}>
            {saving ? "Saving…" : "Save permissions"}
          </button>
          <button
            type="button"
            className="dash-button"
            disabled={saving}
            onClick={() => setDraft(null)}
          >
            Undo
          </button>
        </form>
      )}
    </DashCard>
  );
}
