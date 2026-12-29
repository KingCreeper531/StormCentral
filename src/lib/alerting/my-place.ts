/**
 * The one place somebody is warned for wherever they look: fixed when warnings are turned on (`home` in AlertSettings),
 * while the screen goes to other towns, to somebody's link or to the place of a tapped notification.
 *
 * It goes to the checks under the old id of the selected place, so that they all treat it as before: the page, the
 * service worker, the Android app's own code, also one from before this. The town on the screen, for whom that is
 * watched too, is one more place beside it, with an id of its own. Pure.
 */
import { isSameSpot, type Spot } from "../same-spot";
import { CURRENT_PLACE_ID, LOOKING_PLACE_ID, type AlertRule, type AlertSettings, type SavedPlace } from "./types";

export interface MyPlace extends Spot {
  name: string;
  /** gps: where the phone is, as long as the app is open to see it. */
  source: string;
  /** When it was fixed, or the phone last said where it is. */
  at: number;
  /** The update chose it (components/alerts/notify-me `adoptPlace`), and nobody has been told so yet: Daily says it once. */
  adopted?: true;
}
type Shown = Omit<MyPlace, "at" | "adopted">;

/** Whether the town on the screen is watched beside one's own: for whom it was before there was one's own, or who switched it on. */
export const alsoShown = (s: Pick<AlertSettings, "watchCurrent" | "follow">) => s.watchCurrent && s.follow !== false;

export interface Watched {
  /** The place on the screen. */
  shown: Shown;
  /** It's the example, chosen by nobody (lib/first-visit). */
  example: boolean;
  /** The example's warnings are sent here: they were before it was called one. */
  exampleWatched: boolean;
  settings: AlertSettings;
  saved: readonly SavedPlace[];
  rules: readonly AlertRule[];
}

const as = (id: string, { name, lat, lon, country }: Shown): SavedPlace => ({ id, name, lat, lon, ...(country && { country }) });

/** The places the checks get (WatchConfig), and the custom alerts, each with the place it goes by. */
export function placesFor({ shown, example, exampleWatched, settings, saved, rules }: Watched): { places: SavedPlace[]; rules: AlertRule[] } {
  const { watchCurrent, home } = settings;
  const usual = rules.some((r) => r.placeId === CURRENT_PLACE_ID);
  // Off, it's only there for custom alerts: those from before go by the screen, as they did.
  const mine = home && (watchCurrent || rules.some((r) => r.fixed)) ? as(CURRENT_PLACE_ID, home) : null;
  const screen = example && !exampleWatched ? null : shown;
  const current = mine ?? (screen && (watchCurrent || usual) ? { ...as(CURRENT_PLACE_ID, screen), ...(example && { example }) } : null);
  // Not twice what is there already: one town, one notification.
  const twin = screen && [current, ...saved].find((p) => p && isSameSpot(p, screen));
  const looking = mine && screen && !twin && alsoShown(settings) ? as(`${LOOKING_PLACE_ID}${screen.lat.toFixed(3)},${screen.lon.toFixed(3)}`, screen) : null;
  const byScreen = alsoShown(settings) ? (looking ?? twin ?? current)?.id : undefined;
  return {
    places: [current, looking, ...saved].filter((p) => p != null),
    rules: byScreen && byScreen !== CURRENT_PLACE_ID ? rules.map((r) => (r.placeId === CURRENT_PLACE_ID && !r.fixed ? { ...r, placeId: byScreen } : r)) : [...rules],
  };
}

/** What goes with turning warnings on: whoever does so from now on has only their own place watched. Who had them on before there was one keeps the town on the screen too (components/alerts/notify-me `adoptPlace`). */
export const firstOn = (s: Pick<AlertSettings, "follow">): Partial<AlertSettings> => (s.follow === undefined ? { follow: false } : {});

/** One's own place as it's to be kept: null when nothing has to change. The first one after warnings were turned on, and the phone's own position as it moves. */
export function settled({ settings, shown, example }: Pick<Watched, "settings" | "shown" | "example">, now: number): MyPlace | null {
  const { home } = settings;
  if (example || !settings.enabled || !settings.watchCurrent) return null;
  const { name, lat, lon, country, source } = shown;
  if (home && (home.source !== "gps" || source !== "gps" || (home.lat === lat && home.lon === lon && home.name === name))) return null;
  return { name, lat, lon, ...(country && { country }), source, at: now, ...(home?.adopted && { adopted: true }) };
}
