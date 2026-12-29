/** What Android's home-screen widgets show: the page works it out in the app, the background runner while it's closed. */
import type { WidgetNote } from "../widget-note";
import type { Forecast } from "../api/open-meteo";
import { openEnded, startsAt } from "../alert-when";
import { begunFirst } from "../alert-when-line";
import type { WeatherAlert } from "../api/types";
import { translate, translator, type Lang } from "../i18n/core";
import { hasEnded } from "../alerts";
import { nameAlone } from "../i18n/name-alone";
import { dangerRank, urgency } from "../warning-advice";
import { describeCode } from "../weather/wmo";
import { fallsIn, hourCode } from "../weather/hour-row";
import { currentHourIndex } from "../weather/view";
import { todayIndex } from "../weather/day-view";
import { danger } from "../day-chance";
import { formatTemp } from "./format";
import { zoneInUS } from "../us-clocks";
import type { SavedPlace } from "./types";
import { eventOf } from "./told";

/** JSON the Android widget reads (see WeatherWidgetProvider.java). */
export interface WidgetSnapshot {
  place: { name: string; lat: number; lon: number };
  unit: "F" | "C";
  now: { tempC: number; code: number | null; text: string; hiC: number | null; loC: number | null; isDay: boolean; time: string; /** An airport's word or temperature is in it, as on the page, and good until then: until then no forecast replaces it (`keepAirport`). */ until?: string } | null;
  /** `from`: when it begins, for one sent ahead of time. `fast`: how far the phone's clock was ahead, in ms, if it was: the widget goes by that clock. `open`: until further notice, in place of `until`, and shown until then: a day after the list was last read, for a phone without a network. `vague`: `open` only because nobody can read its end, so none is said. `zone`: the place's, by where it lies; without one the phone's clock. `rank` and `id` (`numberOf`) tell it from another; `at`: when Android put it there, or the time of the list it's from, in ms by the phone's clock (WidgetWarning.java). */
  alert: { event: string; zone?: string; from?: string; until?: string; open?: string; vague?: true; fast?: number; urgency?: number; rank?: number; id?: string; at?: number } | null;
  /** When the place's list was last known in full (`at`, by the phone's clock; null for never), and whether the last answer wasn't (`unsure`): a widget without a warning says how old that is (WidgetDoubt.java). Null where nobody warns; left out while there's no answer yet. */
  warnings?: { at: string | null; unsure?: true } | null;
  /** Next days for the 5-day widget: the place's local date ("2026-10-07"). */
  days?: { date: string; code: number | null; hiC: number | null; loC: number | null }[];
  /** Next hours for the hourly widget, starting with the current hour (ISO instants). */
  hours?: { time: string; code: number | null; tempC: number }[];
  /** A one-line highlight widgets show when they have room ("Near-record high: 84°…"). */
  note?: WidgetNote | null;
  updated: string;
}

// More than the widgets show (5 days, 6 hours): the extra lets them keep a forecast when the
// next refresh is late (the phone dozing with the app closed) instead of running out.
const WIDGET_DAYS = 7;
const WIDGET_HOURS = 24;

function widgetForecast(f: Forecast, now: number): Pick<WidgetSnapshot, "days" | "hours"> {
  const days: NonNullable<WidgetSnapshot["days"]> = [];
  for (let i = todayIndex(f, now); i < f.daily.time.length && days.length < WIDGET_DAYS; i++) {
    // daily.time is the place's local midnight; shifted by the offset it's that date in UTC. Read at midday, so a
    // day after a daylight-saving change (another offset than today's) still lands on its own date.
    const date = new Date((f.daily.time[i]! + f.utcOffsetSeconds + 43_200) * 1000).toISOString().slice(0, 10);
    days.push({ date, code: f.daily.code[i] ?? null, hiC: f.daily.tMax[i] ?? null, loC: f.daily.tMin[i] ?? null });
  }
  const hours: NonNullable<WidgetSnapshot["hours"]> = [];
  for (let i = currentHourIndex(f, now); i < f.hourly.time.length && hours.length < WIDGET_HOURS; i++) {
    // The hour called "Now" has the number that stands above it.
    const tempC = (f.hourly.time[i]! * 1000 <= now ? f.current.temp : null) ?? f.hourly.temp[i];
    if (tempC == null) continue;
    hours.push({ time: new Date(f.hourly.time[i]! * 1000).toISOString(), code: hourCode(f, i, now) ?? null, tempC });
  }
  return { days, hours };
}

/** How long a widget goes on showing a warning without an end once nobody answers any more. */
const OPEN_SHOWN_MS = 24 * 3_600_000;

/** A warning's number without its year, or its message's id where it has none (WidgetWarning.number). */
const numberOf = (a: WeatherAlert) => eventOf(a, () => undefined).replace(/^\d{4}\.(?=[A-Z]{4}\.)/, "");

/** Until when the widget may show it. */
function widgetEnd(a: WeatherAlert, now: number) {
  const open = openEnded(a);
  if (!open && Number.isFinite(Date.parse(a.ends ?? a.expires))) return { until: a.ends ?? a.expires };
  return { open: new Date(now + OPEN_SHOWN_MS).toISOString(), ...(!open && { vague: true as const }) };
}

export function widgetSnapshot(
  place: SavedPlace,
  unit: "F" | "C",
  f: Forecast | null,
  alerts: WeatherAlert[] | null,
  now: number,
  note: WidgetNote | null = null,
  /** Language of the condition text (`now.text`) and the warning's name. */
  lang: Lang = "en",
  /** Until when `f` has an airport's word or temperature for now in it, epoch ms. */
  until: number | null = null,
): WidgetSnapshot {
  const top = (alerts ?? []).filter((a) => !hasEnded(a, now)).sort((a, b) => urgency(b) - urgency(a) || begunFirst(now)(a, b))[0];
  // By whose clock its times are said. Only the weather service's are sure to be for a place in the US.
  const zone = top && (top.source ?? "nws") === "nws" ? zoneInUS(place) : undefined;
  let current: WidgetSnapshot["now"] = null;
  if (f && f.current.temp != null) {
    const di = todayIndex(f, now);
    const code = f.current.code ?? f.hourly.code[fallsIn(f, currentHourIndex(f, now))] ?? null;
    current = {
      tempC: f.current.temp,
      code,
      text: translate(lang, code == null ? "No data" : describeCode(code).label),
      hiC: f.daily.tMax[di] ?? null,
      loC: f.daily.tMin[di] ?? null,
      isDay: (f.current.isDay ?? 1) === 1,
      time: new Date(f.current.time * 1000).toISOString(),
      ...(until != null && { until: new Date(until).toISOString() }),
    };
  }
  return {
    place: { name: place.name, lat: place.lat, lon: place.lon },
    unit,
    now: current,
    alert: top ? { event: nameAlone(top, translator(lang)), ...(zone && { zone }), ...(startsAt(top, now) != null && { from: top.onset }), ...widgetEnd(top, now), urgency: urgency(top), rank: dangerRank(top), id: numberOf(top) } : null,
    ...(f ? widgetForecast(f, now) : {}),
    note: note && Date.parse(note.until) > now ? note : null,
    updated: new Date(now).toISOString(),
  };
}

/**
 * A snapshot worked out by the right time (`now`), for a widget that has only the phone's clock (`own` at that moment):
 * how old it is, by that clock, and for the warning how far the clock is ahead, or one in effect would be gone. A clock
 * that is behind only shows it longer.
 */
export function forPhoneClock(s: WidgetSnapshot, now: number, own: number): WidgetSnapshot {
  const until = Date.parse(s.now?.until ?? "") + own - now;
  return { ...s, ...(until && { now: { ...s.now!, until: new Date(until).toISOString() } }), updated: new Date(own).toISOString(), alert: s.alert && own - now > 60_000 ? { ...s.alert, fast: own - now } : s.alert };
}

/** No airport's report is good for longer. One that says so was written by another clock. */
const AIRPORT_MS = 75 * 60_000;
/**
 * What it is now, for a widget: `was` for as long as its airport's word is good, not what a forecast alone says then, or
 * the widget had "Light rain, 38°" beside a page with "Light snow, 34°". Thunder and freezing rain come first, and by its
 * own newer word the page replaces it at once. StoredForecast.java has the same for its own refresh (widget-now.json).
 */
export function keepAirport<T extends NonNullable<WidgetSnapshot["now"]>>(was: T | null, next: T | null, own: number): T | null {
  const left = Date.parse(was?.until ?? "") - own;
  if (!was || !next || !(left > 0 && left <= AIRPORT_MS) || danger(next.code)) return next;
  const { tempC, code, text, time, until } = was;
  return { ...next, tempC, code, text, time, until, hiC: next.hiC == null ? null : Math.max(next.hiC, tempC), loC: next.loC == null ? null : Math.min(next.loC, tempC) };
}

/** How much graver one of the widget's is than another. `rank` is the older number, the only one that Android apps up to 0.11.1 know: both are written, and two are compared by one that both have. */
function aheadOf(a: WidgetSnapshot["alert"], b: WidgetSnapshot["alert"]): number {
  const by = (a && a.urgency == null) || (b && b.urgency == null) ? "rank" : "urgency";
  return (a?.[by] ?? -1) - (b?.[by] ?? -1);
}

/**
 * A background refresh whose forecast or warnings download failed keeps the
 * last ones it had for the same place, instead of blanking the widget ("No
 * data yet" until the app is opened). An expired warning is still dropped, by the phone's clock (`own`) as far as it's
 * known to be right. One that Android put there after this list was made (`listAt`, by the phone's clock; without it when
 * the list was last known) stays too, unless the list has a graver one: a message of our server can be quicker.
 */
export function keepLastGood(
  next: WidgetSnapshot,
  prev: WidgetSnapshot | null,
  got: { forecast: boolean; alerts: boolean; listAt?: number; /** From the open page, which has asked the airports itself. */ page?: true },
  own: number,
): WidgetSnapshot {
  if (!prev || Math.abs(prev.place.lat - next.place.lat) > 1e-4 || Math.abs(prev.place.lon - next.place.lon) > 1e-4) return next;
  let out = next;
  if (!got.forecast && prev.now) out = { ...out, now: prev.now, days: prev.days, hours: prev.hours, updated: prev.updated };
  const air = got.page ? out.now : keepAirport(prev.now, out.now, own);
  if (air !== out.now) out = { ...out, now: air };
  const { at = NaN } = prev.alert ?? {};
  const lead = aheadOf(prev.alert, next.alert);
  // Of a time still to come, the clock was wrong then.
  const newer = at <= own && at > (got.listAt ?? Date.parse(next.warnings?.at ?? "")) && lead >= 0;
  // A list that may lack some takes none away, unless it has the same one, lowered.
  const missing = !got.alerts && (!next.alert || (lead > 0 && next.alert.id !== prev.alert?.id));
  if ((newer || missing) && prev.alert && Date.parse(prev.alert.open ?? prev.alert.until ?? "") > own - (prev.alert.fast ?? 0)) out = { ...out, alert: prev.alert };
  // How long ago it was known, the new one can't say itself; without an answer yet it says nothing.
  if (prev.warnings !== undefined && (next.warnings === undefined || (next.warnings && !next.warnings.at))) out = { ...out, warnings: prev.warnings && { ...next.warnings, ...prev.warnings, ...(next.warnings?.unsure && { unsure: true }) } };
  return out;
}

/**
 * The background runner can't compute highlights (no climate or NWS text), so
 * it keeps the app's last one for the same place while it's still current.
 */
export function carryNote(prev: WidgetSnapshot | null, place: { lat: number; lon: number }, now: number): WidgetNote | null {
  const n = prev?.note;
  if (!n || !prev || Math.abs(prev.place.lat - place.lat) > 1e-4 || Math.abs(prev.place.lon - place.lon) > 1e-4) return null;
  return Date.parse(n.until) > now ? n : null;
}

/** One-line summary for logs and tests. */
export function describeSnapshot(s: WidgetSnapshot): string {
  return s.now ? `${s.place.name}: ${formatTemp(s.now.tempC, s.unit)}, ${s.now.text}` : `${s.place.name}: no data`;
}
