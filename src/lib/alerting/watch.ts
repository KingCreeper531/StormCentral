/**
 * Which places the checks look at. Pure and runner-safe, like the engine.
 */
import { haversineKm } from "../geo";
import { CURRENT_PLACE_ID, type SavedPlace, type WatchConfig } from "./types";

type Watching = Pick<WatchConfig, "settings" | "places">;

/** A saved place this close to the selected location is the same spot. */
const SAME_SPOT_KM = 1;

const selected = (cfg: Watching) => cfg.places.find((p) => p.id === CURRENT_PLACE_ID);
const sameSpot = (a: SavedPlace, b: SavedPlace) => haversineKm(a, b) < SAME_SPOT_KM;

/**
 * Places warnings, lightning, storms and reports are checked for: the selected
 * location when that's asked for, and the saved ones. Selected and saved can be
 * the same spot; the saved one stands for both then, or everything would be told twice.
 */
export function watchedPlaces(cfg: Watching): SavedPlace[] {
  const saved = cfg.places.filter((p) => p.id !== CURRENT_PLACE_ID);
  const here = cfg.settings.watchCurrent ? selected(cfg) : undefined;
  return !here || saved.some((p) => sameSpot(p, here)) ? saved : [here, ...saved];
}

/** Where a place is, for a notification's id: the same news for the same spot replaces what's showing (after saving the selected place, say) instead of adding to it. */
export const spotOf = (place: SavedPlace) => `${place.lat.toFixed(2)},${place.lon.toFixed(2)}`;

/** The place the briefing and rain are for: the selected location while it's watched, else the first saved place. */
export function homePlace(cfg: Watching): SavedPlace | null {
  return (cfg.settings.watchCurrent ? selected(cfg) : undefined) ?? cfg.places.find((p) => p.id !== CURRENT_PLACE_ID) ?? null;
}

export type Round = "warnings" | "extras" | "rules";
export const ROUNDS: readonly Round[] = ["warnings", "extras", "rules"];

/**
 * What each round of checks goes by, as text. When one changes (an extra
 * switched on, a custom alert added, a place saved, signing in) that round runs
 * at once instead of when its turn comes.
 */
export function roundKeys(cfg: WatchConfig): Record<Round, string> {
  const { settings: s, rules, community, server } = cfg;
  const places = watchedPlaces(cfg).map((p) => [p.id, p.lat, p.lon]);
  const extras = [s.lightning, s.spotter, s.briefing, s.rain, s.storms, s.activity].map((x) => (x?.enabled ? x : null));
  const active = s.custom === false ? [] : rules.filter((r) => r.enabled);
  const used = cfg.places.filter((p) => active.some((r) => r.placeId === p.id)).map((p) => [p.id, p.lat, p.lon]);
  return {
    warnings: JSON.stringify([s.level, s.categories ?? null, places]),
    extras: JSON.stringify([extras, places, community?.username ?? null, server ?? null]),
    rules: JSON.stringify([active, used, cfg.drone]),
  };
}

/** Longer than any check takes: each of its requests gives up after seconds. */
const STUCK_MS = 5 * 60_000;

/**
 * Runs a round, but never twice at once: two would both tell about the same warning. Asked for while it runs, it runs
 * once more afterwards. One that never comes to an end doesn't hold up the next for good.
 */
export function oneAtATime(round: () => Promise<unknown>): () => void {
  let running = false;
  let again = false;
  return async () => {
    again = true;
    if (running) return;
    running = true;
    while (again) {
      again = false;
      let stuck: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([round().catch(() => {}), new Promise((resolve) => (stuck = setTimeout(resolve, STUCK_MS)))]);
      clearTimeout(stuck);
    }
    running = false;
  };
}
