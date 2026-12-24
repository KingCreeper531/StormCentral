/**
 * Whether the map in this app is our own. It needs NEXT_PUBLIC_OWN_MAP_URL (where scripts/own-map writes) at build time.
 * Off for everybody until NEXT_PUBLIC_OWN_MAP is "on" too; before that, ?ownmap=on in the address turns it on in this
 * browser and ?ownmap=off turns it off again, also later.
 */
export const KEY = "stormcentral:own-map";
export const OWN_MAP_URL = (process.env.NEXT_PUBLIC_OWN_MAP_URL ?? "").replace(/\/+$/, "");
export const FOR_ALL = process.env.NEXT_PUBLIC_OWN_MAP === "on";

/** What the address or an earlier one said, else what holds for everybody. */
export function ownMapWanted(search: string, saved: string | null, forAll: boolean): { on: boolean; save: "on" | "off" | null } {
  const asked = new URLSearchParams(search).get("ownmap");
  const save = asked === "on" || asked === "off" ? asked : null;
  const said = save ?? saved;
  return { on: said === "on" || (said !== "off" && forAll), save };
}

function savedChoice(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null; // Storage is blocked.
  }
}

/** For the page's first moment: whether its map will be our own. Changes nothing, neither the address nor what is saved. */
export const ownMapAhead = (): boolean => !!OWN_MAP_URL && !process.env.NEXT_PUBLIC_MAPTILER_KEY && ownMapWanted(window.location.search, savedChoice(), FOR_ALL).on;

let on: boolean | undefined;
/** The same answer for as long as the page is open. */
export function ownMapOn(): boolean {
  if (on !== undefined) return on;
  if (!OWN_MAP_URL || typeof window === "undefined") return false;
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
