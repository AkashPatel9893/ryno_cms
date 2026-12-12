"use client";
import { useState } from "react";
import { AlertCircle, Download, Play } from "lucide-react";
import {
  dateTime,
  download,
  label,
  number,
  useApi,
  useWorkspace,
  type Actions,
  type Page,
  type PermCode,
} from "@/lib/cms/client";
import { attempt } from "@/components/cms/screen-utils";
import { LoadState, Pager } from "@/components/cms/ui";
import { DashCard } from "@/components/cms/ops-ui";
import { Modal } from "@/components/cms/modal";

export type TransferItem = {
  id: string;
  direction: "IMPORT" | "EXPORT";
  dataset: string;
  status: string;
  record_count: number;
  committed_rows: number | null;
  created_by: string;
  market_id: string | null;
  created_at: string;
};

export type TransferFilters = {
  dataset: string;
  status: string;
  direction: string;
};

export type ImportErrorRow = {
  row: number;
  column: string | null;
  code: string;
  message: string;
};

type ImportErrorList = {
  items: ImportErrorRow[];
  total_count: number;
};

const tone: Record<string, string> = {
  READY: "good",
  COMPLETED: "good",
  VALIDATED: "live",
  UPLOADED: "wait",
  NEEDS_REVIEW: "wait",
  FAILED: "bad",
  EXPIRED: "",
};

const TRANSFER_STATUSES = [
  "UPLOADED",
  "VALIDATED",
  "NEEDS_REVIEW",
  "COMPLETED",
  "FAILED",
  "READY",
  "EXPIRED",
] as const;

const TRANSFER_DATASETS: {
  value: string;
  label: string;
  perm: PermCode;
  directions: ("IMPORT" | "EXPORT")[];
}[] = [
  {
    value: "customers",
    label: "Customers",
    perm: "customers.manage",
    directions: ["IMPORT", "EXPORT"],
  },
  {
    value: "riders",
    label: "Riders (invitations)",
    perm: "drivers.manage",
    directions: ["IMPORT"],
  },
  {
    value: "business_accounts",
    label: "Business accounts",
    perm: "partners.manage",
    directions: ["IMPORT", "EXPORT"],
  },
  {
    value: "order_register",
    label: "Order register",
    perm: "orders.manage",
    directions: ["EXPORT"],
  },
  {
    value: "finance_statement",
    label: "Finance statement",
    perm: "reports.read",
    directions: ["EXPORT"],
  },
  {
    value: "reconciliation",
    label: "Reconciliation",
    perm: "reports.read",
    directions: ["EXPORT"],
  },
];

const RESUMABLE_IMPORT_STATUSES = new Set([
  "UPLOADED",
  "VALIDATED",
  "NEEDS_REVIEW",
]);
const ERROR_CHECKABLE_IMPORT_STATUSES = new Set([
  "NEEDS_REVIEW",
  "FAILED",
  "VALIDATED",
]);

function ImportErrorsModal({
  importId,
  dataset,
  actions,
  onClose,
}: {
  importId: string;
  dataset: string;
  actions: Actions;
  onClose: () => void;
}) {
  const state = useApi<[ImportErrorList]>([
    `/admin/data/imports/${importId}/errors`,
  ]);
  const list = state.data?.[0] ?? null;

  return (
    <Modal
      onClose={onClose}
      value={{
        title: `Import validation errors · ${label(dataset)}`,
        body: !list ? (
          <LoadState error={state.error} retry={actions.refresh} />
        ) : list.items.length === 0 ? (
          <p className="dash-empty">
            No validation errors recorded for this import job.
          </p>
        ) : (
          <div className="stack">
            <p className="muted text-xs">
              Showing all {number(list.total_count)} validation{" "}
              {list.total_count === 1 ? "error" : "errors"} (row 1 is the CSV
              header, row 2 is the first data row). Source values are never
              echoed.
            </p>
            <div className="max-h-[420px] overflow-auto rounded-lg border border-[var(--line)]">
              <table className="dash-table">
                <thead>
                  <tr>
                    <th>Row</th>
                    <th>Column</th>
                    <th>Code</th>
                    <th>Message</th>
                  </tr>
                </thead>
                <tbody>
                  {list.items.map((err, idx) => (
                    <tr
                      key={`${err.row}-${err.column ?? "row"}-${err.code}-${idx}`}
                    >
                      <td className="orders-num">{number(err.row)}</td>
                      <td>{err.column || "Whole row"}</td>
                      <td>
                        <code className="text-xs">{err.code}</code>
                      </td>
                      <td>{err.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ),
      }}
    />
  );
}

/** Every import and export job, newest first, with filters, download, full error viewer, and import resume. */
export function TransferHistory({
  transfers,
  error,
  actions,
  filters,
  onFiltersChange,
  historyCursors,
  setHistoryCursors,
  onResumeImport,
  resumingId,
}: {
  transfers: Page<TransferItem> | null;
  error: string | null;
  actions: Actions;
  filters: TransferFilters;
  onFiltersChange: (next: TransferFilters) => void;
  historyCursors: string[];
  setHistoryCursors: (value: string[]) => void;
  onResumeImport?: (importId: string) => void;
  resumingId?: string | null;
}) {
  const { can } = useWorkspace();
  const canImport = can("data.import");
  const canExport = can("data.export");
  const [errorsJob, setErrorsJob] = useState<{
    id: string;
    dataset: string;
  } | null>(null);

  const allowedDatasets = TRANSFER_DATASETS.filter(
    (d) =>
      can(d.perm) &&
      ((canImport && d.directions.includes("IMPORT")) ||
        (canExport && d.directions.includes("EXPORT"))),
  );

  const cursor = historyCursors.at(-1) || "";
  const updateFilter = (patch: Partial<TransferFilters>) => {
    onFiltersChange({ ...filters, ...patch });
    setHistoryCursors([""]);
  };

  return (
    <>
      <DashCard
        title="Transfer history"
        sub="Every visible import and export job on the server, newest first."
      >
        <div className="drivers-filters">
          <select
            aria-label="Direction"
            value={filters.direction}
            onChange={(e) => updateFilter({ direction: e.target.value })}
          >
            <option value="">All directions</option>
            {canImport && <option value="IMPORT">Imports</option>}
            {canExport && <option value="EXPORT">Exports</option>}
          </select>
          <select
            aria-label="Dataset"
            value={filters.dataset}
            onChange={(e) => updateFilter({ dataset: e.target.value })}
          >
            <option value="">All datasets</option>
            {allowedDatasets.map((d) => (
              <option key={d.value} value={d.value}>
                {d.label}
              </option>
            ))}
          </select>
          <select
            aria-label="Status"
            value={filters.status}
            onChange={(e) => updateFilter({ status: e.target.value })}
          >
            <option value="">All statuses</option>
            {TRANSFER_STATUSES.map((s) => (
              <option key={s} value={s}>
                {label(s)}
              </option>
            ))}
          </select>
          {(filters.dataset || filters.status || filters.direction) && (
            <button
              type="button"
              className="dash-button"
              onClick={() =>
                updateFilter({ dataset: "", status: "", direction: "" })
              }
            >
              Clear filters
            </button>
          )}
        </div>

        {!transfers ? (
          <LoadState error={error} retry={actions.refresh} />
        ) : transfers.items.length === 0 ? (
          <p className="dash-empty orders-empty">
            No matching transfers. Import or export a CSV to create one.
          </p>
        ) : (
          <>
            <div className="orders-table-wrap">
              <table className="dash-table">
                <thead>
                  <tr>
                    <th>Dataset</th>
                    <th>Direction</th>
                    <th>Records</th>
                    <th>Created</th>
                    <th>Status</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {transfers.items.map((r) => {
                    const isImport = r.direction === "IMPORT";
                    const canResume =
                      canImport &&
                      isImport &&
                      Boolean(onResumeImport) &&
                      RESUMABLE_IMPORT_STATUSES.has(r.status);
                    const canViewErrors =
                      canImport &&
                      isImport &&
                      ERROR_CHECKABLE_IMPORT_STATUSES.has(r.status);

                    return (
                      <tr key={r.id}>
                        <td>
                          <strong>{label(r.dataset)}</strong>
                          <small>
                            Job <code>{r.id.slice(0, 8)}</code>
                          </small>
                        </td>
                        <td>
                          <span
                            className={"order-pill " + (isImport ? "live" : "")}
                          >
                            {label(r.direction)}
                          </span>
                        </td>
                        <td className="orders-num">
                          {isImport
                            ? `${number(r.committed_rows ?? 0)} of ${number(r.record_count)}`
                            : number(r.record_count)}
                        </td>
                        <td className="orders-date">
                          {dateTime(r.created_at)}
                        </td>
                        <td>
                          <span
                            className={"order-pill " + (tone[r.status] ?? "")}
                          >
                            {label(r.status)}
                          </span>
                        </td>
                        <td>
                          <div className="drivers-row-actions">
                            {r.direction === "EXPORT" ? (
                              <>
                                <button
                                  type="button"
                                  className="dash-button"
                                  onClick={() =>
                                    actions.inspect(
                                      "Export job",
                                      `/admin/data/exports/${r.id}`,
                                    )
                                  }
                                >
                                  Details
                                </button>
                                {r.status === "READY" && canExport && (
                                  <button
                                    type="button"
                                    className="dash-button live-refresh"
                                    onClick={() =>
                                      attempt(actions, async () => {
                                        await download(
                                          `/admin/data/exports/${r.id}/download`,
                                        );
                                        actions.notify("Export downloaded.");
                                      })
                                    }
                                  >
                                    <Download size={13} aria-hidden="true" />{" "}
                                    Download
                                  </button>
                                )}
                              </>
                            ) : (
                              <>
                                {canResume && (
                                  <button
                                    type="button"
                                    className="dash-button live-refresh"
                                    disabled={resumingId === r.id}
                                    onClick={() => onResumeImport?.(r.id)}
                                  >
                                    <Play size={12} aria-hidden="true" />{" "}
                                    {resumingId === r.id
                                      ? "Loading…"
                                      : "Resume"}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="dash-button"
                                  onClick={() =>
                                    actions.inspect(
                                      "Import job",
                                      `/admin/data/imports/${r.id}`,
                                    )
                                  }
                                >
                                  Log
                                </button>
                                {canViewErrors && (
                                  <button
                                    type="button"
                                    className="dash-button"
                                    onClick={() =>
                                      setErrorsJob({
                                        id: r.id,
                                        dataset: r.dataset,
                                      })
                                    }
                                  >
                                    <AlertCircle size={12} aria-hidden="true" />{" "}
                                    View errors
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pager
              count={transfers.total_count}
              cursor={cursor}
              next={transfers.next_cursor}
              onNext={(next) => setHistoryCursors([...historyCursors, next])}
              onPrevious={() => setHistoryCursors(historyCursors.slice(0, -1))}
            />
          </>
        )}
      </DashCard>

      {errorsJob && (
        <ImportErrorsModal
          importId={errorsJob.id}
          dataset={errorsJob.dataset}
          actions={actions}
          onClose={() => setErrorsJob(null)}
        />
      )}
    </>
  );
}
