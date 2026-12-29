import { getJson } from "./api/http";
import { trueNow } from "./feeds/true-time";
import { OWN_OLDEST_MS, OWN_STANDS_IN, OWN_URL, ownServes } from "./own-forecast";

const KEY = "own-forecast";
/** Whether this device may see it in the list of sources: everywhere once a build uses it, before that where the app was opened with ?own-forecast=on. */
function mayBeSeen(): boolean {
  if (!OWN_URL || typeof window === "undefined") return false;
  try {
    const asked = new URLSearchParams(window.location.search).get(KEY);
    if (asked === "on") localStorage.setItem(KEY, "1");
    if (asked === "off") localStorage.removeItem(KEY);
    return OWN_STANDS_IN || localStorage.getItem(KEY) === "1";
  } catch {
    return OWN_STANDS_IN;
  }
}

/** When our server's run began: a line of its own, not a forecast. A server at another address says it in its status. */
const runUrl = (url = OWN_URL) => (url.startsWith("/") ? `${url}?run` : url.replace(/\/forecast$/, "/status"));

/** Whether our server has a fresh run, for a place it serves. Asked before the list opens: nobody can pick what isn't running. */
export async function ownThere(lat: number, lon: number, signal?: AbortSignal, seen = mayBeSeen(), serves = ownServes("own", lat, lon), ask: (url: string) => Promise<unknown> = (url) => getJson(url, { signal, timeoutMs: 5_000 })): Promise<boolean> {
  if (!seen || !serves) return false;
  try {
    const { run } = (await ask(runUrl())) as { run?: string | null };
    const age = trueNow() - Date.parse(run ?? "");
    return age >= 0 && age <= OWN_OLDEST_MS;
  } catch {
    return false;
  }
}
