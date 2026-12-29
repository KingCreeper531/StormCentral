import { getJson } from "./api/http";
import { trueNow } from "./feeds/true-time";
import { OWN_URL, ownServes, ownUrl, readOwn } from "./own-forecast";

const KEY = "own-forecast";
/** Whether everybody may have it in the list of sources. (Here and not in own-forecast.ts, which every page starts with. Written out in full: the build puts the value in.) */
const FOR_ALL = /^(choice|all)$/.test(process.env.NEXT_PUBLIC_OWN_FORECAST_FOR ?? "");
/** Whether this device may see it there: every one on "choice" and "all", before that where the app was opened with ?own-forecast=on. */
export function mayBeSeen(): boolean {
  if (!OWN_URL || typeof window === "undefined") return false;
  try {
    const asked = new URLSearchParams(window.location.search).get(KEY);
    if (asked === "on") localStorage.setItem(KEY, "1");
    if (asked === "off") localStorage.removeItem(KEY);
    return FOR_ALL || localStorage.getItem(KEY) === "1";
  } catch {
    return FOR_ALL;
  }
}

/** Whether our server has a fresh forecast for this place right now. Asked when the list opens: nobody can pick what isn't running. */
export async function ownThere(lat: number, lon: number, signal?: AbortSignal, seen = mayBeSeen(), serves = ownServes("own", lat, lon), ask: (url: string) => Promise<unknown> = (url) => getJson(url, { signal, timeoutMs: 5_000 })): Promise<boolean> {
  if (!seen || !serves) return false;
  try {
    readOwn(await ask(ownUrl(lat, lon)), trueNow());
    return true;
  } catch {
    return false;
  }
}
