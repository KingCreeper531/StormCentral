import { withClock } from "@/lib/clock";
import { dateFormat } from "@/lib/intl";
import type { Translator } from "@/lib/i18n/core";
import type { PastTornado } from "@/lib/past-tornadoes/format";
import { KNOWN } from "@/lib/past-tornadoes/known";
import { zoneOf } from "@/lib/past-tornadoes/view";
import { US_STATES } from "@/lib/us-states";
import { formatters } from "@/lib/weather/units";

const KM = 1.609344;

/** "Moore, Oklahoma" for a well-known one, else the town it began near. */
export function tornadoName(x: PastTornado, t: Translator): string {
  const known = KNOWN.find((k) => k.id === x.i)?.name;
  return known ?? t("near {place}", { place: [x.n, US_STATES[x.g]].filter(Boolean).join(", ") });
}

export const ratingName = (x: { r: number }, t: Translator) => (x.r < 0 ? t("couldn't be rated") : `EF${x.r}`);

export function tornadoWords(x: PastTornado, t: Translator, units: Parameters<typeof formatters>[0]) {
  const show = formatters(units);
  const metric = units.distance === "km";
  const zone = zoneOf(x);
  const width = (yards: number) => (metric ? `${Math.round(yards * 0.9144).toLocaleString(t.locale)}\u00a0m` : t.plural(yards, "{n} yard", "{n} yards", { n: yards.toLocaleString(t.locale) }));
  return {
    width,
    length: show.distanceKm(x.l * KM),
    date: dateFormat(t.locale, { timeZone: zone, dateStyle: "long" }).format(x.d[0] * 60_000),
    clock: (minute: number) => dateFormat(t.locale, withClock({ timeZone: zone, hour: "numeric", minute: "2-digit" })).format(minute * 60_000),
    zone: dateFormat(t.locale, { timeZone: zone, timeZoneName: "short" }).formatToParts(x.d[0] * 60_000).find((p) => p.type === "timeZoneName")?.value ?? "",
    minutes: (n: number) => t.plural(n, "{n} minute", "{n} minutes"),
    wind: (mph: number) => show.wind(mph * 0.44704),
  };
}
