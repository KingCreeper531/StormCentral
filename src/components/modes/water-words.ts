import type { WeatherAlert } from "@/lib/api/types";
import type { Translator } from "@/lib/i18n/core";
import { alertRow, placeInSentence, type Speaking } from "@/lib/opening";
import { against, followedBy, goesOnUntil, takesOver } from "@/lib/warned-hours";

/** An alert with its times. */
const timed = (a: WeatherAlert, say: Speaking) => {
  const { name, until } = alertRow(a, say);
  // Canada's may be for a part of the water off the town.
  const part = a.source === "eccc" && a.atSea && a.areaDesc;
  return [name, part && `(${part})`, until].filter(Boolean).join(" ");
};

/** The same with all that takes over when it ends, up to the last end: by its own somebody would go out into the next. `all`: from the same list. */
export function lasting(a: WeatherAlert, all: readonly WeatherAlert[], say: Speaking): string {
  // Beside an advisory or a watch the warning still to come has a line of its own.
  if (against(a, true) !== "stop") return timed(a, say);
  const row = [a];
  for (let last = a, next: WeatherAlert | undefined; (next = followedBy(all, last, say.now)); last = next) {
    // One kind without a break is one warning. Without an end it's said by itself, or the end that is known would be lost.
    if (next.event === last.event && takesOver(last, next) && goesOnUntil(next) < Infinity) row.push({ ...row.pop()!, ends: next.ends, expires: next.expires });
    else row.push(next);
  }
  return row.map((x, i) => (i && goesOnUntil(x) === Infinity ? say.t("{warning}, no end given", { warning: timed(x, say) }) : timed(x, say))).reduce((warning, next) => say.t("{warning}, then {next}", { warning, next }));
}

/** Whose it is: the water's off the town, or that behind it. */
export function ofWater(warning: string, place: string, farther: boolean, t: Translator): string {
  const name = placeInSentence(place);
  if (farther) return name ? t("Farther out off {place}, {warning}", { place: name, warning }) : t("Farther out on the water, {warning}", { warning });
  return name ? t("On the water off {place}, {warning}", { place: name, warning }) : t("On the water near you, {warning}", { warning });
}
