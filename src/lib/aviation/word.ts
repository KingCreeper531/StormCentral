/** What falls at the airport nearest to a place, as a weather code: a report beats the forecast's word for now. Its code loads only where something may fall (hooks/word-near). */
import type { StationNow } from "../canada-station";
import { isIce as isIceCode, isSnow, isStorm } from "../day-chance";
import type { LatLon } from "../geo";
import type { Translator } from "../i18n/core";
import type { Forecast } from "../api/forecast-shape";
import { fallsNow } from "../weather/now-word";
import { precipKind } from "../weather/rain-outlook";
import { convertDistanceKm, type UnitPrefs } from "../weather/units";
import { describeCode } from "../weather/wmo";
import { isIce, reportsNear, type AirportsNowResponse, type NearestReport } from "./now";
import type { WxGroup } from "./weather";

/** What an airport reports is told with its age, until its next hourly report is here (as `OLDEST_AGED_MS` in lib/aviation/now). */
const REPORT_MS = 75 * 60_000;
/** Thunder is heard about 10 miles away, and up to there it's time to go inside. */
const HEARD_KM = 16.1;
/** 33 °F: from here down rain can freeze where it lands. */
const FREEZES_C = 0.56;

export interface NowWord {
  /** WMO code; null when it only thunders somewhere further off. */
  code: number | null;
  /** When it was reported, epoch ms. */
  at: number;
  /** A thunderstorm too far off to be heard here. */
  thunder?: { town: string; km: number; deg: number };
}

/** What an airport nearby, or a Canadian station, reports while the forecast has nothing falling. */
export interface Reported {
  /** "Light snow", to be translated. */
  what: string;
  /** When it was reported, epoch ms. */
  at: number;
  /** So long it counts. */
  until: number;
  /** An airport's town; null when it isn't known. */
  town: string | null;
  /** The name of a Canadian station that is no airport. */
  station?: string;
  km: number;
  /** The other way around: something falls by the forecast, and nothing there. Then this stands in place of "now". */
  instead?: true;
  /** All of it as a sentence. It comes with the report, so that nobody loads the words without one. */
  say: (say: { t: Translator; units: UnitPrefs; now: number }) => string;
}

/** "Light snow at Harrisburg airport, 6 mi away, 18 min ago." */
const told = (r: Omit<Reported, "say" | "until">, text = "{what} at {town} airport, {distance} away, {n} min ago."): Reported => ({
  ...r,
  until: r.at + REPORT_MS,
  say({ t, units, now }) {
    const v = { what: t(r.what), town: r.town ?? "", station: r.station ?? "", distance: `${Math.max(1, Math.round(convertDistanceKm(r.km, units.distance)))}\u00a0${units.distance}`, n: Math.max(1, Math.round((now - r.at) / 60_000)) };
    if (r.station) return t("{what} at {station}, {distance} away, {n} min ago.", v);
    return r.town ? t(text, v) : t("{what} at an airport {distance} away, {n} min ago.", v);
  },
});

/** Not snow or ice where it's warm, nor rain where it freezes; thunder anywhere. */
const fits = (frozen: boolean, temp: number | null) => temp == null || precipKind(temp) !== (frozen ? "rain" : "snow");

/** The same of a Canadian station (lib/canada-station), under the same rules. */
export function stationNear(s: StationNow | null | undefined, now: number, temp: number | null): Reported | null {
  if (!s || now - s.at > REPORT_MS) return null;
  const { what, code, km, at, name } = s;
  if (!isStorm(code) && what !== "Hail" && !fits(code == null || isSnow(code) || isIceCode(code), temp)) return null;
  const town = /^(.+?)(?: (?:Int'l|International|Regional|Municipal))? Airport$/.exec(name)?.[1] ?? null;
  return told({ what, at, km, town, ...(!town && { station: name }) });
}

const DRY_MS = 3_600_000;
/** So near an airport with nothing falling counts against the forecast's rain. */
const DRY_KM = 30;
/**
 * The nearest airport, when nothing falls there nor at any other as near, for a forecast that has something falling: then it
 * was dry at the place in 54 to 77 of 100 hours, from 30 km on in 35 (research/now-word). So the page says "possible", and
 * who has nothing. Only of airports whose sensor would tell.
 */
export function dryNear(airports: AirportsNowResponse["airports"] | undefined, place: LatLon, now: number): NearestReport | null {
  const { nearest, falling } = reportsNear(airports, place, now);
  return nearest && !nearest.falls && nearest.km <= DRY_KM && nearest.airport.town && !falling.some((r) => r.km <= DRY_KM) ? nearest : null;
}
/** "Light snow possible now. Nothing was falling at Reno airport, 3 mi away, 36 min ago." */
const notThere = ({ airport: { town, at }, km }: NearestReport, code: number): Reported => {
  const { until, say } = told({ what: describeCode(code).label, at, town, km }, "{what} possible now. Nothing was falling at {town} airport, {distance} away, {n} min ago.");
  return { what: describeCode(code).label, at, town, km, until, say, instead: true };
};

/** The nearer of two reports. */
export const nearer = (a: Reported | null, b: Reported | null): Reported | null => (a && b ? (b.km < a.km ? b : a) : (a ?? b));

/** A Canadian station's word where the forecast has something falling too, as an airport's (`nowWord`). */
export const stationWord = (s: StationNow | null | undefined): NowWord | null => (s?.code != null && (!isStorm(s.code) || s.km <= HEARD_KM) ? { code: s.code, at: s.at } : null);

/** The code of what falls there, for all but thunder and hail; null for what the codes have no word for. */
function codeOf(falls: WxGroup): number | null {
  const kind = falls.phenomena.find((p) => p === "DZ" || p === "RA" || p === "SN" || p === "SG");
  if (!kind) return null;
  const step = falls.intensity === "light" ? 0 : falls.intensity === "heavy" ? 2 : 1;
  const codes = kind === "SG" ? [77, 77, 77] : kind === "SN" ? [71, 73, 75] : isIce(falls) ? (kind === "DZ" ? [56, 56, 57] : [66, 66, 67]) : kind === "DZ" ? [51, 53, 55] : [61, 63, 65];
  return codes[step]!;
}

/**
 * The nearest report of the last 75 minutes, up to 40 km away, of rain, snow, ice or thunder, whatever a nearer airport says: one
 * with nothing falling proves nothing for the place. Beside a dry forecast something fell at the place in 36 to 57 of 100
 * such hours, at 5 km as at 40, and in 1 to 3 where the airport was dry too (counted, research/now-word). So the page says
 * who reports it, not that it falls here, and nothing on it says "dry". Not snow or ice where it's warm (`temp`, °C), nor
 * rain where it freezes.
 */
export function reportedNear(airports: AirportsNowResponse["airports"] | undefined, place: LatLon, now: number, temp: number | null): Reported | null {
  for (const { airport, km, falls } of reportsNear(airports, place, now).falling) {
    const has = (p: string) => falls!.phenomena.includes(p);
    const [thunder, code] = [falls!.descriptor === "TS", codeOf(falls!)];
    const frozen = isIce(falls) || has("SN") || has("SG") || has("PL");
    if (!thunder && !has("UP") && !has("GR") && !fits(frozen, temp)) continue;
    const what = thunder ? describeCode(95).label : has("GR") ? "Hail" : has("PL") ? "Ice pellets" : code != null ? describeCode(code).label : has("UP") ? "Precipitation" : null;
    if (what) return told({ what, at: airport.at, town: airport.town, km });
  }
  return null;
}

/**
 * The nearest report of the last hour, up to 40 km away as in Radar's sentence; null when nothing falls there, or
 * something the codes have no word for. Freezing rain of the three nearest comes first, from within 10 miles, or where
 * it's cold enough for it here (`temp`, °C).
 */
export function nowWord(airports: AirportsNowResponse["airports"] | undefined, place: LatLon, now: number, temp: number | null): NowWord | null {
  const near = reportsNear(airports, place, now);
  const counts = (r: NearestReport | null) => (r && isIce(r.falls) && r.km > HEARD_KM && !(temp != null && temp <= FREEZES_C) ? null : r);
  const nearest = (near.ice && near.ice.minutes <= 60 ? counts(near.ice) : null) ?? counts(near.nearest);
  const falls = nearest?.falls;
  if (!falls) return null;
  const { town, at } = nearest.airport;
  const hail = falls.phenomena.includes("GR");
  if (falls.descriptor === "TS" || hail) return nearest.km <= HEARD_KM ? { code: hail ? 96 : 95, at } : town ? { code: null, at, thunder: { town, km: nearest.km, deg: nearest.deg } } : null;
  const code = codeOf(falls);
  return code == null ? null : { code, at };
}

/**
 * `named` (`withNowWord`), which is `f` or has its word for now, with what is reported nearby, if nothing falls by the
 * forecast. The hour we're in, which the chart calls "Now", has a cloud then, not a sun. In a module that only comes with an answer.
 */
export function withReported(named: Forecast, f: Forecast, now: number, reported: Reported | null | undefined, dry?: NearestReport | null): Forecast {
  const word = named.current.code;
  // Thunder and freezing rain are never talked away.
  if (dry && now - dry.airport.at <= DRY_MS && named.current.falls && word != null && word >= 51 && !isStorm(word) && !isIceCode(word)) return { ...named, current: { ...named.current, code: 3, falls: false, reported: notThere(dry, word) } };
  // The word of Environment Canada's own forecast is that station's: it's said whose.
  if (!reported || now > reported.until || (named.current.falls && f.source !== "eccc") || (named === f && fallsNow(f, now))) return named;
  const at = f.hourly.time.findIndex((t) => t * 1000 > now);
  const { code } = named.hourly;
  return { ...named, current: { ...named.current, reported }, hourly: { ...named.hourly, code: (code[at] ?? 3) < 3 ? code.map((c, i) => (i === at ? 3 : c)) : code } };
}
