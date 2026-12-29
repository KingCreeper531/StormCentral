import { OWN_IS_A_CHOICE, OWN_URL } from "./own-forecast";

const KEY = "own-forecast";
/** Whether this device sees it in the list of sources. */
export function ownOffered(): boolean {
  if (!OWN_URL || typeof window === "undefined") return false;
  if (OWN_IS_A_CHOICE) return true;
  try {
    const asked = new URLSearchParams(window.location.search).get(KEY);
    if (asked === "on") localStorage.setItem(KEY, "1");
    if (asked === "off") localStorage.removeItem(KEY);
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}
