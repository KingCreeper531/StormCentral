import { CLOSE_F, ENOUGH, type AirportRecord, type ForecastRecord } from "@/lib/forecast-record";
import type { Translator } from "@/lib/i18n/core";
import type { TempUnit } from "@/lib/weather/units";

/** "December 26" */
export const dayText = (day: string, t: Translator) => new Intl.DateTimeFormat(t.locale, { month: "long", day: "numeric", timeZone: "UTC" }).format(Date.parse(`${day}T12:00:00Z`));

/** Within 3 °F, said in the person's degrees: 3 °F are 1.7 °C, so "within 2°" is true of every one. */
export const closeText = (unit: TempUnit) => (unit === "F" ? CLOSE_F : 2);

export const percent = (part: number, n: number) => Math.round((100 * part) / n);

/** The nearest airport with enough days counted. */
export const nearest = (r: Pick<ForecastRecord, "near">): AirportRecord | undefined => r.near.find((a) => (a.leads[0]?.n ?? 0) >= ENOUGH);

/** The line under the forecast's source; null before anything was saved. */
export function recordLine(r: ForecastRecord, t: Translator, unit: TempUnit): string | null {
  if (!r.since) return null;
  const lead = nearest(r)?.leads[0];
  const d = closeText(unit);
  if (lead)
    return lead.n === 30
      ? t("Tomorrow's high was within {d}° on {k} of the last 30 days near you", { d, k: lead.ours.high })
      : t("Tomorrow's high was within {d}° on {k} of {n} counted days near you", { d, k: lead.ours.high, n: lead.n });
  const all = r.country[0];
  if (all && all.n > 0 && r.days >= ENOUGH) return t("Tomorrow's high was within {d}° in {p}% of our forecasts across the country", { d, p: percent(all.ours.high, all.n) });
  return t("We've been counting how close the forecast was since {day}", { day: dayText(r.since, t) });
}
