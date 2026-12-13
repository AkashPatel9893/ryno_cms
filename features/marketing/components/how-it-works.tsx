"use client";
import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { api, dateTime, label, useApi, type Actions } from "@/lib/cms/client";
import { LoadState } from "@/components/cms/ui";
import { DashCard } from "@/components/cms/ops-ui";

const DEFAULT_KEY = "how_it_works";
const KEY_PATTERN = /^[a-z][a-z0-9_]{1,63}$/;
const MAX_STEPS = 20;
const MAX_STEP = 500;
const MAX_TITLE = 200;

const COMING_SOON_LANGUAGES = [
  { code: "kn", label: "Kannada (kn)" },
  { code: "ta", label: "Tamil (ta)" },
  { code: "te", label: "Telugu (te)" },
] as const;

const COMING_SOON_LEGAL_DOCS = [
  { key: "terms", label: "Terms of service" },
  { key: "privacy", label: "Privacy policy" },
  { key: "partner_agreement", label: "Partner agreement" },
] as const;

type Block = {
  key: string;
  language: string;
  title: string;
  steps: string[];
  version: number;
  updated_at: string;
  updated_by?: string | null;
};
type Language = { code: string; label: string };

/**
 * Dynamic CMS App Content manager (`GET /admin/content` + `PUT /admin/content/{key}?language=...`).
 * Loads every content block, lets admins switch or create any valid snake_case key, edits `en`/`hi`
 * step blocks live without an app release, and surfaces roadmap badges for planned languages & legal docs.
 */
export function HowItWorks({ actions }: { actions: Actions }) {
  const [selectedKey, setSelectedKey] = useState(DEFAULT_KEY);
  const [customKeys, setCustomKeys] = useState<string[]>([]);
  const [newKeyInput, setNewKeyInput] = useState("");
  const [creatingKey, setCreatingKey] = useState(false);
  const [keyError, setKeyError] = useState("");
  const [language, setLanguage] = useState("en");

  const state = useApi<[Block[], Language[]]>([
    "/admin/content",
    "/config/languages",
  ]);

  const blocks = useMemo(() => state.data?.[0] ?? [], [state.data]);
  const languages = useMemo(() => state.data?.[1] ?? [], [state.data]);

  const allKeys = useMemo(() => {
    const keys = new Set<string>([DEFAULT_KEY]);
    for (const b of blocks) keys.add(b.key);
    for (const k of customKeys) keys.add(k);
    return Array.from(keys).sort((a, b) =>
      a === DEFAULT_KEY ? -1 : b === DEFAULT_KEY ? 1 : a.localeCompare(b),
    );
  }, [blocks, customKeys]);

  if (!state.data)
    return <LoadState error={state.error} retry={actions.refresh} />;

  const blocksForKey = blocks.filter((b) => b.key === selectedKey);
  const block = blocksForKey.find((b) => b.language === language) ?? null;

  const editableLanguages =
    languages.length > 0
      ? languages
      : [
          { code: "en", label: "English" },
          { code: "hi", label: "Hindi" },
        ];

  const handleAddKey = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newKeyInput.trim().toLowerCase();
    if (!KEY_PATTERN.test(cleaned)) {
      setKeyError(
        "Use snake_case: 2–64 chars starting with a letter (a-z, 0-9, _).",
      );
      return;
    }
    setKeyError("");
    if (!allKeys.includes(cleaned)) {
      setCustomKeys((prev) => [...prev, cleaned]);
    }
    setSelectedKey(cleaned);
    setNewKeyInput("");
    setCreatingKey(false);
  };

  return (
    <div className="pricing-body how-it-works">
      <DashCard
        title="App content blocks"
        sub="Edit step-based copy served to the mobile apps via GET /content/{key}. Changes reach the apps without a release."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Content key"
              value={selectedKey}
              onChange={(e) => setSelectedKey(e.target.value)}
            >
              {allKeys.map((k) => {
                const langs = blocks
                  .filter((b) => b.key === k)
                  .map((b) => b.language);
                return (
                  <option key={k} value={k}>
                    {k}
                    {langs.length > 0 ? ` (${langs.join(", ")})` : " (draft)"}
                  </option>
                );
              })}
            </select>
            <select
              aria-label="Language"
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
            >
              {editableLanguages.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label} ({l.code})
                  {blocksForKey.some((b) => b.language === l.code)
                    ? ""
                    : " — no text"}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="dash-button"
              onClick={() => {
                setCreatingKey((v) => !v);
                setKeyError("");
              }}
            >
              <Plus size={13} aria-hidden="true" /> New key
            </button>
          </div>
        }
      >
        {creatingKey && (
          <form
            className="mb-4 flex flex-wrap items-end gap-2 rounded-lg border border-[var(--line)] bg-[var(--surface-subtle)] p-3"
            onSubmit={handleAddKey}
          >
            <label className="min-w-[220px] flex-1">
              <span className="mb-1 block text-xs font-medium">
                New content key (snake_case)
              </span>
              <input
                value={newKeyInput}
                maxLength={64}
                placeholder="e.g. driver_onboarding_tips"
                onChange={(e) => {
                  setNewKeyInput(e.target.value.toLowerCase());
                  setKeyError("");
                }}
              />
            </label>
            <button type="submit" className="button primary">
              Create & edit
            </button>
            <button
              type="button"
              className="dash-button"
              onClick={() => {
                setCreatingKey(false);
                setKeyError("");
              }}
            >
              Cancel
            </button>
            {keyError && (
              <p className="order-error w-full" role="alert">
                {keyError}
              </p>
            )}
          </form>
        )}

        <ContentForm
          key={`${selectedKey}-${language}-${block?.version ?? 0}`}
          contentKey={selectedKey}
          language={language}
          block={block}
          actions={actions}
        />
      </DashCard>

      <div className="stack">
        <DashCard
          title="All content keys"
          sub={`${allKeys.length} ${allKeys.length === 1 ? "key" : "keys"} configured in CMS.`}
        >
          <ul className="space-y-2">
            {allKeys.map((k) => {
              const langs = blocks
                .filter((b) => b.key === k)
                .map((b) => b.language);
              const active = k === selectedKey;
              return (
                <li key={k}>
                  <button
                    type="button"
                    aria-pressed={active}
                    className={
                      "flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-xs transition " +
                      (active
                        ? "border-[var(--accent)] bg-[var(--surface-subtle)] font-semibold"
                        : "border-[var(--line)] hover:bg-[var(--surface-subtle)]")
                    }
                    onClick={() => setSelectedKey(k)}
                  >
                    <span>
                      <code>{k}</code>
                      <span className="ml-2 text-[var(--muted)]">
                        {label(k)}
                      </span>
                    </span>
                    <span className="flex gap-1">
                      {langs.length > 0 ? (
                        langs.map((lg) => (
                          <span key={lg} className="order-pill good">
                            {lg}
                          </span>
                        ))
                      ) : (
                        <span className="order-pill wait">New</span>
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </DashCard>

        <DashCard
          title="Languages & legal docs roadmap"
          sub="Backend currently serves en & hi step blocks only."
        >
          <div className="space-y-3 text-xs">
            <div>
              <div className="mb-1.5 font-semibold text-[var(--ink)]">
                Regional languages
              </div>
              <div className="flex flex-wrap gap-1.5">
                {editableLanguages.map((l) => (
                  <span key={l.code} className="order-pill good">
                    {l.label} ({l.code}) · Live
                  </span>
                ))}
                {COMING_SOON_LANGUAGES.map((l) => (
                  <span key={l.code} className="order-pill wait">
                    {l.label} · Coming soon
                  </span>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-1.5 font-semibold text-[var(--ink)]">
                Legal document bodies
              </div>
              <div className="flex flex-wrap gap-1.5">
                {COMING_SOON_LEGAL_DOCS.map((doc) => (
                  <span key={doc.key} className="order-pill wait">
                    <code>{doc.key}</code> ({doc.label}) · Coming soon
                  </span>
                ))}
              </div>
              <p className="mt-2 text-[var(--muted)]">
                Long-form legal document management (Terms, Privacy Policy,
                Partner Agreement) is planned for a future backend release.
              </p>
            </div>
          </div>
        </DashCard>
      </div>
    </div>
  );
}

function ContentForm({
  contentKey,
  language,
  block,
  actions,
}: {
  contentKey: string;
  language: string;
  block: Block | null;
  actions: Actions;
}) {
  const [title, setTitle] = useState(block?.title ?? "");
  const [steps, setSteps] = useState<string[]>(block?.steps ?? [""]);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const cleanSteps = steps.map((s) => s.trim()).filter(Boolean);
  const changed =
    !block ||
    title.trim() !== block.title ||
    JSON.stringify(cleanSteps) !== JSON.stringify(block.steps);
  const problem = !KEY_PATTERN.test(contentKey)
    ? "Content key must be valid snake_case."
    : !title.trim()
      ? "Enter a title."
      : title.trim().length > MAX_TITLE
        ? `Keep the title to ${MAX_TITLE} characters.`
        : cleanSteps.length === 0
          ? "Add at least one step."
          : cleanSteps.some((s) => s.length > MAX_STEP)
            ? `Keep each step to ${MAX_STEP} characters.`
            : reason.trim().length < 3
              ? "Enter a reason of at least 3 characters."
              : "";

  const setStep = (i: number, value: string) =>
    setSteps(steps.map((s, j) => (j === i ? value : s)));
  const moveStep = (i: number, by: -1 | 1) => {
    const next = [...steps];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    setSteps(next);
  };

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      await api(
        `/admin/content/${encodeURIComponent(contentKey)}?language=${encodeURIComponent(language)}`,
        {
          method: "PUT",
          body: JSON.stringify({
            title: title.trim(),
            steps: cleanSteps,
            reason: reason.trim(),
          }),
        },
      );
      actions.refresh();
      actions.notify(`Content "${contentKey}" (${language}) saved.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="content-form">
      <p className="muted">
        Key: <code>{contentKey}</code> · Language: <code>{language}</code> ·{" "}
        {block
          ? `Version ${block.version} · updated ${dateTime(block.updated_at)}.`
          : language === "en"
            ? "No text yet: the app shows its built-in copy."
            : "No text in this language yet: the app falls back to English."}
      </p>
      <label>
        <span>Title</span>
        <input
          value={title}
          maxLength={MAX_TITLE}
          disabled={busy}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <ol className="content-steps">
        {steps.map((step, i) => (
          <li key={i}>
            <textarea
              className="modal-textarea"
              aria-label={`Step ${i + 1}`}
              value={step}
              rows={2}
              maxLength={MAX_STEP}
              disabled={busy}
              onChange={(e) => setStep(i, e.target.value)}
            />
            <div className="drivers-row-actions">
              <button
                type="button"
                className="dash-button"
                aria-label={`Move step ${i + 1} up`}
                disabled={busy || i === 0}
                onClick={() => moveStep(i, -1)}
              >
                <ArrowUp size={13} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="dash-button"
                aria-label={`Move step ${i + 1} down`}
                disabled={busy || i === steps.length - 1}
                onClick={() => moveStep(i, 1)}
              >
                <ArrowDown size={13} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="dash-button"
                aria-label={`Remove step ${i + 1}`}
                disabled={busy || steps.length === 1}
                onClick={() => setSteps(steps.filter((_, j) => j !== i))}
              >
                <Trash2 size={13} aria-hidden="true" />
              </button>
            </div>
          </li>
        ))}
      </ol>
      <button
        type="button"
        className="dash-button"
        disabled={busy || steps.length >= MAX_STEPS}
        onClick={() => setSteps([...steps, ""])}
      >
        <Plus size={13} aria-hidden="true" /> Add step
      </button>
      <label>
        <span>Reason for the change (kept in the audit log)</span>
        <input
          value={reason}
          disabled={busy}
          onChange={(e) => setReason(e.target.value)}
        />
      </label>
      {error && (
        <p className="order-error" role="alert">
          {error}
        </p>
      )}
      <div className="pricing-actions">
        <button
          type="button"
          className="button primary"
          disabled={busy || !changed || problem !== ""}
          title={!changed ? "Nothing changed." : problem || undefined}
          onClick={save}
        >
          {busy ? "Saving…" : block ? "Save changes" : "Publish"}
        </button>
      </div>
      {changed && problem && <p className="drivers-hint">{problem}</p>}
    </div>
  );
}
