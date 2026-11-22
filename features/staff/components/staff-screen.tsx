"use client";
import { useState } from "react";
import { dateTime, label, useApi, type Page } from "@/lib/cms/client";
import { LoadState } from "@/components/cms/ui";
import { DashCard } from "@/components/cms/ops-ui";
import { type ScreenProps } from "@/components/cms/screen-utils";
import { RolePermissions, StaffDirectory } from "./staff-admin";

type Workspace = {
  user: {
    id: string;
    name: string | null;
    phone_masked: string;
    email: string | null;
  };
  roles: string[];
  permissions: string[];
};
type Action = {
  id: string;
  admin_user_id: string | null;
  admin_name?: string | null;
  action_type: string;
  entity_type: string;
  reason: string | null;
  created_at: string;
};

/** Each console area, the backend permission that unlocks reading it, and the one that unlocks changing it. */
const areas: { name: string; view: string[]; edit: string[]; what: string }[] =
  [
    {
      name: "Dashboard",
      view: ["analytics.read"],
      edit: ["alerts.manage"],
      what: "Overview, acknowledge alerts",
    },
    {
      name: "Orders & live map",
      view: ["orders.manage"],
      edit: ["orders.manage", "dispatch.manage"],
      what: "Cancel, assign, reassign",
    },
    {
      name: "Refunds",
      view: ["payments.read"],
      edit: ["payments.refund"],
      what: "Issue refunds up to the backend cap",
    },
    {
      name: "Pricing",
      view: ["pricing.manage"],
      edit: ["pricing.manage"],
      what: "Fare cards, vehicle types, zones",
    },
    {
      name: "Drivers & KYC",
      view: ["drivers.manage", "partners.manage"],
      edit: ["kyc.review"],
      what: "Approve, reject, suspend",
    },
    {
      name: "Customers",
      view: ["customers.manage"],
      edit: ["customers.manage"],
      what: "Registry, B2B accounts",
    },
    {
      name: "Support & safety",
      view: ["support.manage"],
      edit: ["support.manage"],
      what: "Tickets, notes, closing reports",
    },
    {
      name: "Reports",
      view: ["reports.read"],
      edit: [],
      what: "Statement and reconciliation",
    },
    {
      name: "Marketing",
      view: ["marketing.manage"],
      edit: ["marketing.manage"],
      what: "Campaigns and incentives",
    },
    {
      name: "Data import/export",
      view: ["data.export"],
      edit: ["data.import"],
      what: "CSV downloads and uploads",
    },
    {
      name: "Audit log",
      view: ["audit.read"],
      edit: [],
      what: "Who changed what",
    },
  ];

export function StaffScreen({ actions }: ScreenProps) {
  const state = useApi<[Workspace, Page<Action>]>([
    "/admin/workspace",
    "/admin/admin-actions/feed?limit=200",
  ]);
  const [selected, setSelected] = useState<string | null>(null);
  if (!state.data)
    return <LoadState error={state.error} retry={actions.refresh} />;
  const [me, feed] = state.data;
  const has = (perms: string[]) =>
    perms.length > 0 && perms.some((p) => me.permissions.includes(p));

  // Staff seen in the last 200 admin actions, most recently active first.
  const byStaff = new Map<string, { last: string; count: number }>();
  for (const a of feed.items) {
    if (!a.admin_user_id) continue;
    const s = byStaff.get(a.admin_user_id);
    if (s) s.count += 1;
    else byStaff.set(a.admin_user_id, { last: a.created_at, count: 1 });
  }
  const staff = [...byStaff.entries()];
  const current = selected ?? staff[0]?.[0] ?? null;
  const recent = feed.items
    .filter((a) => a.admin_user_id === current)
    .slice(0, 8);
  const names = new Map(
    feed.items.flatMap((a) =>
      a.admin_user_id && a.admin_name
        ? ([[a.admin_user_id, a.admin_name]] as [string, string][])
        : [],
    ),
  );
  const who = (id: string) =>
    id === me.user.id
      ? `You (${me.user.name || "admin"})`
      : (names.get(id) ?? `Staff ${id.slice(0, 8)}`);

  const canManage = me.permissions.includes("staff.manage");

  return (
    <div className="orders">
      {canManage && (
        <>
          <StaffDirectory actions={actions} />
          <RolePermissions actions={actions} />
        </>
      )}
      <div className="pricing-body">
        <DashCard
          title="Staff activity"
          sub="Everyone who made a change recently, from the audit log."
        >
          {staff.length === 0 ? (
            <p className="dash-empty orders-empty">No staff actions yet.</p>
          ) : (
            <div className="orders-table-wrap">
              <table className="dash-table orders-table">
                <thead>
                  <tr>
                    <th>Staff member</th>
                    <th>Last action</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {staff.map(([id, s]) => (
                    <tr
                      key={id}
                      className={current === id ? "selected" : ""}
                      aria-selected={current === id}
                      tabIndex={0}
                      onClick={() => setSelected(id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelected(id);
                        }
                      }}
                    >
                      <td>
                        <strong title={id}>{who(id)}</strong>
                      </td>
                      <td className="orders-date">{dateTime(s.last)}</td>
                      <td className="orders-num">{s.count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {current && (
            <>
              <h3 className="staff-subhead">Recent actions · {who(current)}</h3>
              <ul className="drivers-docs">
                {recent.map((a) => (
                  <li key={a.id}>
                    <div>
                      <strong>{label(a.action_type)}</strong>
                      <small>
                        {label(a.entity_type)}
                        {a.reason ? ` · ${a.reason}` : ""}
                      </small>
                    </div>
                    <small className="orders-date">
                      {dateTime(a.created_at)}
                    </small>
                  </li>
                ))}
              </ul>
            </>
          )}
        </DashCard>

        <div className="live-side">
          <DashCard
            title={me.user.name || "You"}
            action={
              <span className="order-pill good">
                {me.roles.map(label).join(", ") || "No role"}
              </span>
            }
          >
            <dl className="order-facts">
              <dt>Phone</dt>
              <dd>{me.user.phone_masked}</dd>
              <dt>Email</dt>
              <dd>{me.user.email || "—"}</dd>
              <dt>Permissions</dt>
              <dd>{me.permissions.length}</dd>
            </dl>
          </DashCard>
        </div>
      </div>

      <DashCard title="What your role can do" sub="Read from your permissions.">
        <div className="orders-table-wrap">
          <table className="dash-table">
            <thead>
              <tr>
                <th>Area</th>
                <th>Access</th>
                <th>Covers</th>
              </tr>
            </thead>
            <tbody>
              {areas.map((a) => {
                const access = has(a.edit)
                  ? "Edit"
                  : has(a.view)
                    ? "View"
                    : "None";
                return (
                  <tr key={a.name}>
                    <td>{a.name}</td>
                    <td>
                      <span
                        className={
                          "order-pill " +
                          (access === "Edit"
                            ? "good"
                            : access === "View"
                              ? "live"
                              : "")
                        }
                      >
                        {access}
                      </span>
                    </td>
                    <td className="drivers-hint">{a.what}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </DashCard>
    </div>
  );
}
