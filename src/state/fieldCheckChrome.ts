import { useSyncExternalStore } from "react";

let hidden = false;
const listeners = new Set<() => void>();

export function setFieldCheckTabsHidden(next: boolean) {
  if (hidden === next) return;
  hidden = next;
  for (const listener of listeners) listener();
}

export function fieldCheckTabsHidden(): boolean {
  return hidden;
}

export function useFieldCheckTabsHidden(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    fieldCheckTabsHidden,
    fieldCheckTabsHidden,
  );
}
