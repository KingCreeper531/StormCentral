import { OWN_URL } from "./own-forecast";

const KEY = "own-forecast";
/** Whether everybody has it there. (Here and not in own-forecast.ts, which every page starts with. Written out in full: the build puts the value in.) */
const FOR_ALL = /^(choice|all)$/.test(process.env.NEXT_PUBLIC_OWN_FORECAST_FOR ?? "");
/** Whether this device sees it in the list of sources. */
export function ownOffered(): boolean {
  if (!OWN_URL || typeof window === "undefined") return false;
  if (FOR_ALL) return true;
  try {
    const asked = new URLSearchParams(window.location.search).get(KEY);
    if (asked === "on") localStorage.setItem(KEY, "1");
    if (asked === "off") localStorage.removeItem(KEY);
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}
