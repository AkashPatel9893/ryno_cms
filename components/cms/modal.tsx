"use client";
import { X } from "lucide-react";
import { Input } from "@/components/ui/input";

import { useEffect, useRef, useState } from "react";
import type { Dialog } from "@/lib/cms/types";

export function Modal({
  value,
  onClose,
}: {
  value: Dialog;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  useEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    dialog?.showModal();
    // showModal focuses the × button first; focus the first interactive form control when present.
    dialog
      ?.querySelector<HTMLElement>(
        "form input:not([disabled]), form select:not([disabled]), form textarea:not([disabled])",
      )
      ?.focus();
    document.body.style.overflow = "hidden";
    return () => {
      dialog?.close();
      document.body.style.overflow = overflow;
      opener?.focus();
    };
  }, []);

  const hasForm = Boolean(value.fields || value.submit);

  return (
    <dialog
      ref={ref}
      className="modal"
      aria-label={value.title}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) {
          const bounds = event.currentTarget.getBoundingClientRect();
          if (
            event.clientX < bounds.left ||
            event.clientX > bounds.right ||
            event.clientY < bounds.top ||
            event.clientY > bounds.bottom
          )
            onClose();
        }
      }}
    >
      <div className="panel-heading modal-heading">
        <h2>{value.title}</h2>
        <button
          autoFocus
          className="close"
          aria-label="Close dialog"
          disabled={busy}
          onClick={onClose}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      {value.body}
      {hasForm && (
        <form
          className="stack"
          onSubmit={async (event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            setBusy(true);
            setError("");
            try {
              await value.submit?.(form);
              onClose();
            } catch (error) {
              setError(
                error instanceof Error
                  ? error.message
                  : "Could not save. Try again.",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          {(value.fields ?? []).map((field) => (
            <label key={field.name}>
              {field.label}
              {field.options ? (
                <select
                  name={field.name}
                  defaultValue={field.value}
                  required={field.required}
                  disabled={busy || field.disabled}
                >
                  {field.options.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              ) : field.type === "textarea" ? (
                <textarea
                  className="modal-textarea"
                  name={field.name}
                  required={field.required}
                  defaultValue={field.value}
                  placeholder={field.placeholder}
                  rows={6}
                  disabled={busy || field.disabled}
                />
              ) : (
                <Input
                  name={field.name}
                  type={field.type || "text"}
                  required={field.required}
                  defaultValue={field.value}
                  min={field.min}
                  max={field.max}
                  step={
                    field.step ?? (field.type === "number" ? "any" : undefined)
                  }
                  placeholder={field.placeholder}
                  accept={field.accept}
                  disabled={busy || field.disabled}
                />
              )}
            </label>
          ))}
          {value.secondary && (
            <button
              type="button"
              className="button"
              disabled={busy}
              onClick={async (event) => {
                const form = event.currentTarget.form;
                if (!form) return;
                setBusy(true);
                setError("");
                setNotice("");
                try {
                  await value.secondary?.run(new FormData(form));
                  setNotice(value.secondary?.notice || "Action completed.");
                } catch (error) {
                  setError(
                    error instanceof Error
                      ? error.message
                      : "Could not complete the action.",
                  );
                } finally {
                  setBusy(false);
                }
              }}
            >
              {value.secondary.label}
            </button>
          )}
          {notice && <p role="status">{notice}</p>}
          {error && (
            <p role="alert" className="inline-error">
              {error}
            </p>
          )}
          {value.submit && (
            <button type="submit" className="button primary" disabled={busy}>
              {busy ? "Saving…" : value.submitLabel || "Save"}
            </button>
          )}
        </form>
      )}
    </dialog>
  );
}
