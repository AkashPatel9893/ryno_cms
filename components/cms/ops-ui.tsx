"use client";
import { useState, type CSSProperties, type ReactNode } from "react";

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

/** A grey placeholder bar shown where text is still loading. */
export function Skeleton({
  width = "60%",
  height = 12,
}: {
  width?: string | number;
  height?: number;
}) {
  return <span className="skel" style={{ width, height }} aria-hidden="true" />;
}

/** A few placeholder lines for a card whose data is still loading. */
export function CardSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="skel-card" role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} width={["92%", "74%", "84%", "62%"][i % 4]} />
      ))}
    </div>
  );
}

export type Kpi = {
  label: string;
  /** null while loading: a placeholder is shown. */
  value: string | null;
  note: string | null;
};

/** A row of headline numbers. */
export function KpiRow({ items }: { items: Kpi[] }) {
  return (
    <div
      className="dash-kpis"
      // One row on wide screens; on mid screens 4 cards go 2 by 2, others up to 3 a row.
      style={
        {
          "--kpis": items.length,
          "--kpis-mid": items.length === 4 ? 2 : Math.min(items.length, 3),
        } as CSSProperties
      }
    >
      {items.map((item) => (
        <div key={item.label} className="dash-kpi">
          <span className="dash-kpi-label">{item.label}</span>
          <strong>{item.value ?? <Skeleton width="45%" height={24} />}</strong>
          <span className="dash-kpi-note">
            {item.note ?? <Skeleton width="70%" height={10} />}
          </span>
        </div>
      ))}
    </div>
  );
}

/** Vertical bars with the value above each one; the busiest bar is highlighted. */
/** A round top for the scale (2, 4… up to 10, then 1, 2 or 5 times a power of ten). */
function niceMax(value: number) {
  // Small counts: an even top, so the middle line is a whole number too.
  if (value <= 10) return Math.max(2, Math.ceil(value / 2) * 2);
  const p = 10 ** Math.floor(Math.log10(value));
  for (const m of [1, 2, 5, 10]) if (value <= m * p) return m * p;
  return 10 * p;
}

/**
 * One bar per point, left to right, with its label (e.g. the day) under it and a scale on the
 * left. The line above names the busiest point, or the bar under the pointer or finger.
 */
export function ColumnChart({
  points,
  label = "Bookings per day",
  format = String,
  axisLabel,
}: {
  points: { label: string; value: number; title: string }[];
  label?: string;
  format?: (value: number) => string;
  /** Said under the bars, e.g. "Each bar is one day · 1 Nov to 28 Nov". */
  axisLabel?: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const top = niceMax(Math.max(0, ...points.map((p) => p.value)));
  const peakValue = Math.max(...points.map((p) => p.value));
  const peak =
    peakValue > 0 ? points.findIndex((p) => p.value === peakValue) : -1;
  const shown = active ?? peak;
  const columns = {
    gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))`,
  };

  return (
    <div className="dash-chart">
      <p className="dash-chart-readout" aria-live="polite">
        {shown >= 0 && points[shown]
          ? `${active == null ? "Busiest: " : ""}${points[shown].title}`
          : ""}
      </p>
      <div className="dash-chart-body">
        <div className="dash-chart-scale" aria-hidden="true">
          <span style={{ bottom: "100%" }}>{format(top)}</span>
          <span style={{ bottom: "50%" }}>{format(top / 2)}</span>
          <span style={{ bottom: "0%" }}>0</span>
        </div>
        <div className="dash-chart-plot">
          <div
            className="dash-columns"
            style={columns}
            role="group"
            aria-label={label}
            onMouseLeave={() => setActive(null)}
          >
            <span className="dash-chart-line" style={{ top: 0 }} />
            <span className="dash-chart-line" style={{ top: "50%" }} />
            {points.map((point, i) => (
              <button
                key={point.title}
                type="button"
                className={"dash-column" + (i === active ? " active" : "")}
                aria-label={point.title}
                onMouseEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
                onClick={() => setActive(i)}
              >
                <span
                  className={
                    "dash-column-bar" +
                    (i === peak ? " peak" : "") +
                    (point.value === 0 ? " zero" : "")
                  }
                  style={{
                    height: `${Math.max(2, (point.value / top) * 100)}%`,
                  }}
                />
              </button>
            ))}
          </div>
          {/* A label under every bar, in its own row so it never changes a bar's width. */}
          <div className="dash-chart-axis" style={columns} aria-hidden="true">
            {points.map((point, i) => (
              <span
                key={point.title}
                className={i === active ? "active" : i % 2 ? "odd" : ""}
              >
                {point.label}
              </span>
            ))}
          </div>
        </div>
      </div>
      {axisLabel && <p className="dash-chart-caption">{axisLabel}</p>}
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
