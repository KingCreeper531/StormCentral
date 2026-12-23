/** The info checker's result in words: one short label, and the reasons behind it (lib/report-check has the rules). */
import { compassWord } from "./alerting/extras";
import type { StormReportKind } from "./feeds/storm-reports";
import { eventName } from "./i18n/nws-events";
import type { Translator } from "./i18n/core";
import { basisOf, type CheckBasis, type CheckReason, type ReportCheck } from "./report-check";
import { atSide } from "./weather/say-time";
import { convertDistanceKm, formatters, type UnitPrefs } from "./weather/units";

const FITS: Record<CheckBasis, string> = {
  official: "Matches an NWS report",
  radar: "Matches radar",
  warning: "Matches a warning",
  lightning: "Matches lightning data",
  station: "Matches a weather station",
  people: "Others report it too",
};

/** The label in English, for t(). */
export function checkLabel(check: ReportCheck): string {
  if (check.level === "misfit") return check.reasons.some((r) => r.kind === "warm") ? "Doesn't fit the temperature" : "Doesn't fit the radar";
  const basis = basisOf(check);
  return basis ? FITS[basis] : "Not confirmed yet";
}

const OFFICIAL: Record<StormReportKind, string> = {
  tornado: "Tornado",
  funnel: "Funnel cloud",
  hail: "Hail",
  wind: "Strong wind",
  "wind-damage": "Wind damage",
  flood: "Flooding",
  rain: "Heavy rain",
  snow: "Snow",
  other: "Storm",
};

/** What was found, one line each, for whoever wants to know. */
export function checkReasons(check: ReportCheck, t: Translator, units: UnitPrefs): string[] {
  const fmt = formatters(units);
  // Whole numbers: radar places a storm to about a mile, and reports are rounded to one.
  const away = (km: number) => `${Math.max(1, Math.round(convertDistanceKm(km, units.distance)))}\u00a0${units.distance}`;
  const clock = (at: number) => new Date(at).toLocaleTimeString(t.locale, { hour: "numeric", minute: "2-digit" });
  const spot = (what: string, r: { km: number; deg: number; at: number }) =>
    r.km < 1.6
      ? t("{what} right here at {time}", { what, time: clock(r.at) })
      : t("{what} {distance} {side} at {time}", { what, distance: away(r.km), side: atSide(t(compassWord(r.deg)), t), time: clock(r.at) });
  // A storm between two scans: where it was then goes by its motion.
  const pass = (what: string, r: { km: number; deg: number; at: number }) =>
    r.km < 1.6
      ? t("{what} right here about {time}", { what, time: clock(r.at) })
      : t("{what} {distance} {side} about {time}", { what, distance: away(r.km), side: atSide(t(compassWord(r.deg)), t), time: clock(r.at) });
  const line = (r: CheckReason): string => {
    switch (r.kind) {
      case "rotation":
        return pass(t("Rotation on radar"), r);
      case "hail":
        return pass(r.inches ? t("Hail up to {size} on radar", { size: fmt.precip(r.inches * 25.4) }) : t("Hail on radar"), r);
      case "storm":
        return pass(t("Strong storm on radar"), r);
      case "rain":
        return spot(t("Heavy rain on radar"), r);
      case "echo":
        return spot(t("Snow on radar"), r);
      case "official":
        return spot(t("NWS report: {what}", { what: t(OFFICIAL[r.type] ?? "Storm") }), r);
      case "warning":
        return r.km > 0
          ? t("{distance} from the edge of a warning: {event}", { distance: away(r.km), event: eventName(t.lang, r.event) })
          : t("Inside a warning: {event}", { event: eventName(t.lang, r.event) });
      case "lightning":
        return t("Lightning detected {distance} away", { distance: away(r.km) });
      case "cold":
        return t("{temp} at a weather station {distance} away", { temp: fmt.temp(r.tempC), distance: away(r.km) });
      case "warm":
        return t("{temp} at the coolest weather station around, {distance} away", { temp: fmt.temp(r.tempC), distance: away(r.km) });
      case "snowfall":
        return t("A weather station {distance} away reports snow or ice", { distance: away(r.km) });
      case "gust":
        return t("Gust of {speed} at a weather station {distance} away", { speed: fmt.wind(r.gustMs), distance: away(r.km) });
      case "people":
        return t("{n} other spotters within {distance} report the same", { n: r.n, distance: away(r.km) });
      case "no-storm":
        return t("No storm on radar within {distance}, then or in the two hours before", { distance: away(r.km) });
      case "earlier":
        return t("It says it was earlier, so that isn't held against it");
      case "far-radar":
        return t("The nearest radar we can compare with is {distance} away, too far to see it", { distance: away(r.km) });
      case "no-radar":
        return t("We can't compare reports here with radar yet");
      case "no-data":
        return t("There's no recent data here to compare it with");
      case "not-seen":
        return t("Nothing on radar shows it so far. Radar misses small and low things.");
      case "no-snow":
        return t("The weather stations around don't show snow so far. They can be far away or lower down.");
      case "cleared":
        return r.by === "moderator" ? t("A moderator let it through") : t("A person confirmed it");
    }
  };
  const lines = check.reasons.map(line).filter(Boolean);
  if (check.level === "misfit")
    lines.push(
      check.reasons[0]?.kind === "warm" ? t("Weather stations can be wrong. If you see it too, confirm it.") : t("Radar can be wrong. If you see it too, confirm it."),
    );
  return lines;
}
