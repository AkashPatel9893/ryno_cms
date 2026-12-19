"use client";

import Link from "next/link";
import { useState } from "react";
import { KeyRound } from "lucide-react";
import {
  dateTime,
  displayNameOf,
  label,
  phoneOf,
  useApi,
  useWorkspace,
  type Page,
  type PermCode,
} from "@/lib/cms/client";
import { LoadState } from "@/components/cms/ui";
import { DashCard } from "@/components/cms/ops-ui";
import { type ScreenProps } from "@/components/cms/screen-utils";
import { openChangePasswordDialog } from "@/features/auth/components/change-password-dialog";
import { RolePermissions, StaffDirectory } from "./staff-admin";

type Action = {
  id: string;
  admin_user_id: string | null;
  admin_name?: string | null;
  action_type: string;
  entity_type: string;
  reason: string | null;
  created_at: string;
};

type AreaRule = {
  name: string;
  view: PermCode[];
  edit: PermCode[];
  what: string;
};

/**
 * Complete reference matrix covering all 25 backend RBAC permissions
 * (`backend/app/modules/auth/rbac.py`).
 */
const areas: AreaRule[] = [
  {
    name: "Workspace & market zones",
    view: ["workspace.read"],
    edit: [],
    what: "Console workspace bootstrap, markets and service zones",
  },
  {
    name: "Dashboard & analytics",
    view: ["analytics.read"],
    edit: [],
    what: "KPI overview, demand trends and dispatch SLA analytics",
  },
  {
    name: "Ops alerts",
    view: ["alerts.manage"],
    edit: ["alerts.manage"],
    what: "Inspect, acknowledge and resolve automated operational alerts",
  },
  {
    name: "Orders & live map",
    view: ["orders.manage"],
    edit: ["orders.manage", "dispatch.manage"],
    what: "Order register, cancel, manual assign and reassign",
  },
  {
    name: "Safety (SOS & claims)",
    view: ["safety.manage"],
    edit: ["safety.manage"],
    what: "Live SOS incidents, behaviour reports and goods claims",
  },
  {
    name: "Support",
    view: ["support.manage"],
    edit: ["support.manage"],
    what: "Customer/driver tickets, live chats and internal notes",
  },
  {
    name: "Drivers",
    view: ["drivers.manage"],
    edit: ["drivers.manage"],
    what: "Driver directory, profiles, status and suspensions",
  },
  {
    name: "KYC review",
    view: ["kyc.review"],
    edit: ["kyc.review"],
    what: "Approve or reject driver & vehicle KYC documents",
  },
  {
    name: "Vehicles & catalog",
    view: ["vehicles.manage"],
    edit: ["vehicles.manage"],
    what: "Fleet vehicles, assignments and vehicle catalog",
  },
  {
    name: "Partners & fleets",
    view: ["partners.manage"],
    edit: ["partners.manage"],
    what: "Partner summary, fleet owners and linked driver invites",
  },
  {
    name: "Pricing & zones",
    view: ["pricing.manage"],
    edit: ["pricing.manage"],
    what: "Fare cards, vehicle types, surge rules and zone boundaries",
  },
  {
    name: "Payments & refunds",
    view: ["payments.read"],
    edit: ["payments.refund"],
    what: "Read payment ledgers and issue refunds up to backend caps",
  },
  {
    name: "Checkout payment config",
    view: ["payments.manage"],
    edit: ["payments.manage"],
    what: "Payment method switches and Easebuzz banks/wallets",
  },
  {
    name: "Driver payouts",
    view: ["payouts.manage"],
    edit: ["payouts.manage"],
    what: "Driver withdrawals and payout transfer limits",
  },
  {
    name: "Finance reports",
    view: ["reports.read"],
    edit: [],
    what: "Statements, reconciliation and finance reviews",
  },
  {
    name: "Customers",
    view: ["customers.manage"],
    edit: ["customers.manage"],
    what: "B2C/B2B customer registry and business accounts",
  },
  {
    name: "Customer booking blocks",
    view: ["customers.review"],
    edit: ["customers.review"],
    what: "Review, unblock or keep customer booking blocks after repeated cancellations",
  },
  {
    name: "App force updates",
    view: ["app_versions.manage"],
    edit: ["app_versions.manage"],
    what: "Minimum/latest mobile app versions, store links and force/soft update prompts",
  },
  {
    name: "Marketing & incentives",
    view: ["marketing.manage"],
    edit: ["marketing.manage"],
    what: "Campaigns, coupons, banners, referrals, incentives and app content",
  },
  {
    name: "Data import / export",
    view: ["data.export"],
    edit: ["data.import"],
    what: "Traceable CSV downloads and validated bulk uploads",
  },
  {
    name: "Audit log",
    view: ["audit.read"],
    edit: [],
    what: "Global admin action feed, state diffs and entity timelines",
  },
  {
    name: "Staff & roles",
    view: ["staff.manage"],
    edit: ["staff.manage"],
    what: "Create/edit staff accounts, reset passwords and role permissions",
  },
];

export function StaffScreen({ actions }: ScreenProps) {
  const {
    user,
    roles,
    permissions,
    loaded,
    error: workspaceError,
    activeMarket,
    can,
  } = useWorkspace();
  const canAudit = can("audit.read");
  const canManage = can("staff.manage");
  const timeZone = activeMarket?.timezone || "Asia/Kolkata";

  // Gated strictly on `audit.read` so admins without it never hit a 403 or crash /staff.
  const feedState = useApi<[Page<Action>]>(
    ["/admin/admin-actions/feed?limit=200"],
    loaded && canAudit,
  );
  // Staff with no name in the feed are named from the staff list (email, else phone).
  const staffState = useApi<
    [
      Page<{
        id: string;
        name: string | null;
        email: string | null;
        phone: string | null;
      }>,
    ]
  >(["/admin/staff?limit=200"], loaded && canManage);
  const [selected, setSelected] = useState<string | null>(null);

  if (!loaded || !user) {
    return <LoadState error={workspaceError} retry={actions.refresh} />;
  }

  const has = (perms: PermCode[]) =>
    perms.length > 0 && perms.some((p) => permissions.has(p));

  const feedItems = feedState.data?.[0]?.items ?? [];

  // Staff seen in the last 200 admin actions, most recently active first.
  const byStaff = new Map<string, { last: string; count: number }>();
  for (const a of feedItems) {
    if (!a.admin_user_id) continue;
    const s = byStaff.get(a.admin_user_id);
    if (s) s.count += 1;
    else byStaff.set(a.admin_user_id, { last: a.created_at, count: 1 });
  }
  const staff = [...byStaff.entries()];
  const current = selected ?? staff[0]?.[0] ?? null;
  const recent = feedItems
    .filter((a) => a.admin_user_id === current)
    .slice(0, 8);
  const names = new Map(
    feedItems.flatMap((a) =>
      a.admin_user_id && a.admin_name
        ? ([[a.admin_user_id, a.admin_name]] as [string, string][])
        : [],
    ),
  );
  const myName = displayNameOf(user);
  const who = (id: string) =>
    id === user.id
      ? `You (${myName})`
      : (names.get(id) ??
        (() => {
          const member = staffState.data?.[0]?.items.find((m) => m.id === id);
          return (
            member?.name ||
            member?.email ||
            member?.phone ||
            `Staff ${id.slice(0, 8)}`
          );
        })());

  return (
    <div className="orders">
      {canManage && (
        <>
          <StaffDirectory
            actions={actions}
            currentUserId={user.id}
            canAudit={canAudit}
          />
          <RolePermissions actions={actions} />
        </>
      )}

      <div className="pricing-body">
        <DashCard
          title="Staff activity"
          sub="Everyone who made a change recently, from the audit log."
          action={
            canAudit ? (
              <Link href="/audit" className="dash-button">
                Open audit log
              </Link>
            ) : undefined
          }
        >
          {!canAudit ? (
            <p className="dash-empty orders-empty">
              Staff activity requires the <code>audit.read</code> permission.
            </p>
          ) : !feedState.data ? (
            <LoadState error={feedState.error} retry={actions.refresh} />
          ) : staff.length === 0 ? (
            <p className="dash-empty orders-empty">No staff actions yet.</p>
          ) : (
            <>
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
                        <td className="orders-date">
                          {dateTime(s.last, timeZone)}
                        </td>
                        <td className="orders-num">{s.count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {current && (
                <>
                  <h3 className="staff-subhead">
                    Recent actions · {who(current)}
                  </h3>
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
                          {dateTime(a.created_at, timeZone)}
                        </small>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </>
          )}
        </DashCard>

        <div className="live-side">
          <DashCard
            title={myName}
            action={
              <span className="order-pill good">
                {roles.map(label).join(", ") || "No role"}
              </span>
            }
          >
            <dl className="order-facts">
              <dt>Phone</dt>
              <dd>{phoneOf(user)}</dd>
              <dt>Email</dt>
              <dd>{user.email || "—"}</dd>
              <dt>Permissions</dt>
              <dd>{permissions.size}</dd>
            </dl>
            <div className="mt-3 pt-3 border-t border-[var(--line)]">
              <button
                type="button"
                className="dash-button inline-flex items-center gap-1.5"
                onClick={() => openChangePasswordDialog(actions)}
              >
                <KeyRound size={14} aria-hidden="true" /> Change password
              </button>
            </div>
          </DashCard>
        </div>
      </div>

      <DashCard
        title="What your role can do"
        sub="Read from your active backend RBAC permissions."
      >
        <div className="orders-table-wrap">
          <table className="dash-table">
            <thead>
              <tr>
                <th>Area</th>
                <th>Access</th>
                <th>Permissions</th>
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
                const allPerms = Array.from(new Set([...a.view, ...a.edit]));
                return (
                  <tr key={a.name}>
                    <td>
                      <strong>{a.name}</strong>
                    </td>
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
                    <td>
                      <div className="flex flex-wrap gap-1">
                        {allPerms.map((code) => (
                          <code
                            key={code}
                            className={`rounded px-1.5 py-0.5 text-[11px] ${
                              permissions.has(code)
                                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                : "bg-[var(--surface-subtle)] text-[var(--muted)]"
                            }`}
                          >
                            {code}
                          </code>
                        ))}
                      </div>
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
