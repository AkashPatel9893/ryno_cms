"use client";
import type { ReactNode } from "react";

/** A dashboard card: title row (with an optional link or action) over its body. */
export function DashCard({
  title,
  sub,
  action,
  children,
  className = "",
}: {
  title: string;
  sub?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={"dash-card " + className}>
      <div className="dash-card-head">
        <div>
          <h2>{title}</h2>
          {sub && <p>{sub}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export type Kpi = {
  label: string;
  value: string;
  note: string;
};

/** A row of headline numbers. */
export function KpiRow({ items }: { items: Kpi[] }) {
  return (
    <div className="dash-kpis">
      {items.map((item) => (
        <div key={item.label} className="dash-kpi">
          <span className="dash-kpi-label">{item.label}</span>
          <strong>{item.value}</strong>
          <span className="dash-kpi-note">{item.note}</span>
        </div>
      ))}
    </div>
  );
}

/** Vertical bars with the value above each one; the busiest bar is highlighted. */
export function ColumnChart({
  points,
  label = "Bookings per day",
  format = String,
}: {
  points: { label: string; value: number; title: string }[];
  label?: string;
  format?: (value: number) => string;
}) {
  const max = Math.max(1, ...points.map((p) => p.value));
  return (
    <div className="dash-columns" role="img" aria-label={label}>
      {points.map((point) => (
        <div key={point.title} className="dash-column" title={point.title}>
          <span className="dash-column-value">{format(point.value)}</span>
          <span
            className={"dash-column-bar" + (point.value === max ? " peak" : "")}
            style={{ height: `${Math.max(2, (point.value / max) * 100)}%` }}
          />
          <span className="dash-column-label">{point.label}</span>
        </div>
      ))}
    </div>
  );
}

/** Horizontal bars, longest first. */
export function RankBars({
  rows,
}: {
  rows: { label: string; value: number; display?: string }[];
}) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="dash-ranks">
      {rows.map((row) => (
        <div key={row.label} className="dash-rank">
          <span className="dash-rank-label">{row.label}</span>
          <span className="dash-rank-track">
            <span style={{ width: `${(row.value / max) * 100}%` }} />
          </span>
          <span className="dash-rank-value">{row.display ?? row.value}</span>
        </div>
      ))}
    </div>
  );
}
