"use client";
import { useState } from "react";
import { Copy, KeyRound, Plus } from "lucide-react";
import {
  api,
  dateTime,
  label,
  post,
  RequestError,
  useApi,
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
  CANNOT_MODIFY_SELF: "You can't change your own account here.",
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

/** Turns a backend error code into a plain message; falls back to the backend's own text. */
function staffError(error: unknown): Error {
  if (error instanceof RequestError && STAFF_ERRORS[error.code])
    return new Error(STAFF_ERRORS[error.code]);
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
) {
  actions.dialog({
    title: "Temporary password",
    body: (
      <div className="stack">
        <p className="muted">
          Give this to {who}. It is shown only once. They must choose a new
          password when they sign in.
        </p>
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

function editStaffDialog(actions: Actions, roles: Role[], s: StaffItem) {
  actions.dialog({
    title: `Edit · ${s.name || s.email || s.phone}`,
    body: (
      <p className="muted">
        Changing the role or suspending signs this person out.
      </p>
    ),
    fields: [
      { name: "name", label: "Name", value: s.name ?? "" },
      {
        name: "role_code",
        label: "Role",
        value: s.role_code ?? "",
        options: roleOptions(roles),
      },
      {
        name: "status",
        label: "Status",
        value: s.status === "SUSPENDED" ? "SUSPENDED" : "ACTIVE",
        options: [
          { value: "ACTIVE", label: "Active" },
          { value: "SUSPENDED", label: "Suspended" },
        ],
      },
      { name: "reason", label: "Reason", required: true },
    ],
    submit: async (form) => {
      const body: Record<string, string> = { reason: reasonOf(form) };
      const name = String(form.get("name") || "").trim();
      const role = String(form.get("role_code") || "");
      const status = String(form.get("status") || "");
      if (name && name !== (s.name ?? "")) body.name = name;
      if (role && role !== s.role_code) body.role_code = role;
      if (status && status !== s.status) body.status = status;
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
        const res = await post<{ temporary_password: string }>(
          `/admin/staff/${s.id}/reset-password`,
          { reason: reasonOf(form) },
        );
        actions.refresh();
        setTimeout(
          () => showTemporaryPassword(actions, who, res.temporary_password),
          0,
        );
      } catch (error) {
        throw staffError(error);
      }
    },
  });
}

export function StaffDirectory({ actions }: { actions: Actions }) {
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
          placeholder="Search name, email or phone"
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
                  <th>Role</th>
                  <th>Status</th>
                  <th>Last sign-in</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {state.data[0].items.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <strong>{s.name || "—"}</strong>
                      <small className="drivers-hint">{s.phone}</small>
                    </td>
                    <td>{s.email || "—"}</td>
                    <td>{s.role_code ? label(s.role_code) : "—"}</td>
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
                      {s.last_login_at ? dateTime(s.last_login_at) : "Never"}
                    </td>
                    <td className="staff-row-actions">
                      <button
                        type="button"
                        className="dash-button"
                        onClick={() => editStaffDialog(actions, roles, s)}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="dash-button"
                        onClick={() => resetPasswordDialog(actions, s)}
                      >
                        <KeyRound size={14} aria-hidden="true" /> Reset
                      </button>
                    </td>
                  </tr>
                ))}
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
        {permissions.map((p) => (
          <label key={p.code} title={p.code}>
            <input
              type="checkbox"
              checked={chosen.has(p.code)}
              onChange={(e) => {
                const next = new Set(chosen);
                if (e.target.checked) next.add(p.code);
                else next.delete(p.code);
                setDraft(next);
              }}
            />
            <span>
              <strong>{p.code}</strong>
              {p.description && p.description !== p.code && (
                <small>{p.description}</small>
              )}
            </span>
          </label>
        ))}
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
                await api(`/admin/roles/${role.id}/permissions`, {
                  method: "PUT",
                  body: JSON.stringify({
                    permission_codes: [...chosen],
                    reason: reason.trim(),
                  }),
                });
                setDraft(null);
                setReason("");
                actions.refresh();
                actions.notify(`${label(role.code)} permissions saved.`);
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
