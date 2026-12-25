/**
 * Which places the checks look at. Pure and runner-safe, like the engine.
 */
import { haversineKm } from "../geo";
import { isSameSpot } from "../same-spot";
import type { Spots, Told } from "./told";
import { CURRENT_PLACE_ID, type SavedPlace, type WatchConfig } from "./types";

type Watching = Pick<WatchConfig, "settings" | "places">;

const selected = (cfg: Watching) => cfg.places.find((p) => p.id === CURRENT_PLACE_ID);

/**
 * Places warnings, lightning, storms and reports are checked for: the selected
 * location when that's asked for, and the saved ones. Selected and saved can be
 * the same spot; the saved one stands for both then, or everything would be told twice.
 */
export function watchedPlaces(cfg: Watching): SavedPlace[] {
  const saved = cfg.places.filter((p) => p.id !== CURRENT_PLACE_ID);
  const here = cfg.settings.watchCurrent ? selected(cfg) : undefined;
  return !here || saved.some((p) => isSameSpot(p, here)) ? saved : [here, ...saved];
}

/**
 * Where a place is, for a notification's id: the same news for the same spot replaces what's showing instead of adding to
 * it. To about 100 m: two places that are told about apart are farther apart (lib/same-spot), and one notification for
 * both changed its name with every check, and went away with the first that was out of the warning.
 */
export const spotOf = (place: SavedPlace) => `${place.lat.toFixed(3)},${place.lon.toFixed(3)}`;

/** How far a place is from a spot that something was told at. An unknown one is nowhere near. */
function kmFrom(spot: string | undefined, place: SavedPlace): number {
  const [lat, lon] = (spot ?? "").split(",").map(Number);
  return spot && lat != null && lon != null ? haversineKm({ lat, lon }, place) : Infinity;
}
/** About there: as far as My location counts as a saved place, and older notes have the spot only to a kilometer. */
const THERE_KM = 1.2;
/** A place that is gone from the list, or has moved on, was this one only if it was really here. */
const HERE_KM = 0.3;

/**
 * A place has been told what was told of the same spot under another id, with a notification that names that spot. `from`
 * says of an id, and of the spot it was told at, whether it's that place.
 */
function takeOver(told: Told, spots: Spots, place: string, from: (id: string, spot: string | undefined) => boolean) {
  for (const k of Object.keys(told.ends)) {
    const at = k.lastIndexOf("@");
    const [event, id] = [k.slice(0, at), k.slice(at + 1)];
    const mine = `${event}@${place}`;
    if (id === place || told.ends[mine] != null || !from(id, spots[k])) continue;
    told.ends[mine] = told.ends[k]!;
    told.levels[mine] = told.levels[k] ?? 0;
    if (spots[k]) spots[mine] = spots[k];
  }
}

/**
 * Takes over what was told of a spot under another place's id, once that place isn't told about any more: the selected
 * place was saved, or a saved one is only selected now. Else its warning would sound a second time. Only what was told
 * here: My location brings along what it was told at work, and home, where that warning may come later, wasn't told.
 */
export function takeOverTold(cfg: Watching, told: Told, spots: Spots) {
  const watched = watchedPlaces(cfg);
  const others = cfg.places.filter((p) => !watched.includes(p));
  for (const p of watched) {
    takeOver(told, spots, p.id, (id, spot) => {
      const km = kmFrom(spot, p);
      return others.some((o) => o.id === id && isSameSpot(o, p)) ? km < THERE_KM : km < HERE_KM && !watched.some((o) => o.id === id && kmFrom(spot, o) < THERE_KM);
    });
  }
}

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
