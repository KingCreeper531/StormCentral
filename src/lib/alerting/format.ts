/**
 * Formatting for notification text. Deliberately free of Intl and the DOM:
 * it also runs in the Android background runner, whose JavaScript engine
 * provides neither.
 */
import type { TempUnit, WindUnit } from "../weather/units";
import type { LatLon } from "../geo";
import { midnightWords } from "../midnight";
import { zoneInUS } from "../us-clocks";
import { clockInZone } from "../us-hours";

const pad = (n: number) => (n < 10 ? `0${n}` : String(n));

/** "3 PM" / "3:30 PM", in Spanish "3 p. m.", on a 24-hour clock "15:00". */
function clockText(h: number, m: number, lang: "en" | "es", h24: boolean): string {
  if (h24) return `${pad(h)}:${pad(m)}`;
  const ampm = lang === "es" ? (h < 12 ? "a. m." : "p. m.") : h < 12 ? "AM" : "PM";
  return `${h % 12 === 0 ? 12 : h % 12}${m ? `:${pad(m)}` : ""} ${ampm}`;
}

/** The clock for an epoch time at a fixed UTC offset (seconds). */
export function clockAt(epochMs: number, utcOffsetSec: number, lang: "en" | "es" = "en", h24 = false): string {
  const d = new Date(epochMs + utcOffsetSec * 1000);
  return clockText(d.getUTCHours(), d.getUTCMinutes(), lang, h24);
}

/** The device's UTC offset (seconds) at an instant. */
export const deviceOffsetSec = (epochMs: number) => -new Date(epochMs).getTimezoneOffset() * 60;

/** Calendar day ("2026-10-07") of an epoch time at a fixed UTC offset. */
export function dayKeyAt(epochMs: number, utcOffsetSec: number): string {
  const d = new Date(epochMs + utcOffsetSec * 1000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** What a clock shows at an instant: its offset from UTC (seconds), and what to call it where that isn't what this device's shows, else "". */
export type Clock = (epochMs: number, lang: "en" | "es" | "fr") => { off: number; name: string };

/**
 * The clock of a place in the US. Not the one its warnings are written by: that is their office's, an hour off for
 * Panama City, Dothan or Phenix City. Near the border of two zones where it lies doesn't tell, and it's this device's.
 */
export function clockOf(place: LatLon): Clock {
  const zone = zoneInUS(place);
  return (ms) => {
    const own = deviceOffsetSec(ms);
    if (!zone) return { off: own, name: "" };
    const { off, letters } = clockInZone(zone, ms);
    // Also in the hour that comes twice when summer time ends, as the page does (weather/view).
    const twice = clockInZone(zone, ms - 3_600_000).off > off || clockInZone(zone, ms + 3_600_000).off < off;
    return { off, name: off !== own || twice ? letters : "" };
  };
}

const LOCAL_TIME = { en: "local time", es: "hora local", fr: "heure locale" } as const;
/** A clock that is known by its offset alone, which has no name. */
export const clockWith =
  (off: number): Clock =>
  (ms, lang) => ({ off, name: off !== deviceOffsetSec(ms) ? LOCAL_TIME[lang] : "" });
/** The one a time is written by ("2026-10-07T15:12:00-05:00"): Canada's are in the place's own. This device's for one without. */
export function clockFromIso(iso: string): Clock {
  const m = /([+-])(\d{2}):?(\d{2})$/.exec(iso);
  return m ? clockWith((m[1] === "-" ? -1 : 1) * (Number(m[2]) * 3600 + Number(m[3]) * 60)) : (ms) => ({ off: deviceOffsetSec(ms), name: "" });
}
/**
 * The clock of any place there is a forecast for or a storm on its way to: by where it lies, once it's sure to be in the
 * US, else by the forecast's offset, else this device's (mostly "My location", whose country isn't said).
 */
export const clockAround = (place: LatLon & { country?: string }, off?: number): Clock => (place.country === "US" && zoneInUS(place) ? clockOf(place) : off == null ? clockFromIso("") : clockWith(off));
const named = (text: string, name: string) => (name ? `${text} ${name}` : text);
/** "3:12 PM" (Spanish: "3:12 p. m.", 24-hour: "15:12"), by another clock than this device's "3:12 PM CST". */
export function clockBy(clock: Clock, epochMs: number, lang: "en" | "es" = "en", h24 = false): string {
  const { off, name } = clock(epochMs, lang);
  return named(clockAt(epochMs, off, lang, h24), name);
}

const WEEKDAYS = { en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], es: ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"] } as const;
export const LONG_DAYS = {
  en: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
  es: ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"],
} as const;
const MONTHS = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  es: ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"],
} as const;

/**
 * When something ends, to go after "until": `clockBy`, and the day too
 * when that isn't today there ("Wed 12 PM", or "Jan 4 12 PM" from a
 * week away on). In Spanish with its article, "las 12 p. m.",
 * "el mié a las 12 p. m.". The page's own version is untilIn (weather/view).
 */
export function untilBy(clock: Clock, ms: number, now: number, lang: "en" | "es" = "en", h24 = false): string {
  const { off } = clock(ms, lang);
  const time = clockBy(clock, ms, lang, h24);
  const d = new Date(ms + off * 1000);
  const day =
    dayKeyAt(ms, off) === dayKeyAt(now, clock(now, lang).off)
      ? null
      : Math.abs(ms - now) < 6 * 86_400_000
        ? WEEKDAYS[lang][d.getUTCDay()]!
        : lang === "es"
          ? `${d.getUTCDate()} ${MONTHS.es[d.getUTCMonth()]}`
          : `${MONTHS.en[d.getUTCMonth()]} ${d.getUTCDate()}`;
  if (lang === "es") {
    const at = `${/^0?1\D/.test(time) ? "la" : "las"} ${time}`;
    // "Hasta el mar" is as far as the sea.
    return day ? `el ${day === "mar" ? "martes" : day} a ${at}` : at;
  }
  return day ? `${day} ${time}` : time;
}

/**
 * `untilBy` for the end of a warning, which is often midnight: "midnight tonight", "midnight Friday" (lib/midnight).
 * `from`: when it begins, if that's still ahead.
 */
export function endBy(clock: Clock, ms: number, now: number, lang: "en" | "es" = "en", h24 = false, from = now): string {
  const { off, name } = clock(ms, lang);
  if ((ms / 1000 + off) % 86_400 >= 60) return untilBy(clock, ms, from, lang, h24);
  const eve = ms - 1;
  const on = dayKeyAt(eve, off);
  const d = new Date(eve + off * 1000);
  const day = on === dayKeyAt(now, clock(now, lang).off) ? "today" : on === dayKeyAt(from, clock(from, lang).off) ? null : Math.abs(eve - from) < 6 * 86_400_000 ? LONG_DAYS[lang][d.getUTCDay()]! : lang === "es" ? `${d.getUTCDate()} ${MONTHS.es[d.getUTCMonth()]}` : `${MONTHS.en[d.getUTCMonth()]} ${d.getUTCDate()}`;
  return named(midnightWords(day, lang), name);
}

export function formatTemp(c: number, unit: TempUnit): string {
  return unit === "F" ? `${Math.round((c * 9) / 5 + 32)}°F` : `${Math.round(c)}°C`;
}

export function convertWindMs(ms: number, unit: WindUnit): number {
  return unit === "mph" ? ms * 2.236936 : unit === "kmh" ? ms * 3.6 : unit === "kn" ? ms * 1.943844 : ms;
}

export function windToMs(v: number, unit: WindUnit): number {
  return v / convertWindMs(1, unit);
}

export const WIND_LABEL: Record<WindUnit, string> = { mph: "mph", kmh: "km/h", ms: "m/s", kn: "kt" };

export function formatWind(ms: number, unit: WindUnit): string {
  return `${Math.round(convertWindMs(ms, unit))} ${WIND_LABEL[unit]}`;
}

/** Stable positive 31-bit id for a string (notification ids must be int32). */
export function hashId(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 1) || 1;
}
