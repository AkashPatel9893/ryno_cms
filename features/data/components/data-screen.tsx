"use client";
import { useState } from "react";
import { Download, Upload } from "lucide-react";
import {
  api,
  dateTime,
  download,
  exportData,
  label,
  number,
  post,
  query,
  useApi,
  type Page,
  type Row,
} from "@/lib/cms/client";
import { LoadState } from "@/components/cms/ui";
import { DashCard, KpiRow } from "@/components/cms/ops-ui";
import { attempt, type ScreenProps } from "@/components/cms/screen-utils";
import { TransferHistory } from "./transfer-history";

type Totals = {
  imports_count: number;
  exports_count: number;
  committed_records: number;
  last_transfer_at: string | null;
};
type ImportError = { row: number; column: string; message: string };

const exportSets = [
  {
    value: "order_register",
    name: "Order register",
    note: "Orders in the selected period",
  },
  { value: "customers", name: "Customers", note: "Current customer registry" },
  {
    value: "finance_statement",
    name: "Operational statement",
    note: "Finance lines for the selected period",
  },
];
const tabs = ["Import & export", "Transfer history", "Templates"] as const;
type Tab = (typeof tabs)[number];

export function DataScreen({ period, actions }: ScreenProps) {
  const [tab, setTab] = useState<Tab>("Import & export");
  const [historyCursors, setHistoryCursors] = useState<string[]>([""]);
  const historyCursor = historyCursors.at(-1) || "";
  const state = useApi<
    [Row[], Page<Row>, { total_count: number }, Page<Row>, Totals]
  >([
    "/admin/data/templates",
    `/admin/data/transfers?limit=20&cursor=${encodeURIComponent(historyCursor)}`,
    `/admin/order-register/summary?${query(period)}`,
    "/admin/customers?limit=1",
    "/admin/data/summary",
  ]);
  if (!state.data)
    return <LoadState error={state.error} retry={actions.refresh} />;
  const [templates, transfers, orders, customers, totals] = state.data;
  const history = (
    <TransferHistory
      {...{ transfers, actions, historyCursors, setHistoryCursors }}
    />
  );

  return (
    <div className="orders">
      <KpiRow
        items={[
          {
            label: "Import jobs",
            value: number(totals.imports_count),
            note: "Uploaded to the server",
          },
          {
            label: "Records imported",
            value: number(totals.committed_records),
            note: "From validated imports only",
          },
          {
            label: "Exports",
            value: number(totals.exports_count),
            note: "CSV snapshots generated",
          },
          {
            label: "Last transfer",
            value: totals.last_transfer_at
              ? dateTime(totals.last_transfer_at)
              : "—",
            note: totals.last_transfer_at
              ? "Most recent job"
              : "No transfers yet",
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
            <ImportCard templates={templates} actions={actions} />
            <ExportCard
              period={period}
              actions={actions}
              counts={{
                order_register: orders.total_count,
                customers: customers.total_count,
              }}
            />
          </div>
          {history}
        </>
      )}
      {tab === "Transfer history" && history}
      {tab === "Templates" && (
        <DashCard
          title="Import templates"
          sub="Columns each dataset accepts. Download a template, fill it in, then import it."
        >
          <div className="orders-table-wrap">
            <table className="dash-table">
              <thead>
                <tr>
                  <th>Dataset</th>
                  <th>Required columns</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {templates.map((r) => (
                  <tr key={String(r.dataset)}>
                    <td>
                      <strong>{label(r.dataset)}</strong>
                    </td>
                    <td className="drivers-hint">
                      {Array.isArray(r.required_fields)
                        ? r.required_fields.join(", ")
                        : "—"}
                    </td>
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
        </DashCard>
      )}
    </div>
  );
}

/** Upload → validate → confirm. Nothing is written to live records until the last step. */
function ImportCard({
  templates,
  actions,
}: {
  templates: Row[];
  actions: ScreenProps["actions"];
}) {
  const [dataset, setDataset] = useState(
    String(templates[0]?.dataset ?? "customers"),
  );
  const [file, setFile] = useState<File | null>(null);
  const [job, setJob] = useState<Row | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const template = templates.find((r) => r.dataset === dataset);
  const step = !job
    ? 1
    : job.status === "VALIDATED"
      ? 3
      : job.status === "COMPLETED"
        ? 4
        : 2;
  const errors =
    job && Array.isArray(job.errors) ? (job.errors as ImportError[]) : [];

  const choose = (next: File | undefined) => {
    setError("");
    setJob(null);
    if (
      next &&
      (!next.name.toLowerCase().endsWith(".csv") ||
        next.size > 20 * 1024 * 1024)
    ) {
      setFile(null);
      setError(
        "Choose a UTF-8 CSV file up to 20 MB. Excel files aren't supported.",
      );
      return;
    }
    setFile(next ?? null);
  };

  const next = async () => {
    setError("");
    setBusy(true);
    try {
      if (!job) {
        if (!file) return;
        const form = new FormData();
        form.set("file", file);
        form.set("dataset", dataset);
        setJob(
          await api<Row>("/admin/data/imports", { method: "POST", body: form }),
        );
        actions.notify("File uploaded. Validate it next.");
      } else if (job.status === "UPLOADED" || job.status === "NEEDS_REVIEW") {
        const validated = await post<Row>(
          `/admin/data/imports/${job.id}/validate`,
          {
            version: job.version,
          },
        );
        setJob(validated);
        actions.notify(
          validated.status === "VALIDATED"
            ? "Validation passed. Confirm to import."
            : "Validation found errors. Fix the CSV and choose it again.",
        );
      } else if (job.status === "VALIDATED") {
        const committed = await post<Row>(
          `/admin/data/imports/${job.id}/commit`,
          {
            version: job.version,
            reason: "Confirmed validated import from CMS",
          },
          true,
        );
        setJob(committed);
        actions.notify(`${number(committed.committed_rows)} records imported.`);
      } else {
        setFile(null);
        setJob(null);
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
      <label className="data-field">
        <span>Dataset</span>
        <select
          disabled={busy || job != null}
          value={dataset}
          onChange={(e) => {
            setDataset(e.target.value);
            setJob(null);
            setFile(null);
            setError("");
          }}
        >
          {templates.map((r) => (
            <option key={String(r.dataset)} value={String(r.dataset)}>
              {label(r.dataset)}
            </option>
          ))}
        </select>
      </label>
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
        <strong>{file?.name ?? "Drop a CSV here"}</strong>
        <small>
          {file
            ? `${(file.size / 1024).toFixed(1)} KB${job ? ` · ${label(job.status)}` : ""}`
            : "or choose a file"}
        </small>
        {!job && (
          <label className="dash-button data-browse">
            Choose CSV
            <input
              type="file"
              accept=".csv,text/csv"
              disabled={busy}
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
          {number(job.valid_rows)} valid · {number(job.invalid_rows)} invalid ·{" "}
          {number(job.committed_rows)} imported
        </p>
      )}
      {errors.length > 0 && (
        <table className="dash-table">
          <thead>
            <tr>
              <th>Row</th>
              <th>Column</th>
              <th>Problem</th>
            </tr>
          </thead>
          <tbody>
            {errors.slice(0, 10).map((r, i) => (
              <tr key={`${r.row}-${r.column}-${i}`}>
                <td className="orders-num">{r.row}</td>
                <td>{r.column}</td>
                <td>{r.message}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {error && (
        <p className="order-error" role="alert">
          {error}
        </p>
      )}
      {file && (
        <button
          type="button"
          className="button primary"
          disabled={busy}
          onClick={next}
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
        . Driver imports create invitations, not approved drivers.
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
  counts: Record<string, number>;
}) {
  const [set, setSet] = useState(exportSets[0].value);
  const [busy, setBusy] = useState(false);
  const chosen = exportSets.find((e) => e.value === set) ?? exportSets[0];
  const count = counts[set];

  return (
    <DashCard title="Export data" sub="A CSV generated from live records.">
      <div
        className="data-export-options"
        role="radiogroup"
        aria-label="Dataset"
      >
        {exportSets.map((e) => (
          <button
            key={e.value}
            type="button"
            role="radio"
            aria-checked={set === e.value}
            className={"pricing-vehicle" + (set === e.value ? " active" : "")}
            onClick={() => setSet(e.value)}
          >
            <strong>{e.name}</strong>
            <small>{e.note}</small>
          </button>
        ))}
      </div>
      <p className="big-figure">
        {count == null ? "Selected period" : number(count)}
        <small>
          {count == null ? "" : "records · "}
          {chosen.note.toLowerCase()}
        </small>
      </p>
      <button
        type="button"
        className="button primary live-refresh"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          await attempt(actions, async () => {
            const n = await exportData(set, period);
            actions.notify(`${number(n)} records exported.`);
            actions.refresh();
          });
          setBusy(false);
        }}
      >
        <Download size={14} aria-hidden="true" />{" "}
        {busy ? "Generating…" : "Generate CSV"}
      </button>
    </DashCard>
  );
}
