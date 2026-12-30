import { useSyncExternalStore } from "react";
import type { BarWords } from "./warning-in-view";

/** What the slim bar says of a warning from abroad that leads the page; `ends`: ISO, if it says. */
export interface AbroadBar extends BarWords {
  name: string;
  ends: string | null;
}

/** Known only where the code for those warnings is (world/abroad-lead), and wanted by both bars (./warning-in-view, ./red-bar). */
let now: AbroadBar | null = null;
const told = new Set<() => void>();
export function putAbroadBar(bar: AbroadBar | null) {
  if (JSON.stringify(bar) === JSON.stringify(now)) return;
  now = bar;
  for (const tell of told) tell();
}
const subscribe = (tell: () => void) => {
  told.add(tell);
  return () => void told.delete(tell);
};
export const useAbroadBar = () => useSyncExternalStore(subscribe, () => now, () => null);
