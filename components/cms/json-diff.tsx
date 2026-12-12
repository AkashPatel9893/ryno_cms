"use client";

import { label } from "@/lib/cms/format";

function formatValue(val: unknown): string {
  if (val === undefined) return "—";
  if (val === null) return "null";
  if (typeof val === "string") return val;
  if (typeof val === "number" || typeof val === "boolean") return String(val);
  try {
    return JSON.stringify(val, null, 2);
  } catch {
    return String(val);
  }
}

/**
 * Clean key-by-key diff viewer for backend `before_state` vs `after_state` audit snapshots.
 * Highlights added, removed, and changed keys cleanly in light and dark modes.
 */
export function JsonDiffView({
  before,
  after,
  emptyLabel = "No state snapshot recorded for this action.",
}: {
  before: Record<string, unknown> | null | undefined;
  after: Record<string, unknown> | null | undefined;
  emptyLabel?: string;
}) {
  const b = before ?? {};
  const a = after ?? {};
  const keys = Array.from(
    new Set([...Object.keys(b), ...Object.keys(a)]),
  ).sort();

  if (keys.length === 0) {
    return <p className="muted text-xs">{emptyLabel}</p>;
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-[var(--line)]">
      <table className="w-full border-collapse text-xs">
        <thead>
          <tr className="border-b border-[var(--line)] bg-[var(--surface-subtle)] text-left text-[11px] uppercase tracking-wide text-[var(--muted)]">
            <th className="px-3 py-2 font-semibold">Field</th>
            <th className="px-3 py-2 font-semibold">Before</th>
            <th className="px-3 py-2 font-semibold">After</th>
          </tr>
        </thead>
        <tbody>
          {keys.map((key) => {
            const bStr = formatValue(b[key]);
            const aStr = formatValue(a[key]);
            const changed = bStr !== aStr;
            const added = !(key in b) && key in a;
            const removed = key in b && !(key in a);
            return (
              <tr
                key={key}
                className={`border-b border-[var(--line)] last:border-0 ${
                  changed ? "bg-amber-500/5" : ""
                }`}
              >
                <td className="px-3 py-2 align-top font-medium text-[var(--ink)]">
                  {label(key)}
                  <span className="block text-[10px] font-normal text-[var(--muted)]">
                    {key}
                  </span>
                </td>
                <td
                  className={`px-3 py-2 align-top font-mono text-[11px] whitespace-pre-wrap break-all ${
                    removed || changed
                      ? "text-red-700 dark:text-red-300"
                      : "text-[var(--muted)]"
                  }`}
                >
                  {bStr}
                </td>
                <td
                  className={`px-3 py-2 align-top font-mono text-[11px] whitespace-pre-wrap break-all ${
                    added || changed
                      ? "font-semibold text-emerald-700 dark:text-emerald-300"
                      : "text-[var(--muted)]"
                  }`}
                >
                  {aStr}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
