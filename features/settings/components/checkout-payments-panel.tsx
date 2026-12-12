"use client";

import { useMemo, useState } from "react";
import { Pencil, Plus, RefreshCw, ShieldAlert, Trash2 } from "lucide-react";
import {
  api,
  dateTime,
  label,
  number,
  post,
  RequestError,
  useApi,
  useWorkspace,
  type Actions,
  type PaymentMethodsAdmin,
  type PaymentOptionAdmin,
} from "@/lib/cms/client";
import { LoadState } from "@/components/cms/ui";
import { DashCard } from "@/components/cms/ops-ui";

type MethodKey =
  "upi_intent" | "upi_collect" | "netbanking" | "wallet" | "card";

const METHOD_META: { key: MethodKey; name: string; desc: string }[] = [
  {
    key: "upi_intent",
    name: "UPI Intent",
    desc: "One-tap UPI app handover (GPay, PhonePe, Paytm, BHIM).",
  },
  {
    key: "upi_collect",
    name: "UPI Collect",
    desc: "Customer enters UPI ID / VPA and approves collect request.",
  },
  {
    key: "netbanking",
    name: "Netbanking",
    desc: "Bank checkout via active Easebuzz netbanking options below.",
  },
  {
    key: "wallet",
    name: "Wallets",
    desc: "Third-party mobile wallets via active Easebuzz wallet options below.",
  },
  {
    key: "card",
    name: "Cards",
    desc: "Credit & debit card checkout through Easebuzz.",
  },
];

const OPTION_CODE_RE = /^[A-Z0-9_]{2,20}$/;

function validateReason(raw: FormDataEntryValue | string | null): string {
  const reason = String(raw ?? "").trim();
  if (reason.length < 3 || reason.length > 500) {
    throw new Error("Reason must be between 3 and 500 characters.");
  }
  return reason;
}

function validateSortOrder(raw: FormDataEntryValue | null): number {
  const text = String(raw ?? "").trim();
  if (!/^\d+$/.test(text)) {
    throw new Error("Sort order must be a whole number (0–9999).");
  }
  const value = Number(text);
  if (!Number.isInteger(value) || value < 0 || value > 9999) {
    throw new Error("Sort order must be between 0 and 9999.");
  }
  return value;
}

function validateLabel(raw: FormDataEntryValue | null): string {
  const text = String(raw ?? "").trim();
  if (text.length < 1 || text.length > 60) {
    throw new Error("Label must be between 1 and 60 characters.");
  }
  return text;
}

function openCreateOptionDialog(actions: Actions) {
  actions.dialog({
    title: "Add checkout bank or wallet",
    body: (
      <p className="muted">
        Code must match Easebuzz&apos;s bank/wallet code (2–20 characters of
        A–Z, 0–9, underscore). Kind and code cannot be changed after creation.
      </p>
    ),
    fields: [
      {
        name: "kind",
        label: "Kind",
        value: "NETBANKING",
        required: true,
        options: [
          { value: "NETBANKING", label: "Netbanking" },
          { value: "WALLET", label: "Wallet" },
        ],
      },
      {
        name: "code",
        label: "Provider code (A–Z, 0–9, _)",
        required: true,
        placeholder: "e.g. HDFCB",
      },
      {
        name: "label",
        label: "Display label (1–60 characters)",
        required: true,
        placeholder: "e.g. HDFC Bank",
      },
      {
        name: "popular",
        label: "Show in popular list",
        value: "false",
        options: [
          { value: "false", label: "No" },
          { value: "true", label: "Yes (Popular)" },
        ],
      },
      {
        name: "sort_order",
        label: "Sort order (0–9999, lower first)",
        type: "number",
        min: "0",
        max: "9999",
        step: "1",
        value: "0",
        required: true,
      },
      {
        name: "is_active",
        label: "Active at checkout",
        value: "true",
        options: [
          { value: "true", label: "Active" },
          { value: "false", label: "Inactive (hidden)" },
        ],
      },
      {
        name: "reason",
        label: "Reason (3–500 characters)",
        required: true,
        placeholder: "Why is this payment option being added?",
      },
    ],
    submitLabel: "Add option",
    submit: async (form) => {
      const kind = String(form.get("kind") ?? "NETBANKING");
      const code = String(form.get("code") ?? "")
        .trim()
        .toUpperCase();
      if (!OPTION_CODE_RE.test(code)) {
        throw new Error(
          "Code must be 2–20 uppercase letters, digits or underscores (^[A-Z0-9_]{2,20}$).",
        );
      }
      const optionLabel = validateLabel(form.get("label"));
      const sortOrder = validateSortOrder(form.get("sort_order"));
      const popular = String(form.get("popular")) === "true";
      const isActive = String(form.get("is_active")) === "true";
      const reason = validateReason(form.get("reason"));

      try {
        await post<PaymentOptionAdmin>("/admin/payment-options", {
          kind,
          code,
          label: optionLabel,
          popular,
          sort_order: sortOrder,
          is_active: isActive,
          reason,
        });
      } catch (err) {
        if (
          err instanceof RequestError &&
          err.code === "PAYMENT_OPTION_EXISTS"
        ) {
          throw new Error(
            `${label(kind)} code "${code}" already exists. Edit the existing row instead.`,
          );
        }
        throw err;
      }
      actions.refresh();
      actions.notify(`Added ${optionLabel} (${code}).`);
    },
  });
}

function openEditOptionDialog(actions: Actions, option: PaymentOptionAdmin) {
  actions.dialog({
    title: `Edit · ${option.label} (${option.code})`,
    body: (
      <p className="muted">
        Kind (<strong>{label(option.kind)}</strong>) and provider code (
        <code>{option.code}</code>) are fixed. Set Active to Inactive to hide
        this option from checkout immediately.
      </p>
    ),
    fields: [
      {
        name: "label",
        label: "Display label (1–60 characters)",
        value: option.label,
        required: true,
      },
      {
        name: "popular",
        label: "Show in popular list",
        value: String(option.popular),
        options: [
          { value: "false", label: "No" },
          { value: "true", label: "Yes (Popular)" },
        ],
      },
      {
        name: "sort_order",
        label: "Sort order (0–9999, lower first)",
        type: "number",
        min: "0",
        max: "9999",
        step: "1",
        value: String(option.sort_order),
        required: true,
      },
      {
        name: "is_active",
        label: "Active at checkout",
        value: String(option.is_active),
        options: [
          { value: "true", label: "Active" },
          { value: "false", label: "Inactive (hidden)" },
        ],
      },
      {
        name: "reason",
        label: "Reason (3–500 characters)",
        required: true,
        placeholder: "Why is this option being updated?",
      },
    ],
    submitLabel: "Save option",
    submit: async (form) => {
      const optionLabel = validateLabel(form.get("label"));
      const sortOrder = validateSortOrder(form.get("sort_order"));
      const popular = String(form.get("popular")) === "true";
      const isActive = String(form.get("is_active")) === "true";
      const reason = validateReason(form.get("reason"));

      await api<PaymentOptionAdmin>(`/admin/payment-options/${option.id}`, {
        method: "PUT",
        body: JSON.stringify({
          label: optionLabel,
          popular,
          sort_order: sortOrder,
          is_active: isActive,
          reason,
        }),
      });
      actions.refresh();
      actions.notify(`Updated ${optionLabel} (${option.code}).`);
    },
  });
}

function openDeleteOptionDialog(actions: Actions, option: PaymentOptionAdmin) {
  actions.dialog({
    title: `Delete ${option.label} (${option.code})`,
    body: (
      <p className="muted">
        This permanently removes <strong>{option.label}</strong> (
        <code>{option.code}</code>, {label(option.kind)}) from checkout options.
        In-flight payments still settle. To hide it temporarily, edit and set{" "}
        <strong>Inactive</strong> instead.
      </p>
    ),
    fields: [
      {
        name: "reason",
        label: "Reason for deletion (3–500 characters)",
        required: true,
        placeholder: "Why is this bank or wallet being removed?",
      },
    ],
    submitLabel: "Delete permanently",
    submit: async (form) => {
      const reason = validateReason(form.get("reason"));
      await api(
        `/admin/payment-options/${option.id}?reason=${encodeURIComponent(reason)}`,
        { method: "DELETE" },
      );
      actions.refresh();
      actions.notify(`Deleted ${option.label} (${option.code}).`);
    },
  });
}

function PaymentMethodsCard({
  actions,
  timeZone,
}: {
  actions: Actions;
  timeZone: string;
}) {
  const state = useApi<[PaymentMethodsAdmin]>(["/admin/payment-methods"]);
  const methods = state.data?.[0] ?? null;

  const [draft, setDraft] = useState<Record<MethodKey, boolean> | null>(null);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [error, setError] = useState("");

  if (!methods) {
    return (
      <DashCard
        title="Checkout payment methods"
        sub="Toggle Easebuzz checkout methods globally. Effective live status requires both the CMS switch and the server env kill switch."
      >
        <LoadState error={state.error} retry={actions.refresh} />
      </DashCard>
    );
  }

  const current: Record<MethodKey, boolean> = draft ?? {
    upi_intent: methods.upi_intent,
    upi_collect: methods.upi_collect,
    netbanking: methods.netbanking,
    wallet: methods.wallet,
    card: methods.card,
  };

  const dirty =
    draft !== null && METHOD_META.some((m) => draft[m.key] !== methods[m.key]);

  const toggleMethod = (key: MethodKey, nextValue: boolean) => {
    setConflict(false);
    setError("");
    setDraft({
      ...current,
      [key]: nextValue,
    });
  };

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!methods) return;
    setError("");
    setConflict(false);
    let cleanReason: string;
    try {
      cleanReason = validateReason(reason);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid reason.");
      return;
    }

    setSaving(true);
    try {
      await api<PaymentMethodsAdmin>("/admin/payment-methods", {
        method: "PUT",
        body: JSON.stringify({
          upi_intent: current.upi_intent,
          upi_collect: current.upi_collect,
          netbanking: current.netbanking,
          wallet: current.wallet,
          card: current.card,
          version: methods.version ?? null,
          reason: cleanReason,
        }),
      });
      setDraft(null);
      setReason("");
      actions.refresh();
      actions.notify("Checkout payment method switches updated.");
    } catch (err) {
      if (err instanceof RequestError && err.code === "VERSION_CONFLICT") {
        setConflict(true);
        setError(
          "Payment method switches changed while you were editing. Reload before saving.",
        );
      } else {
        setError(
          err instanceof Error
            ? err.message
            : "Could not save payment methods.",
        );
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <DashCard
      title="Checkout payment methods"
      sub="Global switches for Easebuzz checkout. Switching a method on cannot override an off EASEBUZZ_*_ENABLED env kill switch."
      action={
        <div className="flex items-center gap-2">
          {methods.updated_at && (
            <small className="drivers-hint">
              Updated {dateTime(methods.updated_at, timeZone)}
              {methods.version != null ? ` · v${methods.version}` : ""}
            </small>
          )}
          <button
            type="button"
            className="dash-button"
            onClick={() => {
              setDraft(null);
              setConflict(false);
              setError("");
              actions.refresh();
            }}
          >
            <RefreshCw size={13} aria-hidden="true" /> Refresh
          </button>
        </div>
      }
    >
      <div className="orders-table-wrap">
        <table className="dash-table">
          <thead>
            <tr>
              <th>Method</th>
              <th>CMS switch</th>
              <th>Env kill switch</th>
              <th>Effective (live)</th>
            </tr>
          </thead>
          <tbody>
            {METHOD_META.map((m) => {
              const cmsOn = current[m.key];
              const envOn = Boolean(methods.env_enabled?.[m.key]);
              const savedEffective = Boolean(methods.effective?.[m.key]);
              const previewEffective = cmsOn && envOn;
              const envBlocking = cmsOn && !envOn;
              return (
                <tr key={m.key}>
                  <td>
                    <strong>{m.name}</strong>
                    <small className="drivers-hint">{m.desc}</small>
                  </td>
                  <td>
                    <label className="pricing-check text-xs font-semibold">
                      <input
                        type="checkbox"
                        checked={cmsOn}
                        disabled={saving}
                        onChange={(e) => toggleMethod(m.key, e.target.checked)}
                      />
                      <span>{cmsOn ? "Enabled" : "Disabled"}</span>
                    </label>
                  </td>
                  <td>
                    <span
                      className={envOn ? "order-pill good" : "order-pill bad"}
                    >
                      {envOn ? "Env ON" : "Env OFF (kill-switched)"}
                    </span>
                  </td>
                  <td>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={
                          previewEffective
                            ? "order-pill good"
                            : "order-pill bad"
                        }
                      >
                        {previewEffective ? "Live: Active" : "Live: Off"}
                      </span>
                      {dirty && previewEffective !== savedEffective && (
                        <small className="drivers-hint">(after save)</small>
                      )}
                      {envBlocking && (
                        <small className="drivers-hint inline-flex items-center gap-1 text-amber-700 dark:text-amber-300">
                          <ShieldAlert size={11} aria-hidden="true" /> Blocked
                          by env switch
                        </small>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {conflict && (
        <div
          role="alert"
          className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs"
        >
          <span>{error}</span>
          <button
            type="button"
            className="dash-button"
            onClick={() => {
              setDraft(null);
              setConflict(false);
              setError("");
              actions.refresh();
            }}
          >
            <RefreshCw size={13} aria-hidden="true" /> Reload latest
          </button>
        </div>
      )}

      {error && !conflict && (
        <p className="inline-error mt-2" role="alert">
          {error}
        </p>
      )}

      {dirty && (
        <form
          className="orders-filters mt-3"
          onSubmit={(e) => void handleSave(e)}
        >
          <input
            aria-label="Reason for payment method change"
            placeholder="Reason for change (3–500 characters)"
            maxLength={500}
            value={reason}
            disabled={saving}
            onChange={(e) => setReason(e.target.value)}
          />
          <button
            type="submit"
            className="dash-button"
            disabled={saving || conflict}
          >
            {saving ? "Saving…" : "Save switches"}
          </button>
          <button
            type="button"
            className="dash-button"
            disabled={saving}
            onClick={() => {
              setDraft(null);
              setReason("");
              setConflict(false);
              setError("");
            }}
          >
            Undo
          </button>
        </form>
      )}
    </DashCard>
  );
}

function PaymentOptionsCard({
  actions,
  timeZone,
}: {
  actions: Actions;
  timeZone: string;
}) {
  const [kindFilter, setKindFilter] = useState<"ALL" | "NETBANKING" | "WALLET">(
    "ALL",
  );
  const [activeFilter, setActiveFilter] = useState<"ALL" | "true" | "false">(
    "ALL",
  );
  const [search, setSearch] = useState("");

  const queryPath = useMemo(() => {
    const params = new URLSearchParams();
    if (kindFilter !== "ALL") params.set("kind", kindFilter);
    if (activeFilter !== "ALL") params.set("active", activeFilter);
    const qs = params.toString();
    return `/admin/payment-options${qs ? `?${qs}` : ""}`;
  }, [kindFilter, activeFilter]);

  const state = useApi<[PaymentOptionAdmin[]]>([queryPath]);
  const options = useMemo(() => state.data?.[0] ?? [], [state.data]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.code.toLowerCase().includes(q) ||
        opt.label.toLowerCase().includes(q),
    );
  }, [options, search]);

  return (
    <DashCard
      title="Easebuzz netbanking & wallets"
      sub="Banks and wallets shown in customer checkout, ordered by kind, popular first, sort order and label."
      action={
        <button
          type="button"
          className="dash-button"
          onClick={() => openCreateOptionDialog(actions)}
        >
          <Plus size={14} aria-hidden="true" /> Add bank / wallet
        </button>
      }
    >
      <div className="orders-filters">
        <input
          aria-label="Search payment options"
          placeholder="Search code or label…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          aria-label="Option kind"
          value={kindFilter}
          onChange={(e) =>
            setKindFilter(e.target.value as "ALL" | "NETBANKING" | "WALLET")
          }
        >
          <option value="ALL">All kinds</option>
          <option value="NETBANKING">Netbanking</option>
          <option value="WALLET">Wallet</option>
        </select>
        <select
          aria-label="Active status"
          value={activeFilter}
          onChange={(e) =>
            setActiveFilter(e.target.value as "ALL" | "true" | "false")
          }
        >
          <option value="ALL">Active &amp; inactive</option>
          <option value="true">Active only</option>
          <option value="false">Inactive only</option>
        </select>
        {(search || kindFilter !== "ALL" || activeFilter !== "ALL") && (
          <button
            type="button"
            className="dash-button"
            onClick={() => {
              setSearch("");
              setKindFilter("ALL");
              setActiveFilter("ALL");
            }}
          >
            Clear filters
          </button>
        )}
      </div>

      {!state.data ? (
        <LoadState error={state.error} retry={actions.refresh} />
      ) : filtered.length === 0 ? (
        <p className="dash-empty orders-empty">
          No payment options match these filters.
        </p>
      ) : (
        <>
          <div className="orders-table-wrap">
            <table className="dash-table">
              <thead>
                <tr>
                  <th>Kind</th>
                  <th>Code</th>
                  <th>Label</th>
                  <th>Popular</th>
                  <th>Sort order</th>
                  <th>Status</th>
                  <th>Updated</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {filtered.map((opt) => (
                  <tr key={opt.id}>
                    <td>
                      <span
                        className={
                          opt.kind === "NETBANKING"
                            ? "order-pill live"
                            : "order-pill wait"
                        }
                      >
                        {label(opt.kind)}
                      </span>
                    </td>
                    <td className="font-mono text-xs font-semibold">
                      {opt.code}
                    </td>
                    <td>
                      <strong>{opt.label}</strong>
                    </td>
                    <td>
                      {opt.popular ? (
                        <span className="order-pill good">Popular</span>
                      ) : (
                        <span className="text-xs text-[var(--muted)]">No</span>
                      )}
                    </td>
                    <td className="orders-num">{number(opt.sort_order)}</td>
                    <td>
                      <span
                        className={
                          opt.is_active ? "order-pill good" : "order-pill bad"
                        }
                      >
                        {opt.is_active ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="orders-date">
                      {dateTime(opt.updated_at, timeZone)}
                    </td>
                    <td className="staff-row-actions">
                      <button
                        type="button"
                        className="dash-button"
                        onClick={() => openEditOptionDialog(actions, opt)}
                      >
                        <Pencil size={13} aria-hidden="true" /> Edit
                      </button>
                      <button
                        type="button"
                        className="dash-button drivers-danger"
                        onClick={() => openDeleteOptionDialog(actions, opt)}
                      >
                        <Trash2 size={13} aria-hidden="true" /> Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted">
            Showing {number(filtered.length)} of {number(options.length)}{" "}
            configured checkout options.
          </p>
        </>
      )}
    </DashCard>
  );
}

export function CheckoutPaymentsPanel({ actions }: { actions: Actions }) {
  const { activeMarket } = useWorkspace();
  const timeZone = activeMarket?.timezone || "Asia/Kolkata";

  return (
    <div className="orders">
      <PaymentMethodsCard actions={actions} timeZone={timeZone} />
      <PaymentOptionsCard actions={actions} timeZone={timeZone} />
    </div>
  );
}
