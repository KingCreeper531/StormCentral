import type { WeatherAlert } from "@/lib/api/types";
import type { Translator } from "@/lib/i18n/core";
import { alertRow, placeInSentence, type Speaking } from "@/lib/opening";
import { followedBy } from "@/lib/warned-hours";

/** An alert with its times. */
const timed = (a: WeatherAlert, say: Speaking) => {
  const { name, until } = alertRow(a, say);
  // Canada's may be for a part of the water off the town.
  const part = a.source === "eccc" && a.atSea && a.areaDesc;
  return [name, part && `(${part})`, until].filter(Boolean).join(" ");
};

/** The same with what takes over when a warning ends: by its own end somebody would go out into the next. `all`: from the same list. */
export function lasting(a: WeatherAlert, all: readonly WeatherAlert[], say: Speaking): string {
  const next = followedBy(all, a, say.now);
  if (!next) return timed(a, say);
  if (next.event === a.event) return timed({ ...a, ends: next.ends, expires: next.expires }, say);
  return say.t("{warning}, then {next}", { warning: timed(a, say), next: timed(next, say) });
}

/** Whose it is: the water's off the town, or that behind it. */
export function ofWater(warning: string, place: string, farther: boolean, t: Translator): string {
  const name = placeInSentence(place);
  if (farther) return name ? t("Farther out off {place}, {warning}", { place: name, warning }) : t("Farther out on the water, {warning}", { warning });
  return name ? t("On the water off {place}, {warning}", { place: name, warning }) : t("On the water near you, {warning}", { warning });
}
