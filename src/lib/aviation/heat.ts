/**
 * The big number near an airport: while rain or snow falls there, up to 20 km away, the forecast's temperature is moved by
 * what it was off at that airport when that reported, and the next hours by less and less of it. Counted at 26 places, 400
 * hours by lot of January, April, July and October 2024, against the place's own thermometer (National Blend, two hours
 * old): 0.76 °C off instead of 1.05, in every month less. In dry weather an airport was no better than the forecast, not
 * even one under 10 km away, so nothing is moved there: only up to two hours after the last rain or snow it was as good as
 * during it, and from then on less, until the sixth. That way the number doesn't jump back when the rain stops, either.
 */
import type { Forecast } from "../api/forecast-shape";
import { haversineKm, type LatLon } from "../geo";
import type { Translator } from "../i18n/core";
import { isIce as isIceCode, isSnow, isStorm } from "../day-chance";
import { todayIndex } from "../weather/day-view";
import { snowsNow } from "../snow";
import { convertDistanceKm, formatters, type UnitPrefs } from "../weather/units";
import { AHEAD_MS, airAt, atItsHeight, EITHER_C, fallingIn, FREEZES_C, isWetThere, type AirportNow } from "./now";

const HOUR = 3_600_000;
const HEAT_KM = 20;
/** As old as a report may be here: they come once an hour. Up to there it was still better than the forecast alone. */
const OLDEST_MS = 1.25 * HOUR;
/** So long after the last rain or snow all of it counts, and so long some of it. */
const [WHOLE_MS, SOME_MS] = [2 * HOUR, 6 * HOUR];
/** What is further from the forecast than this (°C) is taken for a broken thermometer. (5 °C and more apart in rain or snow, the airport was right in 91 of 100, 32 looks.) */
const MOST_C = 8;
/** What is left of the difference so many hours later; counted up to the sixth. */
const LEFT: readonly (readonly [number, number])[] = [[0, 1], [1, 0.6], [2, 0.5], [3, 0.4], [6, 0.3], [9, 0]];

export interface AirportHeat {
  airport: AirportNow;
  km: number;
  /** Its air at the place's height, °C. */
  air: number;
}

const wet = (a: AirportNow) => a.falls.split(" ").some((token) => isWetThere(fallingIn(token)));
/** When rain or snow last fell there by its reports; null when that isn't known. */
const lastWet = (a: AirportNow): number | null => (wet(a) ? a.at : (a.wetAt ?? null));

/** The nearest airport that can tell how warm it is here, when rain or snow falls there or did a while ago. */
export function heatNear(airports: readonly AirportNow[] | undefined, place: LatLon & { elevM?: number | null }, now: number): AirportHeat | null {
  const near = (airports ?? []).map((airport) => ({ airport, km: haversineKm(place, airport) })).filter(({ airport: a, km }) => km < HEAT_KM && a.tempC != null && now - a.at <= OLDEST_MS && a.at - now <= AHEAD_MS);
  const level = new Set(atItsHeight(near.map((r) => r.airport), place.elevM));
  const nearest = near.filter((r) => level.has(r.airport)).sort((a, b) => a.km - b.km)[0];
  return nearest && lastWet(nearest.airport) != null ? { ...nearest, air: airAt(nearest.airport, place.elevM)! } : null;
}

/** Between points on a line. */
function along(points: readonly (readonly [number, number])[], x: number): number {
  const i = points.findIndex(([at]) => x < at);
  if (i <= 0) return i ? points.at(-1)![1] : points[0]![1];
  const [[a, from], [b, to]] = [points[i - 1]!, points[i]!];
  return from + ((to - from) * (x - a)) / (b - a);
}

const vapour = (c: number) => Math.exp((17.625 * c) / (243.04 + c));
/** Whose it is; and where it was held to its word (`heldTo`), what the airport itself has: "30° at Burlington airport, 3 mi away." */
const says = ({ airport: { town, station, tempC }, km }: AirportHeat, held: boolean) => ({ t, units }: { t: Translator; units: UnitPrefs }) => {
  const v = { town: town ?? "", station: station ?? "", distance: `${Math.max(1, Math.round(convertDistanceKm(km, units.distance)))}\u00a0${units.distance}` };
  if (held) {
    const w = { ...v, temp: formatters(units).temp(tempC!) };
    return station ? t("{temp} at the weather station at {station}, {distance} away.", w) : town && station == null ? t("{temp} at {town} airport, {distance} away.", w) : t("{temp} at a weather station {distance} away.", w);
  }
  if (station) return t("Temperature by the weather station at {station}, {distance} away.", v);
  return town && station == null ? t("Temperature by {town} airport, {distance} away.", v) : t("Temperature by a weather station {distance} away.", v);
};

/** What an airport's snow counts at, at most (`EITHER_C`), and where rain begins to freeze (`FREEZES_C`): rain stays just above it, or its hours would count as ice (`iceEnd` in lib/weather/sentences). */
const holds = (code: number | null | undefined): [least: number, most: number] =>
  code == null || code < 51 || isStorm(code) ? [-Infinity, Infinity] : isIceCode(code) ? [-Infinity, FREEZES_C] : code === 68 || code === 69 || isSnow(code) ? [-Infinity, EITHER_C] : [FREEZES_C + 0.01, Infinity];
/**
 * How far a temperature may be moved beside its word, which was chosen by the forecast's own: rain not below 33 °F, snow not
 * above 37, freezing rain not above 33, or it read "30° / Light rain" without a word of ice, and "43° / Snow". Where the
 * forecast is past that line already, no further. It held 23 of 2,539 looks, and the number was as good as without.
 */
function heldTo(codes: readonly (number | null | undefined)[], was: number, by: number): number {
  const all = codes.map(holds);
  const [least, most] = [Math.max(...all.map(([x]) => x)), Math.min(...all.map(([, x]) => x))];
  return by < 0 ? Math.max(by, Math.min(0, least - was)) : Math.min(by, Math.max(0, most - was));
}

/** So long after, and up to so warm by what is left of the airport's difference (°C), an hour the forecast has as rain is snow too. */
const [SNOWS_ON_MS, SNOWS_ON_C] = [3 * HOUR, 1];
const AS_SNOW: Record<number, number> = { 51: 71, 53: 71, 55: 73, 61: 71, 63: 73, 65: 75, 80: 85, 81: 85, 82: 86 };
/**
 * The hours' codes while it snows here by this airport's word. Of such hours in which something fell it was snow in 84, 79
 * and 77 of 100 after one, two and three hours, rain in 15, 19 and 20 (three winters, 56 places); after six not surely more.
 */
function snowsOn(f: Forecast, now: number, { airport }: AirportHeat, moved: (k: number) => number): Forecast["hourly"]["code"] {
  const { time, code, temp } = f.hourly;
  if (!snowsNow(f) || !/(?:SN|SG)/.test(airport.falls)) return code;
  const on = code.map((c, k) => (c != null && AS_SNOW[c] && temp[k] != null && time[k]! * 1000 > now && time[k]! * 1000 <= now + SNOWS_ON_MS && moved(k) <= SNOWS_ON_C ? AS_SNOW[c]! : c));
  return on.some((c, k) => c !== code[k]) ? on : code;
}

/** The forecast with the airport's heat in it, for now and the hours after. Only NOAA's mix, which this was counted with. */
export function withHeat(f: Forecast, now: number, heat: AirportHeat | null): Forecast {
  const { temp } = f.current;
  const { time } = f.hourly;
  if (!heat || !f.mixed || temp == null || now - heat.airport.at > OLDEST_MS) return f;
  const at = heat.airport.at / 1000;
  const i = time.findIndex((s, k) => s <= at && at < (time[k + 1] ?? -Infinity));
  const [a, b] = [f.hourly.temp[i], f.hourly.temp[i + 1]];
  // What the forecast had when the airport reported: half an hour later both can be warmer.
  const then = a != null && b != null ? a + ((b - a) * (at - time[i]!)) / (time[i + 1]! - time[i]!) : temp;
  const since = now - lastWet(heat.airport)!;
  const all = (heat.air - then) * Math.min(1, Math.max(0, (SOME_MS - since) / (SOME_MS - WHOLE_MS)));
  // Freezing rain in the word holds it too while the 15 minutes have nothing.
  const off = heldTo([f.current.falls || isIceCode(f.current.code ?? 0) ? f.current.code : null], temp, all);
  if (Math.abs(heat.air - then) > MOST_C || !all) return f;

  const left = (k: number) => (time[k]! * 1000 > now ? all * along(LEFT, (time[k]! * 1000 - now) / HOUR) : 0);
  const code = snowsOn(f, now, heat, (k) => f.hourly.temp[k]! + left(k));
  // By what falls up to that time and from then on: the sentences read an hour's heat at its end.
  const by = time.map((_, k) => heldTo([code[k], code[Math.min(k + 1, time.length - 1)]], f.hourly.temp[k] ?? 0, left(k)));
  const moved = (s: Forecast["hourly"]["temp"]) => s.map((v, k) => (v == null ? v : v + by[k]!));
  const hours = moved(f.hourly.temp);
  // The day's figures hold what the number and its hours say.
  const d = todayIndex(f, now);
  const end = f.daily.time[d + 1] ?? Infinity;
  const ahead = [temp + off, ...hours.filter((v, k): v is number => v != null && by[k] !== 0 && time[k]! < end)];
  const cover = (s: Forecast["daily"]["tMin"], best: (...v: number[]) => number) => s.map((v, k) => (k === d && v != null ? best(v, ...ahead) : v));
  const { feelsLike, rh } = f.current;
  return {
    ...f,
    current: { ...f.current, temp: temp + off, feelsLike: feelsLike == null ? null : feelsLike + off, rh: rh == null ? null : Math.min(100, Math.round((rh * vapour(temp)) / vapour(temp + off))), heat: says(heat, off !== all), ...(code !== f.hourly.code && { snowsOn: true as const }) },
    hourly: { ...f.hourly, code, temp: hours, feelsLike: moved(f.hourly.feelsLike), dewPoint: f.hourly.dewPoint.map((v, k) => (v == null || hours[k] == null || !by[k] ? v : Math.min(v, hours[k]))) },
    daily: { ...f.daily, tMin: cover(f.daily.tMin, Math.min), tMax: cover(f.daily.tMax, Math.max) },
  };
}
