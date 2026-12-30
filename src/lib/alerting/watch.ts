/**
 * Which places the checks look at. Pure and runner-safe, like the engine.
 */
import { haversineKm } from "../geo";
import { isSameSpot } from "../same-spot";
import { isPast } from "../feeds/true-time";
import type { Spots, Told } from "./told";
import { spotTold } from "./told-more";
import { CURRENT_PLACE_ID, LOOKING_PLACE_ID, type SavedPlace, type WatchConfig } from "./types";

type Watching = Pick<WatchConfig, "settings" | "places">;

const selected = (cfg: Watching) => cfg.places.find((p) => p.id === CURRENT_PLACE_ID);

/**
 * Places warnings, lightning, storms and reports are checked for: the selected
 * location when that's asked for, and the saved ones. Selected and saved can be
 * the same spot; the saved one stands for both then, or everything would be told twice.
 */
export function watchedPlaces(cfg: Watching): SavedPlace[] {
  const saved = cfg.places.filter((p) => p.id !== CURRENT_PLACE_ID && !p.rulesOnly);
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
/** Nearer than any two places that are told about apart (lib/same-spot): then it's the same one. */
const HERE_KM = 0.3;
/** Notes from before had a spot to two decimals only: up to this far off. */
const COARSE_KM = 0.75;
export const isAt = (spot: string, place: SavedPlace) => kmFrom(spot, place) < HERE_KM + (/\.\d{3}/.test(spot) ? 0 : COARSE_KM);
/** My location is still about where it was told. */
const THERE_KM = 1.2;

/**
 * Of two places noted with one spot, because the first was saved, the notification is the nearer one's. Only of those that
 * are watched now: nobody else would keep it up to date.
 */
export function isAnothers(spots: Spots, event: string, place: SavedPlace, watched: readonly SavedPlace[]): boolean {
  const spot = spots[`${event}@${place.id}`];
  return !!spot && watched.some((o) => o.id !== place.id && spots[`${event}@${o.id}`] === spot && kmFrom(spot, o) < kmFrom(spot, place));
}

/** The spot in the id of a place's notification: where it was when it was told, unless that notification is another's by now. */
export const spotFor = (spots: Spots, event: string, place: SavedPlace, watched: readonly SavedPlace[]) => (isAnothers(spots, event, place, watched) ? spotOf(place) : spotTold(spots, event, place.id, spotOf(place)));

/**
 * Notifications nobody looks after any more, of places that aren't watched now: over by what they say, or a watched place
 * within a kilometer has one for the same warning. Not one that a watched place has taken over.
 */
export function leftBehind(told: Told, spots: Spots, watched: readonly SavedPlace[], now: number): { event: string; id: string; spot: string }[] {
  return Object.entries(spots).flatMap(([k, spot]) => {
    const at = k.lastIndexOf("@");
    const [event, id] = [k.slice(0, at), k.slice(at + 1)];
    if (watched.some((p) => p.id === id || spots[`${event}@${p.id}`] === spot)) return [];
    const over = isPast(told.ends[k] ?? 0, now) || watched.some((p) => told.ends[`${event}@${p.id}`] != null && kmFrom(spot, p) < THERE_KM);
    return over ? [{ event, id, spot }] : [];
  });
}

/**
 * A notification is gone, so what it said hasn't been told any more: neither to the place `id` nor to any other with a
 * note of it. Else a place deleted by mistake and saved again, or one that a warning left and covers again, had neither a
 * sound nor anything on the screen. The notes by the messages' ids name no event, so all of the place's go: told twice
 * is better than not told. `over`: it went because it's over by what `id` was told. Then those keep their notes who were
 * told the same: some warnings run out and come back with the next message.
 */
export function untell(told: Told, spots: Spots, event: string, spot: string, id: string, over?: { watched: readonly SavedPlace[]; now: number }) {
  const noted = Object.keys(spots).filter((k) => spots[k] === spot && k.slice(0, k.lastIndexOf("@")) === event);
  for (const p of new Set([id, ...noted.map((k) => k.slice(event.length + 1))])) {
    if (over && (p === id || (over.watched.some((w) => w.id === p) && isPast(told.ends[`${event}@${p}`] ?? 0, over.now)))) continue;
    for (const k of Object.keys(told.ends)) {
      if (k !== `${event}@${p}` && (!k.endsWith(`@${p}`) || k in spots)) continue;
      delete told.ends[k];
      delete told.levels[k];
    }
    delete spots[`${event}@${p}`];
  }
}

/**
 * A place has been told what was told of the same spot under another id, with a notification that names that spot. `from`
 * says of an id, and of the spot it was told at, whether it's that place. Of several the one told the worst: else an
 * emergency told here already would sound once more. None that is past its end: its notification has gone, and the
 * warning may have been extended while nobody watched the spot.
 */
function takeOver(told: Told, spots: Spots, place: string, now: number, from: (id: string, spot: string | undefined) => boolean) {
  const taken = new Set<string>();
  for (const k of Object.keys(told.ends)) {
    const at = k.lastIndexOf("@");
    const [event, id] = [k.slice(0, at), k.slice(at + 1)];
    const mine = `${event}@${place}`;
    if (id === place || isPast(told.ends[k]!, now) || !from(id, spots[k])) continue;
    if (told.ends[mine] != null && !(taken.has(mine) && (told.levels[k] ?? 0) > told.levels[mine]!)) continue;
    taken.add(mine);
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
export function takeOverTold(cfg: Watching, told: Told, spots: Spots, now: number) {
  const watched = watchedPlaces(cfg);
  for (const p of watched) {
    takeOver(told, spots, p.id, now, (id, spot) => kmFrom(spot, p) < HERE_KM && !watched.some((o) => o.id === id && kmFrom(spot, o) < THERE_KM));
  }
  // Two that change ids, as when the town on the screen becomes one's own (./my-place): the first has its note under the
  // other's id by now, and what the other was told here lies under one that nobody watches any more.
  for (const p of watched) {
    for (const mine of Object.keys(told.ends)) {
      const event = mine.slice(0, mine.lastIndexOf("@"));
      if (mine !== `${event}@${p.id}` || !isAnothers(spots, event, p, watched)) continue;
      const k = Object.keys(spots).find((o) => o.slice(0, o.lastIndexOf("@")) === event && !watched.some((w) => o === `${event}@${w.id}`) && kmFrom(spots[o], p) < HERE_KM && !isPast(told.ends[o] ?? 0, now));
      if (k) [told.ends[mine], told.levels[mine], spots[mine]] = [told.ends[k]!, told.levels[k] ?? 0, spots[k]!];
    }
  }
}

/** When something was told, how dangerous it looked, and where. Only the time, or no spot, from versions before. */
export type Note = number | [at: number, danger: number, spot?: string];
export const notedAt = (v: Note | undefined) => (Array.isArray(v) ? v[0] : (v ?? 0));

/** A note from later than this was made by a clock that was ahead. It would keep a place silent until then. */
const AHEAD_MS = 5 * 60_000;

/**
 * What a place was told of lightning or a storm in the last `forMs`, itself or where it is under another id: a place that
 * was just saved isn't told again. The notes are by place, or by "place:storm" (`what` is ":storm" then). Unlike a warning
 * these have no edge that could run between the two. Only looked up, never noted as the place's own: My location would
 * take that along to where nobody was told.
 */
export const toldOf = (notes: Record<string, Note>, place: SavedPlace, what: string, now: number, forMs: number): Note[] =>
  Object.entries(notes).flatMap(([k, v]) => {
    const [ago, spot] = [now - notedAt(v), Array.isArray(v) ? v[2] : undefined];
    if (ago >= forMs || ago < -AHEAD_MS) return [];
    return k === place.id + what || (k.endsWith(what) && spot && isAt(spot, place)) ? [v] : [];
  });

/** Ten miles from where it was told, lightning may be another storm's: it is, once a check in between saw none. */
const AWAY_KM = 16;
/** Twenty-five miles on, it's told again either way: about every half hour on a drive along one line. */
const FAR_KM = 40.5;
/** Never sooner. A minute less than a quarter of an hour: a phone's own checks come about that far apart. */
const AGAIN_MS = 14 * 60_000;

/**
 * Whether a place has been told of the lightning around it: "look" when only a check without any would make the next
 * news. That is noted in the place's own note, where a storm's has how dangerous it is. (A storm needs none of this:
 * another one has a name of its own.)
 */
export function lightningTold(notes: Record<string, Note>, place: SavedPlace, now: number, forMs: number): "yes" | "look" | "no" {
  const told = toldOf(notes, place, "", now, forMs);
  const own = notes[place.id];
  if (!told.length) return "no";
  if (told.some((v) => v !== own) || !Array.isArray(own) || !own[2]) return "yes";
  const km = kmFrom(own[2], place);
  if (km <= AWAY_KM) return "yes";
  if (km <= FAR_KM && !own[1]) return "look";
  return now - own[0] < AGAIN_MS ? "yes" : "no";
}

/**
 * Notes that a place was told of lightning. What it was told elsewhere just before stays, by its spot: a place that was
 * saved there has been told by that note alone. What no longer counts goes.
 */
export function noteLightning(notes: Record<string, Note>, place: SavedPlace, now: number, forMs: number) {
  const own = notes[place.id];
  if (Array.isArray(own) && own[2]) notes[own[2]] = own;
  notes[place.id] = [now, 0, spotOf(place)];
  for (const [k, v] of Object.entries(notes)) if (now - notedAt(v) >= forMs || now - notedAt(v) < -AHEAD_MS) delete notes[k];
}

/** Whether it's only there because it's on the screen. */
export const isLookedAt = (place: SavedPlace) => place.id === LOOKING_PLACE_ID;

/**
 * One warning rings once for a person, wherever they look: a town that's only on the screen doesn't ring for what one's own
 * or a saved place was told, unless it has become worse. Never the other way: one's own rings, whatever a town looked at
 * was told. (That one keeps what it was told from town to town, by its lasting id.)
 */
export const heardAlready = (told: Told, event: string, level: number, place: SavedPlace, watched: readonly SavedPlace[], now: number): boolean =>
  isLookedAt(place) && watched.some((o) => !isLookedAt(o) && !isPast(told.ends[`${event}@${o.id}`] ?? 0, now) && (told.levels[`${event}@${o.id}`] ?? 0) >= level);

/** The place the briefing and rain are for: the selected location while it's watched, else the first saved place. */
export function homePlace(cfg: Watching): SavedPlace | null {
  return (cfg.settings.watchCurrent ? selected(cfg) : undefined) ?? cfg.places.find((p) => p.id !== CURRENT_PLACE_ID && !p.rulesOnly) ?? null;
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

/** "Notify me" is on and yet nothing can come: no place is watched. A custom alert brings a place of its own. */
export const watchesNothing = ({ settings, watched, rules }: Pick<WatchConfig, "settings" | "rules"> & { watched: readonly SavedPlace[] }): boolean =>
  settings.enabled && !watched.length && !(settings.custom !== false && rules.some((r) => r.enabled));

/** Whether a daily briefing is on: then the forecast stored for Android has its sentences (lib/stored-forecast). */
export const briefs = (cfg: WatchConfig): boolean => !!(cfg.settings.enabled && cfg.settings.briefing?.enabled);
