/**
 * The one place somebody is warned for wherever they look: fixed when warnings are turned on (store/my-place-store),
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

/** What this device keeps of it (store/my-place-store). */
export interface Mine {
  home?: MyPlace;
  follow?: boolean;
}
/** Whether the town on the screen is watched beside one's own: for whom it was before there was one's own, or who switched it on. */
export const alsoShown = (s: Pick<AlertSettings, "watchCurrent">, { follow }: Mine) => s.watchCurrent && follow !== false;

export interface Watched {
  /** The place on the screen. */
  shown: Shown;
  /** It's the example, chosen by nobody (lib/first-visit). */
  example: boolean;
  /** The example's warnings are sent here: they were before it was called one. */
  exampleWatched: boolean;
  settings: AlertSettings;
  mine: Mine;
  saved: readonly SavedPlace[];
  rules: readonly AlertRule[];
}

const as = (id: string, { name, lat, lon, country }: Shown): SavedPlace => ({ id, name, lat, lon, ...(country && { country }) });

/** The places the checks get (WatchConfig), and the custom alerts, each with the place it goes by. */
export function placesFor({ shown, example, exampleWatched, settings, mine, saved, rules }: Watched): { places: SavedPlace[]; rules: AlertRule[] } {
  const { watchCurrent } = settings;
  const screen = example && !exampleWatched ? null : shown;
  const usual = rules.filter((r) => r.placeId === CURRENT_PLACE_ID);
  // Off, it's only there for custom alerts.
  const own = mine.home && (watchCurrent || usual.some((r) => r.fixed)) ? as(CURRENT_PLACE_ID, mine.home) : null;
  const current = own ?? (screen && (watchCurrent || usual.length) ? { ...as(CURRENT_PLACE_ID, screen), ...(example && { example }) } : null);
  // Not twice what is there already: one town, one notification.
  const twin = screen && [current, ...saved].find((p) => p && isSameSpot(p, screen));
  const warned = alsoShown(settings, mine);
  // Custom alerts from before go by the screen, as they did, unless only one's own place counts.
  const old = (warned || !watchCurrent) && usual.some((r) => !r.fixed);
  const looking = own && screen && !twin && (warned || old) ? { ...as(LOOKING_PLACE_ID, screen), ...(!warned && { rulesOnly: true as const }) } : null;
  const byScreen = old ? (looking ?? twin ?? current)?.id : undefined;
  return {
    // The town on the screen last: a warning that's told for one's own or a saved place isn't told for it as well (./watch `heardAlready`).
    places: [current, ...saved, looking].filter((p) => p != null),
    rules: byScreen && byScreen !== CURRENT_PLACE_ID ? rules.map((r) => (r.placeId === CURRENT_PLACE_ID && !r.fixed ? { ...r, placeId: byScreen } : r)) : [...rules],
  };
}

/**
 * One's own place as it's to be kept: null when nothing has to change. The first one after warnings were turned on, and the
 * phone's own position as it moves. A link's town is what somebody was sent to see: only `asked`, with it on the screen as
 * they turn warnings on, does it become their own.
 */
export function settled({ settings, mine: { home }, shown, example, silent }: Pick<Watched, "settings" | "mine" | "shown" | "example"> & { /** Nobody warns there (lib/abroad-words): as one's own it would leave them without any. */ silent?: boolean }, now: number, asked = false): MyPlace | null {
  if (example || silent || !settings.enabled || !settings.watchCurrent) return null;
  const { name, lat, lon, country, source } = shown;
  if (home ? home.source !== "gps" || source !== "gps" || (home.lat === lat && home.lon === lon && home.name === name) : source === "url" && !asked) return null;
  return { name, lat, lon, ...(country && { country }), source, at: now, ...(home?.adopted && { adopted: true }) };
}
