/**
 * What is watched, in one sentence: "Warnings come for Boston, MA and 2 saved places wherever you look, and for the town
 * on the screen." Made from the very list that the checks get (./my-place `placesFor`), so it can't say anything else, without
 * those where no notifications come. Pure.
 */
import type { Translator } from "../i18n/core";
import { NAMELESS } from "../nameless";
import { isSameSpot } from "../same-spot";
import { alsoShown, placesFor, type Watched } from "./my-place";
import { CURRENT_PLACE_ID, LOOKING_PLACE_ID, type SavedPlace } from "./types";
import { watchedPlaces } from "./watch";

export interface WarnedFor {
  /** Watched wherever they look, one's own first. */
  fixed: SavedPlace[];
  /** One's own is the first of them; the others are saved ones. */
  own: boolean;
  /** The town on the screen as well, whichever that is. */
  screen: boolean;
}

/** `silent`: whether no notifications come for a place, whatever is watched (components/alerts/notify-me `noneCome`). */
export function warnedFor(w: Omit<Watched, "rules">, silent: (p: { lat: number; lon: number }) => boolean = () => false): WarnedFor {
  const home = w.settings.watchCurrent ? w.mine.home : undefined;
  const watched = watchedPlaces({ settings: w.settings, places: placesFor({ ...w, rules: [] }).places });
  const fixed = watched.filter((p) => p.id !== LOOKING_PLACE_ID && (home || p.id !== CURRENT_PLACE_ID) && !silent(p));
  const isOwn = (p: SavedPlace) => !!home && (p.id === CURRENT_PLACE_ID || isSameSpot(p, home));
  return {
    fixed: [...fixed.filter(isOwn), ...fixed.filter((p) => !isOwn(p))],
    own: !!home && !silent(home),
    screen: !silent(w.shown) && (home ? alsoShown(w.settings, w.mine) : w.settings.watchCurrent && (!w.example || w.exampleWatched)),
  };
}

/** Up to two by their names, more by their number. */
export function warnedText({ fixed, own, screen }: WarnedFor, t: Translator): string | null {
  const name = (p: SavedPlace) => (p.name === NAMELESS ? t("My location") : p.name);
  const named = fixed.length <= 2 ? fixed : fixed.slice(0, own ? 1 : 0);
  const more = fixed.length - named.length;
  const places = new Intl.ListFormat(t.locale, { type: "conjunction" }).format([...named.map(name), ...(more ? [t("{n} saved places", { n: more })] : [])]);
  if (!fixed.length) return screen ? t("Warnings come for the town on the screen.") : null;
  return screen ? t("Warnings come for {places} wherever you look, and for the town on the screen.", { places }) : t("Warnings come for {places} wherever you look.", { places });
}
