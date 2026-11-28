"use client";
import { useSyncExternalStore } from "react";

/**
 * A record picked in global search, waiting for its screen to show it. Orders, Drivers and
 * Customers read it and open that record's side panel even when it is not on the list's first
 * page; picking another row (or "Back to the list") clears it.
 */
export type RecordKind = "order" | "driver" | "customer";

let opened: { kind: RecordKind; row: unknown } | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function openRecord(kind: RecordKind, row: unknown) {
  opened = { kind, row };
  emit();
}

export function clearOpenedRecord() {
  if (!opened) return;
  opened = null;
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The record search opened for this screen, or null. */
export function useOpenedRecord<T>(kind: RecordKind): T | null {
  const current = useSyncExternalStore(
    subscribe,
    () => opened,
    () => null,
  );
  return current?.kind === kind ? (current.row as T) : null;
}
