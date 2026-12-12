"use client";
import { useEffect, useState } from "react";
import { Phone, Search } from "lucide-react";
import {
  api,
  dateTime,
  label,
  phoneOf,
  post,
  RequestError,
  rupees,
  useApi,
  useWorkspace,
  type Actions,
  type Page,
  type Row,
} from "@/lib/cms/client";
import { Modal } from "@/components/cms/modal";
import { JsonDiffView } from "@/components/cms/json-diff";
import { LoadState } from "@/components/cms/ui";
import type { Customer } from "./customer-side-panel";

const GSTIN = /^[0-9]{2}[A-Z0-9]{10}[0-9A-Z]{3}$/;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type BusinessAccountItem = {
  id: string;
  customer_id: string;
  customer_number: string;
  display_name: string;
  account_code: string;
  location_count: number | null;
  payment_terms: "PREPAID" | "NET_15" | "NET_30" | string;
  status: string;
  version: number;
  created_at: string;
  updated_at: string;
  credit_limit: string | null;
  credit_used: string | null;
  gstin: string | null;
};

export type WebEnquiryItem = {
  id: string;
  contact_name: string;
  phone_masked: string;
  phone_full?: string | null;
  email: string | null;
  reason_code: string;
  message: string;
  source: string;
  status: string;
  market_id: string;
  owner_user_id: string | null;
  follow_up_at: string | null;
  note: string | null;
  received_at: string;
  created_at: string;
  updated_at: string;
  version: number;
};

export type EnquiryAction = {
  action_type: string;
  admin_user_id: string;
  reason: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  created_at: string;
};

export type WebEnquiryDetail = WebEnquiryItem & {
  history: EnquiryAction[];
};

export type StaffOption = {
  id: string;
  name: string | null;
  email?: string | null;
  phone: string;
  status: string;
};

/** Format an ISO datetime string to `YYYY-MM-DDTHH:mm` in local browser time for `<input type="datetime-local">`. */
function toDateTimeLocalValue(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function createBusinessAccountDialog(actions: Actions) {
  actions.dialog({
    title: "Create B2B Commercial Account",
    body: (
      <p className="muted">
        Create a commercial billing profile for an existing BUSINESS customer.
      </p>
    ),
    fields: [
      {
        name: "customer_id",
        label: "Customer ID (UUID)",
        required: true,
      },
      {
        name: "display_name",
        label: "Company / Display Name",
        required: true,
      },
      {
        name: "account_code",
        label: "Account Code (e.g. ACME_CORP)",
        required: true,
      },
      {
        name: "payment_terms",
        label: "Payment Terms",
        required: true,
        options: [
          { value: "PREPAID", label: "Prepaid (Immediate settlement)" },
          { value: "NET_15", label: "Net 15 days" },
          { value: "NET_30", label: "Net 30 days" },
        ],
      },
    ],
    submitLabel: "Create account",
    submit: async (form) => {
      const customerId = String(form.get("customer_id") || "").trim();
      const displayName = String(form.get("display_name") || "").trim();
      const accountCode = String(form.get("account_code") || "")
        .trim()
        .toUpperCase();
      const terms = String(form.get("payment_terms") || "PREPAID");

      if (!customerId) throw new Error("Customer ID is required.");
      if (!displayName) throw new Error("Company name is required.");
      if (!accountCode) throw new Error("Account code is required.");

      await post("/admin/business-accounts", {
        customer_id: customerId,
        display_name: displayName,
        account_code: accountCode,
        payment_terms: terms,
      });
      actions.refresh();
      actions.notify(`B2B account ${displayName} created.`);
    },
  });
}

/**
 * Interactive Create Business Account modal with live BUSINESS customer search selector
 * plus a manual Customer UUID fallback.
 */
export function CreateBusinessAccountModal({
  actions,
  onClose,
}: {
  actions: Actions;
  onClose: () => void;
}) {
  const { can, loaded } = useWorkspace();
  const canSearchCustomers = loaded && can("customers.manage");

  const [manualMode, setManualMode] = useState(!canSearchCustomers);
  const [customerSearch, setCustomerSearch] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(
    null,
  );
  const [customerId, setCustomerId] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [accountCode, setAccountCode] = useState("");
  const [paymentTerms, setPaymentTerms] = useState("PREPAID");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(customerSearch.trim()), 250);
    return () => clearTimeout(t);
  }, [customerSearch]);

  // Deliberately omit market_id so newly registered BUSINESS customers with 0 orders are searchable.
  const searchParams = new URLSearchParams({
    customer_type: "BUSINESS",
    limit: "15",
  });
  if (debouncedQ) searchParams.set("q", debouncedQ);

  const customerQuery = useApi<[Page<Customer>]>(
    [`/admin/customers?${searchParams}`],
    canSearchCustomers && !manualMode,
  );
  const matches = customerQuery.data?.[0].items ?? [];

  const handlePickCustomer = (c: Customer) => {
    setSelectedCustomer(c);
    setCustomerId(c.id);
    if (!displayName.trim()) {
      setDisplayName(c.display_name);
    }
    setError("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cid = customerId.trim();
    const name = displayName.trim();
    const code = accountCode.trim().toUpperCase();

    if (!cid || !UUID_RE.test(cid)) {
      setError("Select a BUSINESS customer or enter a valid Customer UUID.");
      return;
    }
    if (!name) {
      setError("Company / display name is required.");
      return;
    }
    if (!code) {
      setError("Account code is required.");
      return;
    }

    setBusy(true);
    setError("");
    try {
      await post("/admin/business-accounts", {
        customer_id: cid,
        display_name: name,
        account_code: code,
        payment_terms: paymentTerms,
      });
      actions.refresh();
      actions.notify(`B2B account ${name} created.`);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not create account.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      onClose={onClose}
      value={{
        title: "Create B2B commercial account",
        body: (
          <form className="stack" onSubmit={handleSubmit}>
            <p className="muted text-xs">
              Link an existing <strong>BUSINESS</strong> customer to a
              commercial billing profile. Payment terms are informational only
              until postpaid billing is enabled.
            </p>

            {canSearchCustomers && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[var(--ink)]">
                  Customer selection
                </span>
                <button
                  type="button"
                  className="zones-link text-xs"
                  onClick={() => {
                    setManualMode((m) => !m);
                    setError("");
                  }}
                >
                  {manualMode
                    ? "Search BUSINESS customers instead"
                    : "Enter Customer UUID manually"}
                </button>
              </div>
            )}

            {!manualMode && canSearchCustomers ? (
              <div className="space-y-2">
                <div className="relative">
                  <Search
                    size={14}
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[var(--muted)]"
                  />
                  <input
                    aria-label="Search BUSINESS customers"
                    placeholder="Search name, customer no., email, or phone…"
                    className="pl-8"
                    value={customerSearch}
                    disabled={busy}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                  />
                </div>

                {selectedCustomer && (
                  <div className="flex items-center justify-between rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs">
                    <div>
                      <strong>{selectedCustomer.display_name}</strong> ·{" "}
                      <code>{selectedCustomer.customer_number}</code>
                      <div className="text-[11px] text-[var(--muted)]">
                        {phoneOf(selectedCustomer)}
                        {selectedCustomer.email
                          ? ` · ${selectedCustomer.email}`
                          : ""}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="dash-button"
                      onClick={() => {
                        setSelectedCustomer(null);
                        setCustomerId("");
                      }}
                    >
                      Change
                    </button>
                  </div>
                )}

                {!selectedCustomer && (
                  <div className="max-h-44 overflow-y-auto rounded-lg border border-[var(--line)]">
                    {!customerQuery.data ? (
                      <p className="muted p-3 text-xs">
                        {customerQuery.error ?? "Searching BUSINESS customers…"}
                      </p>
                    ) : matches.length === 0 ? (
                      <p className="muted p-3 text-xs">
                        No BUSINESS customers found. Try another search or enter
                        the UUID manually.
                      </p>
                    ) : (
                      <ul className="divide-y divide-[var(--line)]">
                        {matches.map((c) => (
                          <li key={c.id}>
                            <button
                              type="button"
                              className="flex w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-[var(--surface-subtle)]"
                              onClick={() => handlePickCustomer(c)}
                            >
                              <span>
                                <strong className="block">
                                  {c.display_name}
                                </strong>
                                <span className="text-[11px] text-[var(--muted)]">
                                  {c.customer_number} · {phoneOf(c)}
                                  {c.email ? ` · ${c.email}` : ""}
                                </span>
                              </span>
                              <span className="order-pill">Select</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <label>
                Customer ID (UUID of an existing BUSINESS customer)
                <input
                  required
                  placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                  value={customerId}
                  disabled={busy}
                  onChange={(e) => {
                    setCustomerId(e.target.value);
                    setSelectedCustomer(null);
                  }}
                />
              </label>
            )}

            <label>
              Company / Display Name
              <input
                required
                maxLength={160}
                placeholder="Acme Logistics Pvt Ltd"
                value={displayName}
                disabled={busy}
                onChange={(e) => setDisplayName(e.target.value)}
              />
            </label>

            <div className="zones-form-row">
              <label>
                Account Code
                <input
                  required
                  maxLength={32}
                  placeholder="ACME_CORP"
                  value={accountCode}
                  disabled={busy}
                  onChange={(e) => setAccountCode(e.target.value.toUpperCase())}
                />
              </label>
              <label>
                Payment Terms
                <select
                  value={paymentTerms}
                  disabled={busy}
                  onChange={(e) => setPaymentTerms(e.target.value)}
                >
                  <option value="PREPAID">
                    Prepaid (Immediate settlement)
                  </option>
                  <option value="NET_15">Net 15 days</option>
                  <option value="NET_30">Net 30 days</option>
                </select>
              </label>
            </div>

            {error && (
              <p role="alert" className="inline-error">
                {error}
              </p>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                className="dash-button"
                disabled={busy}
                onClick={onClose}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="button primary"
                disabled={busy || !customerId.trim()}
              >
                {busy ? "Creating…" : "Create account"}
              </button>
            </div>
          </form>
        ),
      }}
    />
  );
}

export function BusinessAccountDetailModal({
  accountId,
  actions,
  onClose,
}: {
  accountId: string;
  actions: Actions;
  onClose: () => void;
}) {
  const state = useApi<[BusinessAccountItem]>([
    `/admin/business-accounts/${accountId}`,
  ]);
  const detail = state.data?.[0] ?? null;

  return (
    <Modal
      onClose={onClose}
      value={{
        title: detail
          ? `Business account · ${detail.display_name}`
          : "Business account details",
        body: !detail ? (
          <LoadState error={state.error} retry={actions.refresh} />
        ) : (
          <div className="stack">
            <dl className="order-facts">
              <dt>Company</dt>
              <dd>{detail.display_name}</dd>
              <dt>Account code</dt>
              <dd>
                <code className="customers-code">{detail.account_code}</code>
              </dd>
              <dt>Customer no.</dt>
              <dd>{detail.customer_number}</dd>
              <dt>Customer ID</dt>
              <dd>
                <code className="text-xs">{detail.customer_id}</code>
              </dd>
              <dt>Status</dt>
              <dd>
                <span
                  className={
                    "order-pill " + (detail.status === "ACTIVE" ? "good" : "")
                  }
                >
                  {label(detail.status)}
                </span>{" "}
                <span className="muted text-xs">v{detail.version}</span>
              </dd>
              <dt>Payment terms</dt>
              <dd>{label(detail.payment_terms)} (informational only)</dd>
              <dt>GSTIN</dt>
              <dd>{detail.gstin || "—"}</dd>
              <dt>Credit limit</dt>
              <dd>
                {detail.credit_limit == null
                  ? "No limit set"
                  : rupees(detail.credit_limit)}
              </dd>
              <dt>Credit used</dt>
              <dd>
                {detail.credit_used == null
                  ? "N/A until postpaid orders exist"
                  : rupees(detail.credit_used)}
              </dd>
              <dt>Locations</dt>
              <dd>
                {detail.location_count == null
                  ? "Coming soon"
                  : String(detail.location_count)}
              </dd>
              <dt>Created</dt>
              <dd>{dateTime(detail.created_at)}</dd>
              <dt>Updated</dt>
              <dd>{dateTime(detail.updated_at)}</dd>
            </dl>
          </div>
        ),
      }}
    />
  );
}

export function editBusinessAccountDialog(actions: Actions, account: Row) {
  actions.dialog({
    title: `Edit B2B Account · ${account.display_name}`,
    fields: [
      {
        name: "display_name",
        label: "Display Name",
        required: true,
        value: String(account.display_name || ""),
      },
      {
        name: "payment_terms",
        label: "Payment Terms",
        required: true,
        options: [
          { value: "PREPAID", label: "Prepaid" },
          { value: "NET_15", label: "Net 15" },
          { value: "NET_30", label: "Net 30" },
        ],
        value: String(account.payment_terms || "PREPAID"),
      },
      {
        name: "credit_limit",
        label: "Credit limit (₹, empty = none)",
        type: "number",
        min: "0",
        value:
          account.credit_limit == null
            ? ""
            : String(Number(account.credit_limit)),
      },
      {
        name: "gstin",
        label: "GSTIN (empty = none)",
        value: account.gstin == null ? "" : String(account.gstin),
      },
      {
        name: "reason",
        label: "Reason for change",
        required: true,
        value: "Commercial terms update",
      },
    ],
    submitLabel: "Save changes",
    submit: async (form) => {
      const displayName = String(form.get("display_name") || "").trim();
      const terms = String(form.get("payment_terms") || "PREPAID");
      const reason = String(form.get("reason") || "").trim();
      const credit = String(form.get("credit_limit") || "").trim();
      const gstin = String(form.get("gstin") || "")
        .trim()
        .toUpperCase();
      if (credit && !(Number(credit) >= 0))
        throw new Error("Credit limit must be 0 or more.");
      if (gstin && !GSTIN.test(gstin))
        throw new Error("GSTIN must be 15 characters, like 29ABCDE1234F1Z5.");

      try {
        await api(`/admin/business-accounts/${account.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            display_name: displayName,
            payment_terms: terms,
            credit_limit: credit ? Number(credit).toFixed(2) : null,
            gstin: gstin || null,
            reason,
            ...(typeof account.version === "number"
              ? { version: account.version }
              : {}),
          }),
        });
      } catch (error) {
        if (error instanceof RequestError && error.code === "INVALID_GSTIN")
          throw new Error("The backend says this GSTIN isn't valid.");
        throw error;
      }
      actions.refresh();
      actions.notify("B2B account updated.");
    },
  });
}

export function triageWebEnquiryDialog(
  actions: Actions,
  enquiry: WebEnquiryItem,
  options?: {
    staff?: StaffOption[];
    myId?: string | null;
  },
) {
  const staff = options?.staff ?? [];
  const myId = options?.myId ?? null;
  const initialFollowUp = toDateTimeLocalValue(enquiry.follow_up_at);
  const initialOwner = enquiry.owner_user_id ?? "";
  const initialNote = enquiry.note ?? "";

  const ownerOptions =
    staff.length > 0
      ? [
          { value: "", label: "Unassigned (clear owner)" },
          ...staff.map((s) => ({
            value: s.id,
            label: `${s.name || s.email || s.phone}${s.id === myId ? " (you)" : ""}`,
          })),
          ...(initialOwner && !staff.some((s) => s.id === initialOwner)
            ? [
                {
                  value: initialOwner,
                  label: `Admin ${initialOwner.slice(0, 8)}`,
                },
              ]
            : []),
        ]
      : myId
        ? [
            { value: "", label: "Unassigned (clear owner)" },
            { value: myId, label: "Assign to me" },
            ...(initialOwner && initialOwner !== myId
              ? [
                  {
                    value: initialOwner,
                    label: `Current owner (${initialOwner.slice(0, 8)})`,
                  },
                ]
              : []),
          ]
        : undefined;

  actions.dialog({
    title: `Triage Enquiry · ${enquiry.contact_name}`,
    body: (
      <p className="muted text-xs">
        Version {enquiry.version}. Update status, assign an admin owner, set or
        clear a follow-up reminder, and edit or clear triage notes.
      </p>
    ),
    fields: [
      {
        name: "status",
        label: "Enquiry status",
        required: true,
        options: [
          { value: "NEW", label: "New" },
          { value: "ASSIGNED", label: "Assigned" },
          { value: "FOLLOW_UP", label: "Follow-up needed" },
          { value: "RESOLVED", label: "Resolved" },
          { value: "SPAM", label: "Spam" },
        ],
        value: String(enquiry.status || "NEW"),
      },
      ownerOptions
        ? {
            name: "owner_user_id",
            label: "Owner",
            options: ownerOptions,
            value: initialOwner,
          }
        : {
            name: "owner_user_id",
            label: "Owner admin UUID (empty clears)",
            placeholder: "Leave blank to unassign",
            value: initialOwner,
          },
      {
        name: "follow_up_at",
        label: "Follow-up date & time (empty clears)",
        type: "datetime-local",
        value: initialFollowUp,
      },
      {
        name: "note",
        label: "Triage note (empty clears existing note)",
        type: "textarea",
        value: initialNote,
        placeholder: "Add notes or leave empty to clear",
      },
      {
        name: "reason",
        label: "Reason for change (min 3 chars)",
        required: true,
        value: "Admin triage from Customers",
      },
    ],
    submitLabel: "Save update",
    submit: async (form) => {
      const status = String(form.get("status") || enquiry.status);
      const ownerRaw = String(form.get("owner_user_id") || "").trim();
      const followUpRaw = String(form.get("follow_up_at") || "").trim();
      const noteRaw = String(form.get("note") || "").trim();
      const reason = String(form.get("reason") || "").trim();

      if (reason.length < 3) {
        throw new Error("Enter a reason of at least 3 characters.");
      }
      if (ownerRaw && !UUID_RE.test(ownerRaw)) {
        throw new Error("Owner must be a valid admin UUID.");
      }

      const payload: Record<string, unknown> = {
        reason,
        version: enquiry.version,
      };
      let changed = false;

      if (status !== enquiry.status) {
        payload.status = status;
        changed = true;
      }
      if (ownerRaw !== initialOwner) {
        payload.owner_user_id = ownerRaw || null;
        changed = true;
      }
      if (followUpRaw !== initialFollowUp) {
        if (!followUpRaw) {
          payload.follow_up_at = null;
        } else {
          const d = new Date(followUpRaw);
          if (Number.isNaN(d.getTime())) {
            throw new Error("Invalid follow-up date and time.");
          }
          payload.follow_up_at = d.toISOString();
        }
        changed = true;
      }
      if (noteRaw !== initialNote) {
        payload.note = noteRaw || null;
        changed = true;
      }

      if (!changed) {
        throw new Error(
          "Change status, owner, follow-up time, or note before saving.",
        );
      }

      await api(`/admin/web-enquiries/${enquiry.id}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      actions.refresh();
      actions.notify("Web enquiry updated.");
    },
  });
}

export function WebEnquiryDetailModal({
  enquiryId,
  staffById,
  myId,
  actions,
  onClose,
}: {
  enquiryId: string;
  staffById: ReadonlyMap<string, StaffOption>;
  myId: string | null;
  actions: Actions;
  onClose: () => void;
}) {
  const state = useApi<[WebEnquiryDetail]>([
    `/admin/web-enquiries/${enquiryId}`,
  ]);
  const detail = state.data?.[0] ?? null;

  const ownerName = (uid: string | null) => {
    if (!uid) return "Unassigned";
    if (uid === myId) return "You";
    const s = staffById.get(uid);
    return s?.name || s?.email || `Admin ${uid.slice(0, 8)}`;
  };

  return (
    <Modal
      onClose={onClose}
      value={{
        title: detail
          ? `Web enquiry · ${detail.contact_name}`
          : "Web enquiry details",
        body: !detail ? (
          <LoadState error={state.error} retry={actions.refresh} />
        ) : (
          <div className="stack">
            <dl className="order-facts">
              <dt>Contact</dt>
              <dd>{detail.contact_name}</dd>
              <dt>Phone</dt>
              <dd>
                {detail.phone_full ? (
                  <a
                    href={`tel:${detail.phone_full}`}
                    className="inline-flex items-center gap-1 underline"
                  >
                    <Phone size={12} aria-hidden="true" />
                    {detail.phone_full}
                  </a>
                ) : (
                  detail.phone_masked
                )}
              </dd>
              <dt>Email</dt>
              <dd>{detail.email || "—"}</dd>
              <dt>Source</dt>
              <dd>{label(detail.source)}</dd>
              <dt>Reason</dt>
              <dd>{label(detail.reason_code)}</dd>
              <dt>Status</dt>
              <dd>
                <span className="order-pill">{label(detail.status)}</span>{" "}
                <span className="muted text-xs">v{detail.version}</span>
              </dd>
              <dt>Owner</dt>
              <dd>{ownerName(detail.owner_user_id)}</dd>
              <dt>Follow-up at</dt>
              <dd>
                {detail.follow_up_at ? dateTime(detail.follow_up_at) : "—"}
              </dd>
              <dt>Received</dt>
              <dd>{dateTime(detail.received_at)}</dd>
            </dl>

            <div className="rounded-lg border border-[var(--line)] bg-[var(--surface-subtle)] p-3 text-xs">
              <div className="mb-1 font-semibold uppercase tracking-wide text-[var(--muted)]">
                Message
              </div>
              <p className="whitespace-pre-wrap text-sm text-[var(--ink)]">
                {detail.message}
              </p>
            </div>

            {detail.note && (
              <div className="rounded-lg border border-[var(--line)] bg-[var(--surface-subtle)] p-3 text-xs">
                <div className="mb-1 font-semibold uppercase tracking-wide text-[var(--muted)]">
                  Triage note
                </div>
                <p className="whitespace-pre-wrap text-sm text-[var(--ink)]">
                  {detail.note}
                </p>
              </div>
            )}

            <div>
              <h3 className="mb-2 text-sm font-semibold">
                Triage history ({detail.history.length})
              </h3>
              {detail.history.length === 0 ? (
                <p className="muted text-xs">No triage actions recorded yet.</p>
              ) : (
                <ol className="safety-log">
                  {detail.history.map((h, i) => (
                    <li key={`${h.created_at}-${i}`}>
                      <time>{dateTime(h.created_at)}</time>
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <span className="internal">
                          {label(h.action_type)} · {ownerName(h.admin_user_id)}
                        </span>
                        {h.reason && <p>{h.reason}</p>}
                        {(h.before || h.after) && (
                          <JsonDiffView before={h.before} after={h.after} />
                        )}
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
        ),
      }}
    />
  );
}
