/** The record's own page in words. */
import { type ForecastRecord, type Lead, type Measure } from "@/lib/forecast-record";
import type { Translator } from "@/lib/i18n/core";
import type { TempUnit } from "@/lib/weather/units";
import { percent, closeText } from "./record-text";

const WHO = {
  ours: ["We were closer {list} day ahead.", "We were closer {list} days ahead."],
  nws: ["The Weather Service was closer {list} day ahead.", "The Weather Service was closer {list} days ahead."],
  same: ["About the same {list} day ahead.", "About the same {list} days ahead."],
} as const;
/** Who was closer, how many days ahead: a sentence each, the same for us as for the other. */
export function closerText(by: Record<keyof typeof WHO, number[]>, t: Translator): string[] {
  const list = (days: number[]) => new Intl.ListFormat(t.locale).format(days.map(String));
  return (["ours", "nws", "same"] as const).flatMap((who) => (by[who].length ? [t(WHO[who][by[who].length === 1 && by[who][0] === 1 ? 0 : 1], { list: list(by[who]) })] : []));
}
/** Fewer forecasts than this that said about 30%, and how often it rained then says nothing yet. */
const ENOUGH_30 = 100;
/** "When we said about 30% for tomorrow, it rained 31 of 100 times." */
export const about30Text = ({ n, rained }: ForecastRecord["about30"], t: Translator): string | null =>
  n < ENOUGH_30 ? null : t("When we said a chance of about 30% for tomorrow, it rained {k} of 100 times ({n} forecasts). Right would be 30.", { k: percent(rained, n), n: n.toLocaleString(t.locale) });
/** What a share is of. */
export const shareText = (what: Measure, t: Translator, unit: TempUnit) =>
  what === "high" ? t("Highs within {d}°", { d: closeText(unit) }) : what === "low" ? t("Lows within {d}°", { d: closeText(unit) }) : t("Right about rain or no rain");
/** One row of the chart in words. */
export function rowText(l: Lead, i: number, what: Measure, t: Translator): string {
  const day = i === 0 ? t("Tomorrow") : t("{n} days ahead", { n: i + 1 });
  const vars = { day, us: percent(l.ours[what], l.n), n: l.n.toLocaleString(t.locale) };
  return l.nws ? t("{day}: we {us}%, the Weather Service {them}%, of {n} forecasts", { ...vars, them: percent(l.nws[what], l.n) }) : t("{day}: we {us}%, of {n} forecasts. The Weather Service's forecast rarely reaches that far.", vars);
}
