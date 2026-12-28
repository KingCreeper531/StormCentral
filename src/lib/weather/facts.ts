/** Wind, sun and air for the rest of the day, each in a short heading and a line of figures. Loaded with the four lines they're for (components/daily/quiet-facts), after the page's first screen. */
import type { AirQuality, Forecast } from "../api/open-meteo";
import type { Translator } from "../i18n/core";
import { usAqiCategory } from "../science/air";
import { hourSpan } from "./say-hours";
import { atHour } from "./say-time";
import { at, finite, HOUR, hourNow, lastMidnight, MAX_AGE_MS, nextMidnight, slots, type Say } from "./sentences";
import { formatters } from "./units";

/** A short heading and the figures under it. */
export interface FactLine {
  title: string;
  detail: string | null;
}

/** m/s: 20, 30 and 45 mph gusts; without gusts, 15, 25 and 40 mph of steady wind. */
const GUSTY = [8.9, 13.4, 20.1];
const STEADY = [6.7, 11.2, 17.9];
const WINDY = ["Light wind", "Breezy", "Windy", "Very windy"] as const;
const WIND_FROM = ["North wind", "Northeast wind", "East wind", "Southeast wind", "South wind", "Southwest wind", "West wind", "Northwest wind"] as const;

/** "Breezy until 6 PM / West wind, gusts to 28 mph": the strongest part of the rest of the day. */
export function windLine(f: Forecast, say: Say): FactLine | null {
  const { t, units, now } = say;
  const i0 = hourNow(f, now);
  if (i0 < 0) return null;
  const end = nextMidnight(f, now);
  const { gust10, wind10, dir10 } = f.hourly;
  // Gusts are the strongest of the hour before their time; steady wind is a reading at its time.
  const read = (gusts: boolean) => {
    const before = gusts ? HOUR : 0;
    const list = slots(f, at(f, i0) + before, end - HOUR + before);
    return list?.every((i) => finite((gusts ? gust10 : wind10)[i])) ? { list, before } : null;
  };
  const gusty = read(true);
  const { list, before } = gusty ?? read(false) ?? { list: [], before: 0 };
  if (!list.length) return null;
  const gusts = !!gusty;
  const speed = (i: number) => (gusts ? gust10[i]! : wind10[i]!);
  const level = (i: number) => {
    const by = (v: number, steps: readonly number[]) => steps.filter((s) => v >= s).length;
    return Math.max(by(speed(i), gusts ? GUSTY : STEADY), finite(wind10[i]) ? by(wind10[i]!, STEADY) : 0);
  };
  const levels = list.map(level);
  const most = Math.max(...levels);
  const strongest = Math.max(...list.map(speed));
  const peak = list.findIndex((i, k) => levels[k] === most && speed(i) === Math.max(...list.filter((_, j) => levels[j] === most).map(speed)));
  let [a, b] = [peak, peak];
  while (levels[a - 1] === most) a--;
  while (levels[b + 1] === most) b++;

  const tz = f.timezone;
  const what = t(WINDY[most]!);
  const from = at(f, list[a]!) - before;
  const until = at(f, list[b]!) - before + HOUR;
  let title: string;
  if (b === list.length - 1) title = a === 0 ? t("{what} for the rest of the day", { what }) : t("{what} from {time}", { what, time: atHour(tz, from, t) });
  else if (a === 0) title = t("{what} until {time}", { what, time: atHour(tz, until, t) });
  else title = `${what} ${hourSpan(tz, from, until, t, { from: true })}`;

  // The direction only when it holds through all of it.
  const run = list.slice(a, b + 1).map((i) => dir10[i]);
  const main = dir10[list[peak]!];
  const steady = finite(main) && run.every((d) => finite(d) && Math.abs(((d - main + 540) % 360) - 180) <= 45);
  const figure = formatters(units).wind(strongest);
  const side = steady ? t(WIND_FROM[Math.round(main / 45) % 8]!) : null;
  let detail: string;
  if (gusts) detail = side ? t("{wind}, gusts to {gust}", { wind: side, gust: figure }) : t("Gusts to {gust}", { gust: figure });
  else detail = side ? t("{wind}, up to {speed}", { wind: side, speed: figure }) : t("Up to {speed}", { speed: figure });
  return { title, detail };
}

function uvText(uv: number, t: Translator): string {
  const n = Math.round(uv);
  if (n >= 11) return t("UV {n}, extreme", { n });
  if (n >= 8) return t("UV {n}, very high", { n });
  if (n >= 6) return t("UV {n}, high", { n });
  return n >= 3 ? t("UV {n}, moderate", { n }) : t("UV {n}, low", { n });
}

/** "Strong sun noon to 3 PM / UV 8, very high" for what's left of the day; null after sunset, or without the figures. */
export function sunLine(f: Forecast, say: Say): FactLine | null {
  const { t, now } = say;
  const i0 = hourNow(f, now);
  const list = i0 < 0 ? null : slots(f, at(f, i0), nextMidnight(f, now));
  if (!list || !list.every((i) => finite(f.hourly.uv[i]))) return null;
  const uv = list.map((i) => Math.round(f.hourly.uv[i]!));
  const top = Math.max(...uv);
  if (top <= 0) return null;
  if (top < 6) {
    const morning = slots(f, lastMidnight(f, now), now);
    const today = morning?.every((i) => finite(f.hourly.uv[i]) && Math.round(f.hourly.uv[i]!) < 6);
    return { title: today ? t("No strong sun today") : t("No strong sun for the rest of the day"), detail: uvText(top, t) };
  }
  const peak = uv.indexOf(top);
  let [a, b] = [peak, peak];
  while (uv[a - 1]! >= 6) a--;
  while (uv[b + 1]! >= 6) b++;
  const what = t("Strong sun");
  const tz = f.timezone;
  if (b === list.length - 1) return null;
  const until = at(f, list[b + 1]!);
  const title = a === 0 ? t("{what} until {time}", { what, time: atHour(tz, until, t) }) : `${what} ${hourSpan(tz, at(f, list[a]!), until, t)}`;
  return { title, detail: uvText(top, t) };
}

/** "Air quality is good / US AQI 38", for this hour; null when it isn't known. */
export function airLine(air: AirQuality | null | undefined, { t, now }: Pick<Say, "t" | "now">): FactLine | null {
  const time = air?.hourly.time ?? [];
  const i = time.findIndex((x, k) => x * 1000 <= now && now < Math.min(time[k + 1] ?? Infinity, x + 3600) * 1000);
  const aqi = i < 0 ? null : air!.hourly.usAqi[i];
  if (!finite(aqi) || aqi < 0 || !(now - air!.fetchedAt <= MAX_AGE_MS)) return null;
  const n = Math.round(aqi);
  const titles = [
    t("Air quality is good"),
    t("Air quality is moderate"),
    t("Air quality is unhealthy for sensitive groups"),
    t("Air quality is unhealthy"),
    t("Air quality is very unhealthy"),
    t("Air quality is hazardous"),
  ];
  return { title: titles[usAqiCategory(n)!.level]!, detail: t("US AQI {n}", { n }) };
}
