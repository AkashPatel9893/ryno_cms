"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  RefreshCw,
  RotateCw,
  ShieldCheck,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { dateTime, label, vehicleName } from "@/lib/cms/client";

export type LookupProblem = {
  code: string;
  message: string;
  date?: string | null;
};

export type DigiLockerEvidence = {
  session_id: string;
  provider_request_id: string | null;
  status: string;
  aadhaar_last4: string | null;
  name: string | null;
  birth_year: number | null;
  gender: string | null;
  decision_reason: string | null;
  consent_at: string;
  completed_at: string | null;
  photo_url: string | null;
  photo_url_expires_at: string | null;
};

export type DlBadge = {
  vehicle_class: string;
  issue_date?: string | null;
};

export type KycLookupEvidence = {
  lookup_id: string;
  kind: "RC" | "DL" | string;
  provider: string;
  provider_request_id: string | null;
  outcome: string | null;
  decision: "OK" | "MANUAL_REVIEW" | "REFUSED" | string | null;
  problems: LookupProblem[];
  identifier_masked: string;
  holder_name: string | null;
  summary: Record<string, unknown> | null;
  consent_at: string;
  created_at: string;
};

export type LightboxImage = {
  label: string;
  url: string;
  expiresAt?: string | null;
};

/** Only web links (or proxied signed file paths) open in a browser; storage-internal schemes do not. */
export function browserUrl(url: string | null | undefined): string | null {
  return url && /^(?:https?:\/\/|\/api\/v1\/files\/)/i.test(url) ? url : null;
}

/** Plain words for the per-document reason codes; other codes are spelled out as they are. */
const REASON_WORDS: Record<string, string> = {
  DRIVER_DOC_MISSING: "not uploaded",
  DRIVER_DOC_NOT_VERIFIED: "not verified yet",
  DRIVER_DOC_EXPIRED: "expired",
  VEHICLE_DOC_MISSING: "not uploaded",
  VEHICLE_DOC_NOT_VERIFIED: "not verified yet",
  VEHICLE_DOC_EXPIRED: "expired",
};

/** "DRIVER_DOC_MISSING:DRIVING_LICENCE" → "Driving Licence: not uploaded". */
export function formatReason(reason: string): string {
  const parts = reason.split(":");
  const code = parts[0] ?? reason;
  const subject = parts.slice(1).join(":");
  const text = REASON_WORDS[code] ?? label(code).toLowerCase();
  if (!subject) return text.charAt(0).toUpperCase() + text.slice(1);
  return `${label(subject)}: ${text}`;
}

/** Parses YYYY-MM-DD in IST so dates never shift backward in negative UTC offsets. */
export function formatIstDate(isoDate: string | null | undefined): string {
  if (!isoDate) return "—";
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(isoDate)
    ? new Date(`${isoDate}T00:00:00+05:30`)
    : new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
}

function decisionTone(value: string | null | undefined): string {
  if (!value) return "";
  const upper = value.toUpperCase();
  if (["OK", "VERIFIED", "VALID", "APPROVED", "ACTIVE"].includes(upper)) {
    return "good";
  }
  if (["MANUAL_REVIEW", "PENDING", "PROCESSING"].includes(upper)) {
    return "wait";
  }
  if (
    [
      "REFUSED",
      "FAILED",
      "REJECTED",
      "EXPIRED",
      "MISMATCH",
      "INVALID_INPUT",
      "DOCUMENT_NOT_FOUND",
    ].includes(upper)
  ) {
    return "bad";
  }
  return "";
}

/**
 * Live countdown for short-lived signed document/photo URLs.
 * Updates every 15s and signals when links have expired.
 */
export function useSignedUrlCountdown(expiresAt: string | null | undefined): {
  text: string | null;
  expired: boolean;
} {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!expiresAt) return;
    const id = setInterval(() => setNowMs(Date.now()), 15_000);
    return () => clearInterval(id);
  }, [expiresAt]);

  if (!expiresAt) return { text: null, expired: false };
  const targetMs = Date.parse(expiresAt);
  if (Number.isNaN(targetMs)) return { text: null, expired: false };
  const diffSec = Math.floor((targetMs - nowMs) / 1000);
  if (diffSec <= 0) {
    return { text: "Signed links expired", expired: true };
  }
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    const remMins = mins % 60;
    return {
      text: `Signed links expire in ${hrs}h ${remMins}m`,
      expired: false,
    };
  }
  if (mins >= 1) {
    return { text: `Signed links expire in ${mins}m`, expired: false };
  }
  return { text: `Signed links expire in ${secs}s`, expired: false };
}

export function SignedUrlExpiryBar({
  expiresAt,
  onRefresh,
  compact = false,
}: {
  expiresAt: string | null | undefined;
  onRefresh?: () => void;
  compact?: boolean;
}) {
  const { text, expired } = useSignedUrlCountdown(expiresAt);
  if (!text && !onRefresh) return null;
  return (
    <div
      className={`flex flex-wrap items-center gap-2 ${
        compact ? "text-[11px]" : "text-xs"
      }`}
    >
      {text && (
        <span
          className={
            expired
              ? "font-semibold text-red-600 dark:text-red-400"
              : "text-[var(--muted)]"
          }
        >
          {text}
        </span>
      )}
      {onRefresh && (
        <button
          type="button"
          className="dash-button inline-flex items-center gap-1.5 !py-1 !text-xs"
          onClick={onRefresh}
        >
          <RefreshCw size={12} aria-hidden="true" /> Refresh signed links
        </button>
      )}
    </div>
  );
}

/** Pill badge indicating how a document was verified (DigiLocker, Easebuzz/Provider, or Manual Admin). */
export function VerificationSourceBadge({
  source,
}: {
  source: string | null | undefined;
}) {
  if (!source) return null;
  const upper = source.toUpperCase();
  const [text, tone] =
    upper === "DIGILOCKER"
      ? ["DigiLocker", "live"]
      : upper === "PROVIDER"
        ? ["Easebuzz / Provider", "live"]
        : upper === "MANUAL_ADMIN"
          ? ["Manual admin", ""]
          : [label(source), ""];
  return (
    <span className={"order-pill " + tone} title={`Source: ${source}`}>
      {text}
    </span>
  );
}

/** Full-screen zoomable, rotatable lightbox for reviewing document and KYC images in-app. */
export function ImageLightbox({
  images,
  initialIndex = 0,
  onClose,
  onRefresh,
}: {
  images: LightboxImage[];
  initialIndex?: number;
  onClose: () => void;
  onRefresh?: () => void;
}) {
  const [index, setIndex] = useState(
    Math.min(Math.max(0, initialIndex), Math.max(0, images.length - 1)),
  );
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);

  const current = images[index];
  const { text: expiryText, expired } = useSignedUrlCountdown(
    current?.expiresAt,
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "+" || e.key === "=") {
        setZoom((z) => Math.min(4, Number((z + 0.25).toFixed(2))));
      } else if (e.key === "-") {
        setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))));
      } else if (e.key === "r" || e.key === "R") {
        setRotation((r) => (r + 90) % 360);
      } else if (e.key === "ArrowRight" && images.length > 1) {
        setIndex((i) => (i + 1) % images.length);
        setZoom(1);
        setRotation(0);
      } else if (e.key === "ArrowLeft" && images.length > 1) {
        setIndex((i) => (i - 1 + images.length) % images.length);
        setZoom(1);
        setRotation(0);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [images.length, onClose]);

  if (!current) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-black/85 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={`Image viewer: ${current.label}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 rounded-xl border border-white/15 bg-zinc-950/90 px-4 py-2.5 text-white">
        <div className="flex flex-wrap items-center gap-2">
          <strong className="text-sm font-semibold">{current.label}</strong>
          {images.length > 1 && (
            <div className="flex items-center gap-1">
              {images.map((img, i) => (
                <button
                  key={`${img.label}-${i}`}
                  type="button"
                  onClick={() => {
                    setIndex(i);
                    setZoom(1);
                    setRotation(0);
                  }}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                    i === index
                      ? "bg-white text-zinc-950"
                      : "bg-white/10 text-white/80 hover:bg-white/20"
                  }`}
                >
                  {img.label}
                </button>
              ))}
            </div>
          )}
          {expiryText && (
            <span
              className={`text-xs ${expired ? "font-semibold text-red-400" : "text-zinc-400"}`}
            >
              · {expiryText}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2.5 py-1.5 text-xs hover:bg-white/20"
            onClick={() =>
              setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))
            }
            aria-label="Zoom out"
            title="Zoom out (-)"
          >
            <ZoomOut size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="rounded-md bg-white/10 px-2 py-1.5 font-mono text-xs hover:bg-white/20"
            onClick={() => {
              setZoom(1);
              setRotation(0);
            }}
            title="Reset zoom and rotation"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2.5 py-1.5 text-xs hover:bg-white/20"
            onClick={() =>
              setZoom((z) => Math.min(4, Number((z + 0.25).toFixed(2))))
            }
            aria-label="Zoom in"
            title="Zoom in (+)"
          >
            <ZoomIn size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2.5 py-1.5 text-xs hover:bg-white/20"
            onClick={() => setRotation((r) => (r + 90) % 360)}
            aria-label="Rotate 90 degrees"
            title="Rotate 90° (R)"
          >
            <RotateCw size={14} aria-hidden="true" /> 90°
          </button>
          {onRefresh && (
            <button
              type="button"
              className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2.5 py-1.5 text-xs hover:bg-white/20"
              onClick={onRefresh}
              title="Refresh signed links"
            >
              <RefreshCw size={13} aria-hidden="true" /> Refresh
            </button>
          )}
          <a
            href={current.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2.5 py-1.5 text-xs text-white no-underline hover:bg-white/20"
          >
            <ExternalLink size={13} aria-hidden="true" /> New tab
          </a>
          <a
            href={current.url}
            download
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2.5 py-1.5 text-xs text-white no-underline hover:bg-white/20"
          >
            <Download size={13} aria-hidden="true" /> Download
          </a>
          <button
            type="button"
            className="inline-flex items-center justify-center rounded-md bg-white/15 p-1.5 text-white hover:bg-white/25"
            onClick={onClose}
            aria-label="Close image viewer"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div
        className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-6"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URLs */}
        <img
          src={current.url}
          alt={current.label}
          className="max-h-[78vh] max-w-[90vw] rounded-lg object-contain shadow-2xl transition-transform duration-150"
          style={{
            transform: `scale(${zoom}) rotate(${rotation}deg)`,
          }}
        />
      </div>
    </div>
  );
}

function ProblemPills({ problems }: { problems: LookupProblem[] }) {
  if (!problems.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {problems.map((p, idx) => (
        <span
          key={`${p.code}-${idx}`}
          className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-xs text-amber-800 dark:text-amber-200"
          title={p.code}
        >
          <AlertTriangle size={12} aria-hidden="true" className="shrink-0" />
          <strong className="font-semibold">{label(p.code)}</strong>
          {p.message && p.message.toLowerCase() !== label(p.code).toLowerCase()
            ? ` · ${p.message}`
            : ""}
          {p.date ? ` (${formatIstDate(p.date)})` : ""}
        </span>
      ))}
    </div>
  );
}

function EvidenceField({
  labelText,
  value,
  highlight = false,
}: {
  labelText: string;
  value: string | number | boolean | null | undefined;
  highlight?: boolean;
}) {
  if (value === undefined || value === null || value === "") return null;
  const formatted =
    typeof value === "boolean" ? (value ? "Yes" : "No") : String(value);
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-[var(--muted)]">
        {labelText}
      </dt>
      <dd
        className={`mt-0.5 text-xs break-words ${
          highlight
            ? "font-semibold text-amber-700 dark:text-amber-300"
            : "font-medium text-[var(--ink)]"
        }`}
      >
        {formatted}
      </dd>
    </div>
  );
}

/** Rich PR #31 DigiLocker Aadhaar evidence panel, including Aadhaar photo & side-by-side selfie check. */
export function DigiLockerEvidenceCard({
  evidence,
  driverName,
  selfieUrl,
  selfieExpiresAt,
  onOpenLightbox,
  onRefresh,
}: {
  evidence: DigiLockerEvidence;
  driverName?: string;
  selfieUrl?: string | null;
  selfieExpiresAt?: string | null;
  onOpenLightbox: (images: LightboxImage[], initialIndex?: number) => void;
  onRefresh?: () => void;
}) {
  const aadhaarPhoto = browserUrl(evidence.photo_url);
  const selfiePhoto = browserUrl(selfieUrl);

  const comparisonImages: LightboxImage[] = [
    ...(aadhaarPhoto
      ? [
          {
            label: "DigiLocker Aadhaar photo",
            url: aadhaarPhoto,
            expiresAt: evidence.photo_url_expires_at,
          },
        ]
      : []),
    ...(selfiePhoto
      ? [
          {
            label: "Driver selfie",
            url: selfiePhoto,
            expiresAt: selfieExpiresAt,
          },
        ]
      : []),
  ];

  return (
    <div className="mt-2 rounded-xl border border-[var(--line)] bg-[var(--surface-subtle)] p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <ShieldCheck
            size={16}
            aria-hidden="true"
            className="text-[var(--accent-text)]"
          />
          <strong className="text-sm font-semibold">
            DigiLocker Aadhaar Evidence
          </strong>
          <span className={"order-pill " + decisionTone(evidence.status)}>
            {label(evidence.status)}
          </span>
          {evidence.aadhaar_last4 && (
            <span className="font-mono text-xs text-[var(--muted)]">
              •••• {evidence.aadhaar_last4}
            </span>
          )}
        </div>
        <SignedUrlExpiryBar
          expiresAt={evidence.photo_url_expires_at}
          onRefresh={onRefresh}
          compact
        />
      </div>

      {evidence.decision_reason && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-900 dark:text-amber-200"
        >
          <AlertTriangle
            size={15}
            aria-hidden="true"
            className="mt-0.5 shrink-0"
          />
          <div>
            <strong className="font-semibold">
              Review trigger: {label(evidence.decision_reason)}
            </strong>{" "}
            <code className="text-[11px] opacity-80">
              ({evidence.decision_reason})
            </code>
            {driverName && evidence.name && (
              <p className="mt-0.5">
                Profile name: <strong>{driverName}</strong> vs Aadhaar name:{" "}
                <strong>{evidence.name}</strong>
              </p>
            )}
          </div>
        </div>
      )}

      <div className="mt-3 grid gap-4 md:grid-cols-[1fr_auto]">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-3">
          <EvidenceField
            labelText="Name on Aadhaar"
            value={evidence.name}
            highlight={evidence.decision_reason === "NAME_MISMATCH"}
          />
          <EvidenceField
            labelText="Birth year"
            value={evidence.birth_year}
            highlight={
              evidence.decision_reason === "BIRTH_YEAR_MISMATCH" ||
              evidence.decision_reason === "BIRTH_YEAR_UNAVAILABLE"
            }
          />
          <EvidenceField labelText="Gender" value={evidence.gender} />
          <EvidenceField
            labelText="Aadhaar last 4"
            value={
              evidence.aadhaar_last4 ? `•••• ${evidence.aadhaar_last4}` : null
            }
          />
          <EvidenceField
            labelText="Consent recorded"
            value={dateTime(evidence.consent_at)}
          />
          <EvidenceField
            labelText="Completed"
            value={
              evidence.completed_at ? dateTime(evidence.completed_at) : "—"
            }
          />
          <EvidenceField
            labelText="Provider ref"
            value={evidence.provider_request_id}
          />
        </dl>

        {comparisonImages.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] font-medium uppercase tracking-wide text-[var(--muted)]">
              {aadhaarPhoto && selfiePhoto
                ? "Face comparison (Aadhaar vs Selfie)"
                : "DigiLocker Aadhaar photo"}
            </span>
            <div className="flex flex-wrap items-start gap-3">
              {comparisonImages.map((img, idx) => (
                <button
                  key={img.label}
                  type="button"
                  onClick={() => onOpenLightbox(comparisonImages, idx)}
                  className="group flex flex-col items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] p-1.5 text-left transition hover:border-[var(--accent-text)]"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URLs */}
                  <img
                    src={img.url}
                    alt={img.label}
                    className="h-24 w-24 rounded-md object-cover"
                  />
                  <span className="text-[11px] font-medium text-[var(--muted)] group-hover:text-[var(--ink)]">
                    {img.label === "DigiLocker Aadhaar photo"
                      ? "Aadhaar photo"
                      : "Uploaded selfie"}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function asStr(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}
function asNum(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}
function asBool(v: unknown): boolean | null {
  return typeof v === "boolean" ? v : null;
}

/** Rich PR #31 Easebuzz DL Lookup or RC Lookup evidence card. */
export function KycLookupEvidenceCard({
  evidence,
  driverName,
}: {
  evidence: KycLookupEvidence;
  driverName?: string;
}) {
  const isRc = evidence.kind.toUpperCase() === "RC";
  const summary = evidence.summary ?? {};

  const badges: DlBadge[] = Array.isArray(summary.badges)
    ? (summary.badges as DlBadge[]).filter(
        (b) => b && typeof b.vehicle_class === "string",
      )
    : [];

  const rcBlacklisted = asBool(summary.blacklisted) === true;
  const rcNonUse = asStr(summary.non_use_status);
  const rcFuel = asStr(summary.fuel_type);
  const rcFuelRaw = asStr(summary.vehicle_type_raw);
  const rcIsCommercial = asBool(summary.is_commercial);
  const rcIsGoods = asBool(summary.is_goods_vehicle);

  const hasNameProblem = evidence.problems.some((p) =>
    p.code.includes("NAME_MISMATCH"),
  );
  const hasFuelProblem = evidence.problems.some((p) => p.code.includes("FUEL"));

  return (
    <div className="mt-2 rounded-xl border border-[var(--line)] bg-[var(--surface-subtle)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {evidence.decision === "OK" ? (
            <CheckCircle2
              size={16}
              aria-hidden="true"
              className="text-emerald-600 dark:text-emerald-400"
            />
          ) : (
            <ShieldCheck
              size={16}
              aria-hidden="true"
              className="text-[var(--accent-text)]"
            />
          )}
          <strong className="text-sm font-semibold">
            {isRc
              ? "Easebuzz RC Lookup Evidence"
              : "Easebuzz Driving Licence Lookup Evidence"}
          </strong>
          {evidence.decision && (
            <span className={"order-pill " + decisionTone(evidence.decision)}>
              Decision: {label(evidence.decision)}
            </span>
          )}
          {evidence.outcome && (
            <span className={"order-pill " + decisionTone(evidence.outcome)}>
              {label(evidence.outcome)}
            </span>
          )}
          <span className="font-mono text-xs text-[var(--muted)]">
            {evidence.identifier_masked}
          </span>
        </div>
        <span className="text-[11px] text-[var(--muted)]">
          {label(evidence.provider)}
          {evidence.provider_request_id
            ? ` · Ref ${evidence.provider_request_id}`
            : ""}{" "}
          · Checked {dateTime(evidence.created_at)}
        </span>
      </div>

      {evidence.problems.length > 0 && (
        <div className="mt-3">
          <ProblemPills problems={evidence.problems} />
        </div>
      )}

      {isRc && (rcBlacklisted || rcNonUse) && (
        <div
          role="alert"
          className="mt-3 flex flex-wrap gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-800 dark:text-red-200"
        >
          {rcBlacklisted && (
            <span>
              <strong>RC Blacklisted</strong>
              {asNum(summary.blacklist_count)
                ? ` (${asNum(summary.blacklist_count)} entries)`
                : ""}
            </span>
          )}
          {rcNonUse && (
            <span>
              <strong>Non-use status:</strong> {rcNonUse}
              {asStr(summary.non_use_valid_from) ||
              asStr(summary.non_use_valid_till)
                ? ` (${formatIstDate(asStr(summary.non_use_valid_from))} – ${formatIstDate(asStr(summary.non_use_valid_till))})`
                : ""}
            </span>
          )}
        </div>
      )}

      {!isRc ? (
        <div className="mt-3 space-y-3">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-4">
            <EvidenceField
              labelText="Licence holder"
              value={evidence.holder_name}
              highlight={hasNameProblem}
            />
            {hasNameProblem && driverName && (
              <EvidenceField
                labelText="Driver profile name"
                value={driverName}
              />
            )}
            <EvidenceField
              labelText="Licence status"
              value={asStr(summary.license_status)}
            />
            <EvidenceField
              labelText="Date of issue"
              value={
                asStr(summary.date_of_issue)
                  ? formatIstDate(asStr(summary.date_of_issue))
                  : null
              }
            />
            <EvidenceField
              labelText="Transport validity"
              value={
                asStr(summary.transport_validity_from) ||
                asStr(summary.transport_validity_to)
                  ? `${formatIstDate(asStr(summary.transport_validity_from))} → ${formatIstDate(asStr(summary.transport_validity_to))}`
                  : null
              }
            />
            <EvidenceField
              labelText="Non-transport validity"
              value={
                asStr(summary.non_transport_validity_from) ||
                asStr(summary.non_transport_validity_to)
                  ? `${formatIstDate(asStr(summary.non_transport_validity_from))} → ${formatIstDate(asStr(summary.non_transport_validity_to))}`
                  : null
              }
            />
            <EvidenceField
              labelText="Hazardous valid till"
              value={
                asStr(summary.hazardous_valid_till)
                  ? formatIstDate(asStr(summary.hazardous_valid_till))
                  : null
              }
            />
            <EvidenceField
              labelText="Hill valid till"
              value={
                asStr(summary.hill_valid_till)
                  ? formatIstDate(asStr(summary.hill_valid_till))
                  : null
              }
            />
            <EvidenceField
              labelText="Consent recorded"
              value={dateTime(evidence.consent_at)}
            />
            <EvidenceField
              labelText="Failure reason"
              value={asStr(summary.failure_reason)}
              highlight
            />
          </dl>
          {badges.length > 0 && (
            <div>
              <span className="text-[11px] font-medium uppercase tracking-wide text-[var(--muted)]">
                Vehicle classes on licence
              </span>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {badges.map((b, i) => (
                  <span key={`${b.vehicle_class}-${i}`} className="order-pill">
                    {b.vehicle_class}
                    {b.issue_date ? ` (${formatIstDate(b.issue_date)})` : ""}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="mt-3 space-y-3">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-4">
            <EvidenceField
              labelText="RC owner name"
              value={evidence.holder_name}
              highlight={hasNameProblem}
            />
            {hasNameProblem && driverName && (
              <EvidenceField
                labelText="Driver profile name"
                value={driverName}
              />
            )}
            <EvidenceField
              labelText="RC status"
              value={asStr(summary.rc_status)}
            />
            <EvidenceField
              labelText="RC expiry"
              value={
                asStr(summary.rc_expiry_date)
                  ? formatIstDate(asStr(summary.rc_expiry_date))
                  : null
              }
            />
            <EvidenceField
              labelText="RTO / Authority"
              value={
                [asStr(summary.rto_code), asStr(summary.registration_authority)]
                  .filter(Boolean)
                  .join(" · ") || null
              }
            />
            <EvidenceField
              labelText="Make & Model"
              value={
                vehicleName(asStr(summary.make), asStr(summary.model)) || null
              }
            />
            <EvidenceField
              labelText="Fuel type"
              value={
                rcFuel
                  ? label(rcFuel)
                  : rcFuelRaw
                    ? `Unknown (raw: ${rcFuelRaw})`
                    : "Unknown"
              }
              highlight={hasFuelProblem || !rcFuel}
            />
            <EvidenceField
              labelText="Emission norms"
              value={asStr(summary.emission_norms)}
            />
            <EvidenceField
              labelText="Class / Category"
              value={
                [asStr(summary.vehicle_class), asStr(summary.vehicle_category)]
                  .filter(Boolean)
                  .join(" · ") || null
              }
            />
            <EvidenceField
              labelText="Commercial"
              value={rcIsCommercial}
              highlight={rcIsCommercial === false}
            />
            <EvidenceField labelText="Goods vehicle" value={rcIsGoods} />
            <EvidenceField
              labelText="Reg. date / Mfg"
              value={
                [
                  asStr(summary.registration_date)
                    ? formatIstDate(asStr(summary.registration_date))
                    : null,
                  asStr(summary.manufacturing_month) ??
                    (asNum(summary.manufacture_year)
                      ? String(asNum(summary.manufacture_year))
                      : null),
                ]
                  .filter(Boolean)
                  .join(" · ") || null
              }
            />
            <EvidenceField
              labelText="Insurance"
              value={
                [
                  asStr(summary.insurance_company),
                  asStr(summary.insurance_till)
                    ? `till ${formatIstDate(asStr(summary.insurance_till))}`
                    : null,
                  asStr(summary.insurance_policy_masked),
                ]
                  .filter(Boolean)
                  .join(" · ") || null
              }
            />
            <EvidenceField
              labelText="PUC valid till"
              value={
                [
                  asStr(summary.pucc_till)
                    ? formatIstDate(asStr(summary.pucc_till))
                    : null,
                  asStr(summary.pucc_number_masked),
                ]
                  .filter(Boolean)
                  .join(" · ") || null
              }
            />
            <EvidenceField
              labelText="Permit"
              value={
                [
                  asStr(summary.permit_type),
                  asStr(summary.permit_valid_till)
                    ? `state till ${formatIstDate(asStr(summary.permit_valid_till))}`
                    : null,
                  asStr(summary.national_permit_valid_till)
                    ? `national till ${formatIstDate(asStr(summary.national_permit_valid_till))}`
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ") || null
              }
            />
            <EvidenceField
              labelText="Tax upto"
              value={asStr(summary.tax_upto)}
            />
            <EvidenceField
              labelText="Financed / Owners"
              value={
                asBool(summary.financed) !== null ||
                asNum(summary.owner_count) !== null
                  ? [
                      asBool(summary.financed) ? "Financed" : "Not financed",
                      asNum(summary.owner_count) != null
                        ? `Owner #${asNum(summary.owner_count)}`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")
                  : null
              }
            />
            <EvidenceField
              labelText="Consent recorded"
              value={dateTime(evidence.consent_at)}
            />
          </dl>
        </div>
      )}
    </div>
  );
}

/** Compact Easebuzz KYC summary for DriverSidePanel document items. */
export function CompactKycEvidence({
  verificationSource,
  rejectionReason,
  digilocker,
  dlLookup,
  rcLookup,
  selfieUrl,
  selfieExpiresAt,
  onOpenLightbox,
}: {
  verificationSource?: string | null;
  rejectionReason?: string | null;
  digilocker?: DigiLockerEvidence | null;
  dlLookup?: KycLookupEvidence | null;
  rcLookup?: KycLookupEvidence | null;
  selfieUrl?: string | null;
  selfieExpiresAt?: string | null;
  onOpenLightbox: (images: LightboxImage[], initialIndex?: number) => void;
}) {
  const lookup = dlLookup ?? rcLookup;
  if (!verificationSource && !rejectionReason && !digilocker && !lookup) {
    return null;
  }

  const aadhaarPhoto = browserUrl(digilocker?.photo_url);
  const selfiePhoto = browserUrl(selfieUrl);

  const openPhotoComparison = (initialIndex = 0) => {
    const imgs: LightboxImage[] = [];
    if (aadhaarPhoto) {
      imgs.push({
        label: "DigiLocker Aadhaar photo",
        url: aadhaarPhoto,
        expiresAt: digilocker?.photo_url_expires_at,
      });
    }
    if (selfiePhoto) {
      imgs.push({
        label: "Driver selfie",
        url: selfiePhoto,
        expiresAt: selfieExpiresAt,
      });
    }
    if (imgs.length) onOpenLightbox(imgs, initialIndex);
  };

  return (
    <div className="mt-1.5 flex flex-col gap-1.5 text-xs">
      <div className="flex flex-wrap items-center gap-1.5">
        <VerificationSourceBadge source={verificationSource} />
        {digilocker && (
          <span className={"order-pill " + decisionTone(digilocker.status)}>
            DigiLocker: {label(digilocker.status)}
          </span>
        )}
        {lookup?.decision && (
          <span className={"order-pill " + decisionTone(lookup.decision)}>
            {lookup.kind}: {label(lookup.decision)}
          </span>
        )}
      </div>

      {rejectionReason && (
        <span className="text-[11px] font-medium text-red-600 dark:text-red-400">
          Reason: {label(rejectionReason)}
        </span>
      )}

      {digilocker && (
        <div className="flex items-start gap-2 rounded-lg border border-[var(--line)] bg-[var(--surface-subtle)] p-2">
          {aadhaarPhoto && (
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => openPhotoComparison(0)}
                className="overflow-hidden rounded border border-[var(--line)] hover:border-[var(--accent-text)]"
                title="Open DigiLocker Aadhaar photo"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URLs */}
                <img
                  src={aadhaarPhoto}
                  alt="DigiLocker Aadhaar photo"
                  className="h-11 w-11 object-cover"
                />
              </button>
              {selfiePhoto && (
                <button
                  type="button"
                  onClick={() => openPhotoComparison(1)}
                  className="overflow-hidden rounded border border-[var(--line)] hover:border-[var(--accent-text)]"
                  title="Open driver selfie side-by-side"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URLs */}
                  <img
                    src={selfiePhoto}
                    alt="Driver selfie"
                    className="h-11 w-11 object-cover"
                  />
                </button>
              )}
            </div>
          )}
          <div className="min-w-0 flex-1 space-y-0.5 text-[11px]">
            <div className="font-medium text-[var(--ink)]">
              {[
                digilocker.name,
                digilocker.birth_year ? `b. ${digilocker.birth_year}` : null,
                digilocker.gender,
                digilocker.aadhaar_last4
                  ? `•••• ${digilocker.aadhaar_last4}`
                  : null,
              ]
                .filter(Boolean)
                .join(" · ") || "DigiLocker session"}
            </div>
            {digilocker.decision_reason && (
              <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 font-semibold text-amber-800 dark:text-amber-200">
                <AlertTriangle size={11} aria-hidden="true" />
                {label(digilocker.decision_reason)}
              </span>
            )}
          </div>
        </div>
      )}

      {lookup && (
        <div className="space-y-1 rounded-lg border border-[var(--line)] bg-[var(--surface-subtle)] p-2 text-[11px]">
          <div className="font-medium text-[var(--ink)]">
            {[
              lookup.holder_name,
              lookup.kind === "RC"
                ? [
                    asStr(lookup.summary?.make),
                    asStr(lookup.summary?.model),
                    asStr(lookup.summary?.fuel_type)
                      ? label(asStr(lookup.summary?.fuel_type))
                      : null,
                    asStr(lookup.summary?.rc_status),
                  ]
                    .filter(Boolean)
                    .join(" · ")
                : [
                    asStr(lookup.summary?.license_status),
                    asStr(lookup.summary?.transport_validity_to)
                      ? `transport till ${formatIstDate(asStr(lookup.summary?.transport_validity_to))}`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · "),
            ]
              .filter(Boolean)
              .join(" · ") ||
              `${lookup.kind} lookup (${label(lookup.outcome ?? "checked")})`}
          </div>
          {lookup.problems.length > 0 && (
            <ProblemPills problems={lookup.problems} />
          )}
        </div>
      )}
    </div>
  );
}
