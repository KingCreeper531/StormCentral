import { MONTH_KEY, OWN_MAP_URL } from "./address";

export { MONTH_KEY, OWN_MAP_URL };

/**
 * Whether the map in this app is our own: for everybody, unless NEXT_PUBLIC_OWN_MAP is "off" at build time. ?ownmap=off in
 * the address turns it off in this browser and ?ownmap=on turns it on again, also later; off for everybody is off.
 */
export const KEY = "stormcentral:own-map";
export const FOR_ALL = process.env.NEXT_PUBLIC_OWN_MAP !== "off";

/** What the address or an earlier one said, else what holds for everybody. */
export function ownMapWanted(search: string, saved: string | null, forAll: boolean): { on: boolean; save: "on" | "off" | null } {
  const asked = new URLSearchParams(search).get("ownmap");
  const save = asked === "on" || asked === "off" ? asked : null;
  const said = save ?? saved;
  return { on: forAll && said !== "off", save };
}

function savedChoice(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null; // Storage is blocked.
  }
}

/** Whether somebody asked for it in the address, now or earlier: then also where it isn't the usual one. */
export const ownMapAsked = () => ownMapOn() && savedChoice() === "on";

let on: boolean | undefined;
/** The same answer for as long as the page is open. */
export function ownMapOn(): boolean {
  if (on !== undefined) return on;
  if (typeof window === "undefined") return false;
  const wanted = ownMapWanted(window.location.search, savedChoice(), FOR_ALL);
  if (wanted.save) {
    try {
      localStorage.setItem(KEY, wanted.save);
    } catch {
      // Then only this time.
    }
    // A link shared from here doesn't turn it on for somebody else.
    const url = new URL(window.location.href);
    url.searchParams.delete("ownmap");
    window.history.replaceState(window.history.state, "", url);
  }
  return (on = wanted.on);
}

const GROUND_KEY = "stormcentral:own-ground";
/** Our own finer ground (lib/map/own-ground): only for who asks for it with ?ownground=on, also later, until it has been looked at beside the free one. */
export function ownGroundOn(): boolean {
  try {
    const asked = new URLSearchParams(location.search).get("ownground");
    if (asked) localStorage.setItem(GROUND_KEY, asked);
    return localStorage.getItem(GROUND_KEY) === "on";
  } catch {
    return false; // On the server, or storage is blocked.
  }
}
