import { useSyncExternalStore } from "react";

/** What opens the warnings in the panel of a phone's Radar (modes/severe-mode), for whatever tells of one outside of it. Null where there is no such panel. */
let opens: (() => void) | null = null;
/** The warning from abroad whose own text was asked for, until its line in the panel (world/warning-item) shows it. */
let asked: string | null = null;
const told = new Set<() => void>();

const ask = (id: string | null) => {
  asked = id;
  for (const tell of told) tell();
};

/** Returns what takes it back. */
export function offerWarnings(open: () => void): () => void {
  opens = open;
  return () => {
    if (opens !== open) return;
    opens = null;
    ask(null);
  };
}

/** Opens them at the text of this one. Whether there was a panel to open. */
export function openWarnings(id: string): boolean {
  if (!opens) return false;
  opens();
  ask(id);
  return true;
}

export const textShown = () => ask(null);
const subscribe = (tell: () => void) => {
  told.add(tell);
  return () => void told.delete(tell);
};
export const useAskedText = () => useSyncExternalStore(subscribe, () => asked, () => null);
