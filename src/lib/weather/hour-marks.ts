/** What the big hour chart points out: the warmest hours ahead, and the next sunset or sunrise. */
import type { Forecast } from "../api/open-meteo";
import type { Translator } from "../i18n/core";
import { atHour } from "./say-time";
import { hourSpan } from "./say-hours";
import { convertTemp, type UnitPrefs } from "./units";
import { clockIn } from "./view";

const HOUR = 3_600_000;
/** Labels nearer to each other than this many hours would touch. */
const APART = 3.4;

export interface HourMark {
  id: "warmest" | "sun";
  /** Where on the hours of the chart, 0 the first: 12.1 is six minutes past the thirteenth. */
  at: number;
  /** °C there, on the curve. */
  temp: number;
  text: string;
}

const finite = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);

/** `idx`: the hours on the chart, in a row. A mark is left out when an hour it speaks for is unknown, or it would sit on another. */
export function hourMarks(f: Forecast, now: number, idx: readonly number[], { t, units }: { t: Translator; units: UnitPrefs }): HourMark[] {
  const at = (k: number) => f.hourly.time[idx[k]!]! * 1000;
  const temps = idx.map((i) => f.hourly.temp[i]);
  if (idx.length < 6 || !temps.every(finite)) return [];
  const shown = temps.map((v) => Math.round(convertTemp(v, units.temp)));
  const out: HourMark[] = [];

  // The rest of this day only: a warmer tomorrow afternoon isn't today's.
  const dayEnd = f.daily.time.map((d) => d * 1000).find((d) => d > now) ?? Infinity;
  const today = idx.map((_, k) => k).filter((k) => at(k) < dayEnd);
  const top = Math.max(...today.map((k) => shown[k]!));
  const first = today.find((k) => shown[k] === top);
  if (first != null && today.length >= 5) {
    let last = first;
    while (last + 1 < today.length && shown[last + 1] === top) last++;
    // The curve only has a warmest part when it comes down again after it, and "now" needs no pointer.
    if (first > 0 && last < idx.length - 1 && today.every((k) => (k >= first && k <= last) || shown[k]! < top) && last - first <= 5) {
      const text = last > first ? t("Warmest {span}", { span: hourSpan(f.timezone, at(first), at(last), t) }) : t("Warmest at {time}", { time: atHour(f.timezone, at(first), t) });
      const mid = (first + last) / 2;
      out.push({ id: "warmest", at: mid, temp: temps[Math.round(mid)]!, text });
    }
  }

  const end = at(idx.length - 1);
  const next = (list: readonly (number | null)[]) => list.filter(finite).map((s) => s * 1000).find((s) => s > at(0) && s > now && s < end);
  const set = next(f.daily.sunset);
  const rise = next(f.daily.sunrise);
  const sun = set != null && (rise == null || set < rise) ? { ms: set, key: "Sunset {time}" } : rise != null ? { ms: rise, key: "Sunrise {time}" } : null;
  if (sun) {
    const pos = (sun.ms - at(0)) / HOUR;
    const k = Math.floor(pos);
    if (k + 1 < temps.length && pos >= 1.2) {
      const temp = temps[k]! + (temps[k + 1]! - temps[k]!) * (pos - k);
      if (!out.length || Math.abs(out[0]!.at - pos) >= APART) out.push({ id: "sun", at: pos, temp, text: t(sun.key, { time: clockIn(f.timezone, sun.ms, t.locale) }) });
    }
  }
  return out.filter((m) => m.at >= 1.2 && m.at <= idx.length - 1.8);
}
