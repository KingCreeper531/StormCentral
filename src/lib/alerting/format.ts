/**
 * Formatting for notification text. Deliberately free of Intl and the DOM:
 * it also runs in the Android background runner, whose JavaScript engine
 * provides neither.
 */
import type { TempUnit, WindUnit } from "../weather/units";
import { midnightWords } from "../midnight";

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

/**
 * Clock time from an ISO timestamp with its own offset ("2026-10-07T15:12:00-05:00"),
 * shown in that offset: NWS alert times carry the issuing office's local offset.
 * "3:12 PM" (Spanish: "3:12 p. m.", 24-hour: "15:12").
 */
export function clockFromIso(iso: string, lang: "en" | "es" = "en", h24 = false): string {
  const m = /T(\d{2}):(\d{2})/.exec(iso);
  const ms = Date.parse(iso);
  const off = /([+-])(\d{2}):?(\d{2})$/.exec(iso);
  if (m && off) return clockText(Number(m[1]), Number(m[2]), lang, h24);
  return Number.isFinite(ms) ? clockAt(ms, 0, lang, h24) + " UTC" : iso;
}

const WEEKDAYS = { en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], es: ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"] } as const;
const LONG_DAYS = {
  en: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
  es: ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"],
} as const;
const MONTHS = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  es: ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"],
} as const;

/**
 * When something ends, to go after "until": `clockFromIso`, and the day too
 * when that isn't today at the office ("Wed 12 PM", or "Jan 4 12 PM" from a
 * week away on). In Spanish with its article, "las 12 p. m.",
 * "el mié a las 12 p. m.". The page's own version is untilIn (weather/view).
 */
export function untilFromIso(iso: string, now: number, lang: "en" | "es" = "en", h24 = false): string {
  const clock = clockFromIso(iso, lang, h24);
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return clock;
  const off = /([+-])(\d{2}):?(\d{2})$/.exec(iso);
  const offsetSec = off ? (off[1] === "-" ? -1 : 1) * (Number(off[2]) * 3600 + Number(off[3]) * 60) : 0;
  const d = new Date(ms + offsetSec * 1000);
  const day =
    dayKeyAt(ms, offsetSec) === dayKeyAt(now, offsetSec)
      ? null
      : Math.abs(ms - now) < 6 * 86_400_000
        ? WEEKDAYS[lang][d.getUTCDay()]!
        : lang === "es"
          ? `${d.getUTCDate()} ${MONTHS.es[d.getUTCMonth()]}`
          : `${MONTHS.en[d.getUTCMonth()]} ${d.getUTCDate()}`;
  if (lang === "es") {
    const at = `${/^0?1\D/.test(clock) ? "la" : "las"} ${clock}`;
    return day ? `el ${day} a ${at}` : at;
  }
  return day ? `${day} ${clock}` : clock;
}

/**
 * `untilFromIso` for the end of a warning, which is often midnight: "midnight tonight", "midnight Friday" (lib/midnight).
 * `from`: when it begins, if that's still ahead.
 */
export function endFromIso(iso: string, now: number, lang: "en" | "es" = "en", h24 = false, from = now): string {
  const off = /T00:00(?::00)?(?:\.0+)?([+-])(\d{2}):?(\d{2})$/.exec(iso);
  if (!off) return untilFromIso(iso, from, lang, h24);
  const offsetSec = (off[1] === "-" ? -1 : 1) * (Number(off[2]) * 3600 + Number(off[3]) * 60);
  const eve = Date.parse(iso) - 1;
  const on = dayKeyAt(eve, offsetSec);
  const d = new Date(eve + offsetSec * 1000);
  const day = on === dayKeyAt(now, offsetSec) ? "today" : on === dayKeyAt(from, offsetSec) ? null : Math.abs(eve - from) < 6 * 86_400_000 ? LONG_DAYS[lang][d.getUTCDay()]! : lang === "es" ? `${d.getUTCDate()} ${MONTHS.es[d.getUTCMonth()]}` : `${MONTHS.en[d.getUTCMonth()]} ${d.getUTCDate()}`;
  return midnightWords(day, lang);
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
