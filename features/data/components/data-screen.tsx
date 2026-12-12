"use client";
import { useEffect, useState } from "react";
import { Download, RotateCcw, Upload } from "lucide-react";
import {
  api,
  dateTime,
  download,
  exportData,
  label,
  number,
  post,
  scopeQuery,
  useApi,
  useWorkspace,
  type Page,
  type PermCode,
  type Row,
} from "@/lib/cms/client";
import { LoadState } from "@/components/cms/ui";
import { DashCard, KpiRow } from "@/components/cms/ops-ui";
import { attempt, type ScreenProps } from "@/components/cms/screen-utils";
import {
  TransferHistory,
  type ImportErrorRow,
  type TransferFilters,
  type TransferItem,
} from "./transfer-history";

type Totals = {
  imports_count: number;
  exports_count: number;
  committed_records: number;
  last_transfer_at: string | null;
};

type TemplateItem = {
  dataset: string;
  schema_version: string;
  formats: string[];
  required_fields: string[];
  optional_fields: string[];
  required_permission: string;
  notes: string;
};

type ImportJobDetail = {
  id: string;
  dataset: string;
  schema_version: string;
  original_filename: string;
  size_bytes: number;
  status: string;
  total_rows: number;
  valid_rows: number;
  invalid_rows: number;
  committed_rows: number;
  market_id: string;
  version: number;
  created_at: string;
  validated_at: string | null;
  committed_at: string | null;
  failure_code: string | null;
  failure_message: string | null;
  errors: ImportErrorRow[];
};

type ExportSetDef = {
  value: string;
  name: string;
  note: string;
  perm: PermCode;
  unscoped?: boolean;
};

const exportSets: ExportSetDef[] = [
  {
    value: "order_register",
    name: "Order register",
    note: "Orders in the selected market & period",
    perm: "orders.manage",
  },
  {
    value: "customers",
    name: "Customers",
    note: "Customers in the selected market & period",
    perm: "customers.manage",
  },
  {
    value: "business_accounts",
    name: "Business accounts",
    note: "Global B2B commercial profiles (all markets)",
    perm: "partners.manage",
    unscoped: true,
  },
  {
    value: "finance_statement",
    name: "Finance statement",
    note: "Operational finance lines for the selected period",
    perm: "reports.read",
  },
  {
    value: "reconciliation",
    name: "Reconciliation",
    note: "Control checks for the selected market & period",
    perm: "reports.read",
  },
];

const tabs = ["Import & export", "Transfer history", "Templates"] as const;
type Tab = (typeof tabs)[number];

export function DataScreen({ period, actions }: ScreenProps) {
  const { activeMarket, can, loaded } = useWorkspace();
  const [tab, setTab] = useState<Tab>("Import & export");
  const [historyCursors, setHistoryCursors] = useState<string[]>([""]);
  const [filters, setFilters] = useState<TransferFilters>({
    dataset: "",
    status: "",
    direction: "",
  });
  const [resumedJob, setResumedJob] = useState<ImportJobDetail | null>(null);
  const [resumingId, setResumingId] = useState<string | null>(null);

  const canImport = loaded && can("data.import");
  const canExport = loaded && can("data.export");
  const canTransfers = loaded && (canImport || canExport);
  const canOrders = loaded && can("orders.manage");
  const canCustomers = loaded && can("customers.manage");
  const canPartners = loaded && can("partners.manage");

  const historyCursor = historyCursors.at(-1) || "";
  const transferParams = new URLSearchParams({ limit: "20" });
  if (historyCursor) transferParams.set("cursor", historyCursor);
  if (filters.dataset) transferParams.set("dataset", filters.dataset);
  if (filters.status) transferParams.set("status", filters.status);
  if (filters.direction) transferParams.set("direction", filters.direction);

  // Separate permission-gated queries so single-permission admins (Import-only or Export-only) never 403.
  const templatesQuery = useApi<[TemplateItem[]]>(
    ["/admin/data/templates"],
    canImport,
  );
  const transfersQuery = useApi<[Page<TransferItem>]>(
    [`/admin/data/transfers?${transferParams}`],
    canTransfers,
  );
  const totalsQuery = useApi<[Totals]>(["/admin/data/summary"], canTransfers);
  const ordersQuery = useApi<[{ total_count: number }]>(
    [`/admin/order-register/summary?${scopeQuery(period, activeMarket?.id)}`],
    canExport && canOrders,
  );
  const customersQuery = useApi<[Page<Row>]>(
    [
      `/admin/customers?${scopeQuery(period, activeMarket?.id, { limit: "1" })}`,
    ],
    canExport && canCustomers,
  );
  const businessAccountsQuery = useApi<[Page<Row>]>(
    ["/admin/business-accounts?limit=1"],
    canExport && canPartners,
  );

  if (!loaded) {
    return <LoadState error={null} retry={actions.refresh} />;
  }

  const totals = totalsQuery.data?.[0] ?? null;
  const templates = templatesQuery.data?.[0] ?? null;
  const transfers = transfersQuery.data?.[0] ?? null;

  const counts: Record<string, number | undefined> = {
    order_register: ordersQuery.data?.[0].total_count,
    customers: customersQuery.data?.[0].total_count,
    business_accounts: businessAccountsQuery.data?.[0].total_count,
  };

  const handleResumeImport = async (importId: string) => {
    setResumingId(importId);
    try {
      const detail = await api<ImportJobDetail>(
        `/admin/data/imports/${importId}`,
      );
      setResumedJob(detail);
      setTab("Import & export");
      actions.notify(
        `Loaded ${detail.original_filename} (${label(detail.status)}).`,
      );
    } catch (err) {
      actions.notify(
        err instanceof Error ? err.message : "Could not load import job.",
      );
    } finally {
      setResumingId(null);
    }
  };

  const history = (
    <TransferHistory
      transfers={transfers}
      error={transfersQuery.error}
      actions={actions}
      filters={filters}
      onFiltersChange={setFilters}
      historyCursors={historyCursors}
      setHistoryCursors={setHistoryCursors}
      onResumeImport={canImport ? handleResumeImport : undefined}
      resumingId={resumingId}
    />
  );

  return (
    <div className="orders">
      <KpiRow
        items={[
          {
            label: "Import jobs",
            value: totals ? number(totals.imports_count) : null,
            note: "Uploaded to the server",
          },
          {
            label: "Records imported",
            value: totals ? number(totals.committed_records) : null,
            note: "From validated imports only",
          },
          {
            label: "Exports",
            value: totals ? number(totals.exports_count) : null,
            note: "CSV snapshots generated",
          },
          {
            label: "Last transfer",
            value: totals
              ? totals.last_transfer_at
                ? dateTime(totals.last_transfer_at)
                : "—"
              : null,
            note: totals
              ? totals.last_transfer_at
                ? "Most recent job"
                : "No transfers yet"
              : null,
          },
        ]}
      />
      <div className="orders-tabs">
        <div role="tablist" aria-label="Data views">
          {tabs.map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              className={tab === t ? "active" : ""}
              onClick={() => setTab(t)}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {tab === "Import & export" && (
        <>
          <div className="dash-grid">
            {canImport ? (
              templates ? (
                <ImportCard
                  key={resumedJob ? `resume-${resumedJob.id}` : "new-import"}
                  templates={templates}
                  actions={actions}
                  externalJob={resumedJob}
                  onClearExternalJob={() => setResumedJob(null)}
                />
              ) : (
                <DashCard title="Import records">
                  <LoadState
                    error={templatesQuery.error}
                    retry={actions.refresh}
                  />
                </DashCard>
              )
            ) : (
              <DashCard
                title="Import records"
                sub="Requires the data.import permission."
              >
                <p className="dash-empty">
                  Your role has export-only access. Ask a super admin for{" "}
                  <code>data.import</code> to upload CSV imports.
                </p>
              </DashCard>
            )}

            {canExport ? (
              <ExportCard period={period} actions={actions} counts={counts} />
            ) : (
              <DashCard
                title="Export data"
                sub="Requires the data.export permission."
              >
                <p className="dash-empty">
                  Your role has import-only access. Ask a super admin for{" "}
                  <code>data.export</code> to generate CSV snapshots.
                </p>
              </DashCard>
            )}
          </div>
          {history}
        </>
      )}

      {tab === "Transfer history" && history}

      {tab === "Templates" && (
        <DashCard
          title="Import templates"
          sub="Columns, permissions, and commit rules for each importable CSV dataset."
        >
          {!canImport ? (
            <p className="dash-empty orders-empty">
              Requires <code>data.import</code> to view and download import
              templates.
            </p>
          ) : !templates ? (
            <LoadState error={templatesQuery.error} retry={actions.refresh} />
          ) : (
            <div className="orders-table-wrap">
              <table className="dash-table">
                <thead>
                  <tr>
                    <th>Dataset</th>
                    <th>Required columns</th>
                    <th>Required permission</th>
                    <th>Commit behaviour & notes</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {templates.map((r) => (
                    <tr key={r.dataset}>
                      <td>
                        <strong>{label(r.dataset)}</strong>
                        <small>
                          v{r.schema_version} ·{" "}
                          {r.formats.join(", ").toUpperCase()}
                        </small>
                      </td>
                      <td className="drivers-hint">
                        {Array.isArray(r.required_fields)
                          ? r.required_fields.join(", ")
                          : "—"}
                      </td>
                      <td>
                        <code className="text-xs">{r.required_permission}</code>
                        {!can(r.required_permission as PermCode) && (
                          <small className="text-amber-700 dark:text-amber-300">
                            Missing on your role
                          </small>
                        )}
                      </td>
                      <td className="text-xs text-[var(--muted)]">{r.notes}</td>
                      <td>
                        <button
                          type="button"
                          className="dash-button live-refresh"
                          onClick={() =>
                            attempt(actions, async () => {
                              await download(
                                `/admin/data/templates/${r.dataset}`,
                              );
                              actions.notify("Template downloaded.");
                            })
                          }
                        >
                          <Download size={13} aria-hidden="true" /> CSV template
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </DashCard>
      )}
    </div>
  );
}

/** Upload → validate → confirm. Nothing is written to live records until the last step. */
function ImportCard({
  templates,
  actions,
  externalJob,
  onClearExternalJob,
}: {
  templates: TemplateItem[];
  actions: ScreenProps["actions"];
  externalJob: ImportJobDetail | null;
  onClearExternalJob: () => void;
}) {
  const { activeMarket, markets, can } = useWorkspace();
  const permittedTemplates = templates.filter((t) =>
    can(t.required_permission as PermCode),
  );
  const initialDataset =
    permittedTemplates[0]?.dataset ?? templates[0]?.dataset ?? "customers";

  const [dataset, setDataset] = useState(initialDataset);
  const [marketId, setMarketId] = useState(activeMarket?.id ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [localJob, setLocalJob] = useState<ImportJobDetail | null>(null);
  const [reason, setReason] = useState("Confirmed validated import from CMS");
  const [allErrors, setAllErrors] = useState<ImportErrorRow[] | null>(null);
  const [loadingErrors, setLoadingErrors] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);

  const job = localJob ?? externalJob;
  const activeDataset = job?.dataset ?? dataset;
  const template = templates.find((r) => r.dataset === activeDataset);
  const hasDatasetPerm = template
    ? can(template.required_permission as PermCode)
    : false;

  const step = !job
    ? 1
    : job.status === "VALIDATED"
      ? 3
      : job.status === "COMPLETED"
        ? 4
        : 2;

  const displayedErrors = allErrors ?? job?.errors ?? [];

  // Fetch complete error list when the job detail returned a capped slice (backend embeds first 50).
  useEffect(() => {
    let cancelled = false;
    if (
      !job ||
      job.invalid_rows <= job.errors.length ||
      job.errors.length === 0
    ) {
      return;
    }
    const fetchAll = async () => {
      setLoadingErrors(true);
      try {
        const res = await api<{ items: ImportErrorRow[]; total_count: number }>(
          `/admin/data/imports/${job.id}/errors`,
        );
        if (!cancelled) setAllErrors(res.items);
      } catch {
        // Keep the embedded errors if fetching all fails.
      } finally {
        if (!cancelled) setLoadingErrors(false);
      }
    };
    void fetchAll();
    return () => {
      cancelled = true;
    };
  }, [job]);

  const resetJob = () => {
    setFile(null);
    setLocalJob(null);
    setAllErrors(null);
    setError("");
    onClearExternalJob();
  };

  const choose = (next: File | undefined) => {
    setError("");
    setLocalJob(null);
    setAllErrors(null);
    onClearExternalJob();
    if (
      next &&
      (!next.name.toLowerCase().endsWith(".csv") ||
        next.size > 20 * 1024 * 1024)
    ) {
      setFile(null);
      setError(
        "Choose a UTF-8 CSV file up to 20 MB. Excel (.xlsx/.xls) files are not supported yet.",
      );
      return;
    }
    setFile(next ?? null);
  };

  const nextAction = async () => {
    setError("");
    setBusy(true);
    try {
      if (!job) {
        if (!file) return;
        const form = new FormData();
        form.set("file", file);
        form.set("dataset", dataset);
        if (marketId) form.set("market_id", marketId);
        const uploaded = await api<ImportJobDetail>("/admin/data/imports", {
          method: "POST",
          body: form,
        });
        setLocalJob(uploaded);
        setAllErrors(null);
        actions.notify("File uploaded. Validate it next.");
      } else if (job.status === "UPLOADED" || job.status === "NEEDS_REVIEW") {
        const validated = await post<ImportJobDetail>(
          `/admin/data/imports/${job.id}/validate`,
          { version: job.version },
        );
        setLocalJob(validated);
        setAllErrors(null);
        actions.notify(
          validated.status === "VALIDATED"
            ? "Validation passed. Confirm to import."
            : "Validation found errors. Review the errors, fix the CSV, and re-upload.",
        );
      } else if (job.status === "VALIDATED") {
        const trimmedReason = reason.trim();
        if (trimmedReason.length < 3) {
          setError("Enter a commit reason of at least 3 characters.");
          return;
        }
        const committed = await post<ImportJobDetail>(
          `/admin/data/imports/${job.id}/commit`,
          {
            version: job.version,
            reason: trimmedReason,
          },
          true,
        );
        setLocalJob(committed);
        actions.notify(`${number(committed.committed_rows)} records imported.`);
      } else {
        resetJob();
        return;
      }
      actions.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import failed. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <DashCard
      title="Import records"
      sub="UTF-8 CSV, up to 20 MB or 10,000 rows."
      action={
        job ? (
          <button
            type="button"
            className="dash-button"
            disabled={busy}
            onClick={resetJob}
          >
            <RotateCcw size={12} aria-hidden="true" /> Start over
          </button>
        ) : undefined
      }
    >
      <ol className="data-steps" aria-label="Import progress">
        {["Upload", "Validate", "Confirm"].map((s, i) => (
          <li
            key={s}
            className={step > i + 1 ? "done" : step === i + 1 ? "current" : ""}
            aria-current={step === i + 1 ? "step" : undefined}
          >
            <span>{i + 1}</span> {s}
          </li>
        ))}
      </ol>

      <div className="zones-form-row">
        <label className="data-field">
          <span>Dataset</span>
          <select
            disabled={busy || job != null}
            value={activeDataset}
            onChange={(e) => {
              setDataset(e.target.value);
              resetJob();
            }}
          >
            {templates.map((r) => {
              const allowed = can(r.required_permission as PermCode);
              return (
                <option key={r.dataset} value={r.dataset} disabled={!allowed}>
                  {label(r.dataset)}
                  {allowed ? "" : ` (needs ${r.required_permission})`}
                </option>
              );
            })}
          </select>
        </label>

        {markets.length > 0 && (
          <label className="data-field">
            <span>Market (optional)</span>
            <select
              disabled={busy || job != null}
              value={job?.market_id ?? marketId}
              onChange={(e) => setMarketId(e.target.value)}
            >
              <option value="">Default workspace market</option>
              {markets.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.code})
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div
        className={"data-drop" + (dragging ? " over" : "")}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (!busy && !job) choose(e.dataTransfer.files[0]);
        }}
      >
        <Upload size={20} aria-hidden="true" />
        <strong>
          {job?.original_filename ?? file?.name ?? "Drop a CSV here"}
        </strong>
        <small>
          {job
            ? `${(job.size_bytes / 1024).toFixed(1)} KB · ${label(job.status)} · v${job.version}`
            : file
              ? `${(file.size / 1024).toFixed(1)} KB`
              : "or choose a file"}
        </small>
        {!job && (
          <label className="dash-button data-browse">
            Choose CSV
            <input
              type="file"
              accept=".csv,text/csv"
              disabled={busy || !hasDatasetPerm}
              onChange={(e) => {
                choose(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
        )}
      </div>

      {job && (
        <p className="drivers-hint">
          {number(job.total_rows)} rows · {number(job.valid_rows)} valid ·{" "}
          {number(job.invalid_rows)} invalid · {number(job.committed_rows)}{" "}
          imported
          {job.failure_message ? ` · Failed: ${job.failure_message}` : ""}
        </p>
      )}

      {job?.status === "VALIDATED" && (
        <label className="data-field">
          <span>Commit reason (audit log, min 3 chars)</span>
          <input
            value={reason}
            maxLength={500}
            disabled={busy}
            placeholder="Reason for committing this import"
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
      )}

      {displayedErrors.length > 0 && (
        <div className="space-y-1.5">
          <p className="drivers-hint">
            Showing {number(displayedErrors.length)} validation{" "}
            {displayedErrors.length === 1 ? "error" : "errors"}
            {loadingErrors ? " (loading full list…)" : ""}.
          </p>
          <div className="max-h-64 overflow-auto rounded-lg border border-[var(--line)]">
            <table className="dash-table">
              <thead>
                <tr>
                  <th>Row</th>
                  <th>Column</th>
                  <th>Code</th>
                  <th>Problem</th>
                </tr>
              </thead>
              <tbody>
                {displayedErrors.map((r, i) => (
                  <tr key={`${r.row}-${r.column ?? "row"}-${r.code}-${i}`}>
                    <td className="orders-num">{number(r.row)}</td>
                    <td>{r.column || "Whole row"}</td>
                    <td>
                      <code className="text-xs">{r.code}</code>
                    </td>
                    <td>{r.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {error && (
        <p className="order-error" role="alert">
          {error}
        </p>
      )}

      {(file || job) && (
        <button
          type="button"
          className="button primary"
          disabled={
            busy ||
            (!job && !hasDatasetPerm) ||
            (job?.status === "VALIDATED" && reason.trim().length < 3)
          }
          onClick={nextAction}
        >
          {busy
            ? "Working…"
            : !job
              ? "Upload CSV"
              : job.status === "UPLOADED" || job.status === "NEEDS_REVIEW"
                ? "Validate records"
                : job.status === "VALIDATED"
                  ? `Confirm import of ${number(job.valid_rows)} records`
                  : "Start another import"}
        </button>
      )}

      <p className="drivers-hint">
        Required:{" "}
        {Array.isArray(template?.required_fields)
          ? template.required_fields.join(", ")
          : "see the template"}
        .{" "}
        {template?.notes ||
          "Driver imports create invitations, not approved drivers."}
      </p>
    </DashCard>
  );
}

function ExportCard({
  period,
  actions,
  counts,
}: {
  period: ScreenProps["period"];
  actions: ScreenProps["actions"];
  counts: Record<string, number | undefined>;
}) {
  const { activeMarket, can } = useWorkspace();
  const permittedSets = exportSets.filter((e) => can(e.perm));
  const [selectedSet, setSelectedSet] = useState(
    permittedSets[0]?.value ?? exportSets[0].value,
  );
  const [busy, setBusy] = useState(false);

  const chosen =
    permittedSets.find((e) => e.value === selectedSet) ??
    permittedSets[0] ??
    null;
  const count = chosen ? counts[chosen.value] : undefined;

  return (
    <DashCard
      title="Export data"
      sub="Generate a frozen UTF-8 CSV snapshot (kept for 7 days)."
    >
      <div
        className="data-export-options"
        role="radiogroup"
        aria-label="Export dataset"
      >
        {exportSets.map((e) => {
          const allowed = can(e.perm);
          const active = chosen?.value === e.value;
          return (
            <button
              key={e.value}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={!allowed}
              className={
                "pricing-vehicle" +
                (active ? " active" : "") +
                (!allowed ? " opacity-50" : "")
              }
              onClick={() => allowed && setSelectedSet(e.value)}
            >
              <strong>{e.name}</strong>
              <small>{allowed ? e.note : `Requires ${e.perm}`}</small>
            </button>
          );
        })}
        <div
          className="pricing-vehicle cursor-not-allowed opacity-65"
          aria-disabled="true"
        >
          <strong className="flex items-center justify-between gap-2">
            Driver settlements
            <span className="order-pill wait">Coming soon</span>
          </strong>
          <small>
            Payout settlement ledger exports (<code>driver_settlements</code>)
            are not yet available.
          </small>
        </div>
      </div>

      {chosen ? (
        <>
          <p className="big-figure">
            {count == null
              ? chosen.unscoped
                ? "Global registry"
                : "Selected period"
              : number(count)}
            <small>
              {count == null ? "" : "records · "}
              {chosen.unscoped
                ? "all markets (unscoped)"
                : activeMarket
                  ? `${activeMarket.name} · ${chosen.note.toLowerCase()}`
                  : chosen.note.toLowerCase()}
            </small>
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="button primary live-refresh"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                await attempt(actions, async () => {
                  const n = chosen.unscoped
                    ? await exportData(chosen.value, null)
                    : await exportData(
                        chosen.value,
                        period,
                        {},
                        {
                          marketId: activeMarket?.id,
                        },
                      );
                  actions.notify(`${number(n)} records exported.`);
                  actions.refresh();
                });
                setBusy(false);
              }}
            >
              <Download size={14} aria-hidden="true" />{" "}
              {busy ? "Generating…" : "Generate CSV"}
            </button>
            <span className="order-pill wait">Excel (.xlsx) · Coming soon</span>
          </div>
        </>
      ) : (
        <p className="dash-empty">
          You hold <code>data.export</code>, but need at least one dataset
          permission (<code>orders.manage</code>, <code>customers.manage</code>,{" "}
          <code>partners.manage</code>, or <code>reports.read</code>) to export
          records.
        </p>
      )}
    </DashCard>
  );
}
