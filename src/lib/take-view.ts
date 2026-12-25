import { VIEW_KEY } from "./keep-view";

/** Kept for the page that comes next, not for one opened later in the same tab. */
const FRESH_MS = 60_000;

let taken = false;
/** What was put away before the page loaded, once; null when there's nothing. */
export function takeView<T extends object>(): T | null {
  if (taken || typeof window === "undefined") return null;
  taken = true;
  try {
    const saved = JSON.parse(sessionStorage.getItem(VIEW_KEY) ?? "null") as { at: number; view: T } | null;
    sessionStorage.removeItem(VIEW_KEY);
    return saved && Math.abs(Date.now() - saved.at) < FRESH_MS ? saved.view : null;
  } catch {
    return null;
  }
}
