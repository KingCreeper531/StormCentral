import type { Forecast } from "../api/forecast-shape";
import { ICE_SAID, isIce, isStorm } from "../day-chance";
import { isHeavySnow } from "../day-code";
import { translator, type Lang } from "../i18n/core";
import { quietHeading } from "./sentences";
import { UNIT_PRESETS } from "./units";

/** From this hour of the place's clock on a briefing looks into the night, and has the page's own first sentence. */
export const NOON = 12;
/** From this one on nobody says "No rain expected" without knowing the night. */
export const EVENING = 17;

/** The hour of the place's clock. */
export const hourThere = (f: Pick<Forecast, "utcOffsetSeconds">, at: number) => new Date(at + f.utcOffsetSeconds * 1000).getUTCHours();

const HOUR = 3600;
/**
 * What the sentence leaves out and a briefing has always told: hail and heavy freezing rain up to the next morning, and of
 * today any thunder, ice and heavy snow, however unlikely. "Thunderstorms with hail possible."
 */
function besides(f: Forecast, i: number, said: string, lang: Lang): string {
  const t = translator(lang);
  const { time, code, precipProb } = f.hourly;
  const [hour, now] = [hourThere(f, time[i]! * 1000), time[i]!];
  const today = now + (24 - hour) * HOUR;
  const until = (end: number, is: (c: number, k: number) => boolean) => time.reduce((n, x, k) => n + +(x > now && x <= end && is(code[k] ?? 0, k)), 0);
  const iced = (k: number) => (precipProb[k] ?? 100) >= ICE_SAID;
  const morning = today + 9 * HOUR;
  const has = (word: string) => said.toLowerCase().includes(t(word).toLowerCase());
  const list: string[] = [];
  // Freezing drizzle is that ice.
  if (!has("Heavy freezing drizzle") && until(morning, (c, k) => (c === 57 || c === 67) && iced(k))) list.push(t("heavy freezing rain possible"));
  else if (!has("freezing rain") && !has("Freezing drizzle") && until(today, (c, k) => isIce(c) && iced(k))) list.push(t("freezing rain possible"));
  // Too unlikely to show for its hours, when there's much of it, or likely enough to.
  if (!has("heavy snow") && (until(today, isHeavySnow) || until(today, (_, k) => isHeavySnow(f.codes?.[k] ?? 0)) >= 3)) list.push(t("heavy snow possible"));
  if (until(morning, (c) => c > 95)) list.push(t("thunderstorms with hail possible"));
  else if (!has("thunderstorms") && until(today, isStorm)) list.push(t("thunderstorms possible"));
  const text = list.join(", ");
  return text && `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}

/**
 * The page's first sentence (`quietHeading`) for the full hour that begins at `f.hourly.time[i]`, by the forecast alone: what
 * the briefing says of rain, snow, ice, thunder and the sky. Without the word for now, an airport's report and the 15-minute
 * amounts, which are about one moment and not kept, and without the temperature, which the briefing has itself. "" where
 * nothing is left to say; null where it can't be told. `noDry`: a warning keeps it from promising dry weather.
 */
export function hourSentence(f: Forecast, i: number, lang: Lang, noDry: boolean): string | null {
  const time = f.hourly.time[i]!;
  // A chance of rain that nobody knows is told as that, not as dry weather.
  if (f.daily.precipProbMax[f.daily.time.findLastIndex((x) => x <= time)] == null) return null;
  const g: Forecast = { ...f, minutely15: null, current: { ...f.current, time, code: f.hourly.code[i + 1] ?? null, falls: false, reported: undefined, snowsOn: undefined, temp: f.hourly.temp[i] ?? null } as Forecast["current"] };
  try {
    const said = quietHeading(g, { t: translator(lang), units: UNIT_PRESETS.metric, now: time * 1000, noDry, noTemp: true }) ?? (noDry ? "" : null);
    return said == null ? null : `${said} ${besides(f, i, said, lang)}`.trim();
  } catch {
    return null; // The background script's clock doesn't know something the sentence asks of it.
  }
}
