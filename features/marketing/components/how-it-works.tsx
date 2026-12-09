"use client";
import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { api, dateTime, useApi, type Actions } from "@/lib/cms/client";
import { LoadState } from "@/components/cms/ui";
import { DashCard } from "@/components/cms/ops-ui";

const KEY = "how_it_works";
const MAX_STEPS = 20;
const MAX_STEP = 500;
const MAX_TITLE = 200;

type Block = {
  key: string;
  language: string;
  title: string;
  steps: string[];
  version: number;
  updated_at: string;
};
type Language = { code: string; label: string };

/**
 * The customer app's "How it works" sheet (backend Q7), per language. Saving replaces the title and steps and
 * reaches the app without a release; until a language has text the app falls back to English, then to its
 * built-in copy.
 */
export function HowItWorks({ actions }: { actions: Actions }) {
  const [language, setLanguage] = useState("en");
  const state = useApi<[Block[], Language[]]>([
    `/admin/content?key=${KEY}`,
    "/config/languages",
  ]);
  if (!state.data)
    return <LoadState error={state.error} retry={actions.refresh} />;
  const [blocks, languages] = state.data;
  const block = blocks.find((b) => b.language === language) ?? null;

  return (
    <div className="pricing-body how-it-works">
      <DashCard
        title="How it works"
        sub="The steps on the customer app's “How it works” sheet. Changes reach the app without a release."
        action={
          <select
            aria-label="Language"
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
          >
            {languages.map((l) => (
              <option key={l.code} value={l.code}>
                {l.label}
                {blocks.some((b) => b.language === l.code) ? "" : " (no text)"}
              </option>
            ))}
          </select>
        }
      >
        <ContentForm
          key={`${language}-${block?.version ?? 0}`}
          language={language}
          block={block}
          actions={actions}
        />
      </DashCard>
    </div>
  );
}

function ContentForm({
  language,
  block,
  actions,
}: {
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
  const problem = !title.trim()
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
      await api(`/admin/content/${KEY}?language=${language}`, {
        method: "PUT",
        body: JSON.stringify({
          title: title.trim(),
          steps: cleanSteps,
          reason: reason.trim(),
        }),
      });
      actions.refresh();
      actions.notify("“How it works” saved.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="content-form">
      <p className="muted">
        {block
          ? `Version ${block.version} · updated ${dateTime(block.updated_at)}.`
          : language === "en"
            ? "No text yet: the app shows its built-in steps."
            : "No text in this language yet: the app shows the English text."}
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
