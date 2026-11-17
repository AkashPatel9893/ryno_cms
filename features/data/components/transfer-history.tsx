"use client";
import { Download } from "lucide-react";
import {
  dateTime,
  download,
  label,
  number,
  type Actions,
  type Page,
  type Row,
} from "@/lib/cms/client";
import { attempt } from "@/components/cms/screen-utils";
import { Pager } from "@/components/cms/ui";
import { DashCard } from "@/components/cms/ops-ui";

const tone: Record<string, string> = {
  READY: "good",
  COMPLETED: "good",
  VALIDATED: "live",
  UPLOADED: "wait",
  NEEDS_REVIEW: "wait",
  FAILED: "bad",
};

/** Every import and export job, newest first, with download and error links. */
export function TransferHistory({
  transfers,
  actions,
  historyCursors,
  setHistoryCursors,
}: {
  transfers: Page<Row>;
  actions: Actions;
  historyCursors: string[];
  setHistoryCursors: (value: string[]) => void;
}) {
  const cursor = historyCursors.at(-1) || "";
  return (
    <DashCard
      title="Transfer history"
      sub="Every import and export job on the server."
    >
      {transfers.items.length === 0 ? (
        <p className="dash-empty orders-empty">
          No transfers yet. Import or export a CSV to create one.
        </p>
      ) : (
        <div className="orders-table-wrap">
          <table className="dash-table">
            <thead>
              <tr>
                <th>File / dataset</th>
                <th>Direction</th>
                <th>Records</th>
                <th>Created</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {transfers.items.map((r) => (
                <tr key={String(r.id)}>
                  <td>
                    <strong>
                      {String(r.original_filename || label(r.dataset))}
                    </strong>
                    <small>{label(r.dataset)}</small>
                  </td>
                  <td>
                    <span
                      className={
                        "order-pill " + (r.direction === "IMPORT" ? "live" : "")
                      }
                    >
                      {label(r.direction)}
                    </span>
                  </td>
                  <td className="orders-num">
                    {r.direction === "IMPORT"
                      ? `${number(r.committed_rows)} of ${number(r.total_rows)}`
                      : number(r.record_count)}
                  </td>
                  <td className="orders-date">{dateTime(r.created_at)}</td>
                  <td>
                    <span
                      className={"order-pill " + (tone[String(r.status)] ?? "")}
                    >
                      {label(r.status)}
                    </span>
                  </td>
                  <td>
                    <div className="drivers-row-actions">
                      {r.direction === "EXPORT" && r.status === "READY" ? (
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
                          <Download size={13} aria-hidden="true" /> Download
                        </button>
                      ) : r.direction === "IMPORT" ? (
                        <>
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
                          {Number(r.error_rows || 0) > 0 && (
                            <button
                              type="button"
                              className="dash-button"
                              onClick={() =>
                                actions.inspect(
                                  "Import errors",
                                  `/admin/data/imports/${r.id}/errors`,
                                )
                              }
                            >
                              {number(r.error_rows)} errors
                            </button>
                          )}
                        </>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager
        count={transfers.total_count}
        cursor={cursor}
        next={transfers.next_cursor}
        onNext={(next) => setHistoryCursors([...historyCursors, next])}
        onPrevious={() => setHistoryCursors(historyCursors.slice(0, -1))}
      />
    </DashCard>
  );
}
