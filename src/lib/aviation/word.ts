/** What falls at the airport nearest to a place, as a weather code: a report beats the forecast's word for now. Its code loads only where something may fall (hooks/word-near). */
import type { StationNow } from "../canada-station";
import { isIce as isIceCode, isSnow, isStorm } from "../day-chance";
import { bearingDeg, haversineKm, type LatLon } from "../geo";
import type { Translator } from "../i18n/core";
import type { Forecast } from "../api/forecast-shape";
import { fallsNow, withNowWord } from "../weather/now-word";
import { fitsMix, precipKind } from "../weather/rain-outlook";
import { isSky, moreCloud, type SkyCode } from "../weather/sky";
import { convertDistanceKm, type UnitPrefs } from "../weather/units";
import { describeCode } from "../weather/wmo";
import { AHEAD_MS, airAt, atItsHeight, fallingIn, FREEZES_C, HEARD_KM, iceHere, isIce, isThunder, isWetThere, reportsNear, snowHere, type AirportNow, type AirportsNowResponse, type NearestReport } from "./now";
import type { WxGroup } from "./weather";

/** So long nothing on the page says "dry" beside a report of rain or snow: until the airport's next hourly one is here (as `OLDEST_AGED_MS` in lib/aviation/now). */
const REPORT_MS = 75 * 60_000;
/** So long an airport's report is its word for now. */
const OLDEST_MS = 3_600_000;

export interface NowWord {
  /** WMO code; null when it only thunders somewhere further off. */
  code: number | null;
  /** When it was reported, epoch ms. */
  at: number;
  /** A thunderstorm too far off to be heard here, one without rain, or with freezing rain, which has the word. */
  thunder?: { town: string; km: number; deg: number };
  /** It's snow, also mixed with rain, and the forecast too warm for it: whether it's the place's all the same (`snowHere`). */
  snow?: "snow" | "either";
  /** Freezing rain so near, and cold enough by the airport's own air: it counts however warm the forecast. */
  ice?: true;
  /** How far away. */
  km?: number;
  /** Its rain may freeze: its own air has 33 °F or less or isn't known, or it's so cold here. */
  freezes?: true;
}

/** What an airport nearby, or a Canadian station, reports while the forecast has nothing falling. */
export interface Reported {
  /** "Light snow", to be translated. */
  what: string;
  /** When it was reported, epoch ms. */
  at: number;
  /** The other way around: something falls by the forecast (this code), and nothing there. Then this stands in place of "now"; what has no room to say why keeps the forecast's word. */
  instead?: number;
  /** So long it counts: nothing says that it's dry here. */
  until: number;
  /** So long the sentence names it; 0 when it never does, and only keeps the page from saying "dry". */
  named: number;
  /** An airport's town; null when it isn't known. */
  town: string | null;
  /** Where a station stands that is no airport; "" when it has no name to give. */
  station?: string;
  km: number;
  /** Thunder, hail or freezing rain: beside it no amount of the forecast's is named. */
  grave?: boolean;
  /** From so near that no sentence says when the rain to come begins: before that would be a promise of dry hours. */
  near?: boolean;
  /** In place of a dry sky's word where no sentence stands beside it, as under a storm that leads: "Probably light rain". Nothing where the sky's word may stand. */
  alone?: (say: { t: Translator; now: number }) => string | null;
  /** What that names, as a code: the temperature beside it is held to it (lib/held-to), as to a word that says "now". */
  likely?: (now: number) => number | null;
  /** What falls there, as a code, where the codes have a word for it. */
  code?: number;
  /** The same, where the hour called "Now" has something milder falling, and the sentence names this: then its picture is this one's (lib/weather/hour-row). */
  icon?: number;
  /** All of it as a sentence. It comes with the report, so that nobody loads the words without one. */
  say: (say: { t: Translator; units: UnitPrefs; now: number }) => string;
}

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
/** So sure a word alone is: "Probably" for what falls in 50 to 75 of 100 cases, as Radar's (lib/radar/reading-words). */
interface Likely {
  what: string;
  code?: number;
  sure: "" | "Probably" | "Maybe";
}
/** The word alone, and what holds the temperature, by what is likely at a time. */
export const standsAlone = (at: (now: number) => Likely | null): Required<Pick<Reported, "alone" | "likely">> => ({
  alone({ t, now }) {
    const x = at(now);
    if (!x?.sure) return x && t(x.what);
    const what = { what: lower(t(x.what)) };
    return x.sure === "Maybe" ? t("Maybe {what}", what) : t("Probably {what}", what);
  },
  likely: (now) => at(now)?.code ?? null,
});
/** Freezing rain or thunder that the forecast has for this very hour: a milder word never stands alone in its place. */
export const graveHour = (code: number | null | undefined): Likely | null => (code != null && (isIceCode(code) || isStorm(code)) ? { what: describeCode(code).label, code, sure: "Maybe" } : null);
/** What the sentences are filled with. */
const facts = (r: Pick<Reported, "what" | "at" | "town" | "station" | "km">, { t, units, now }: Parameters<Reported["say"]>[0]) => ({ what: t(r.what), town: r.town ?? "", station: r.station ?? "", distance: `${Math.max(1, Math.round(convertDistanceKm(r.km, units.distance)))}\u00a0${units.distance}`, n: Math.max(1, Math.round((now - r.at) / 60_000)) });
/**
 * Rain and snow are named where something fell at the place too, beside a dry forecast, in 50 of 100 cases or more: from
 * under 10 km, and for a quarter of an hour (54 of 100). Up to half an hour it was 48, later 41 to 44, and from 10 to 20 km
 * 22 to 41 (40 pairs of airports, December 2025, January and April 2026). Where the report before had some too it was 56 up
 * to half an hour, then 49 (72 places, November 2025, February and March 2026).
 */
const [NAMED_KM, NAMED_MS, GOES_ON_MS] = [10, 15 * 60_000, 30 * 60_000];
/**
 * So near, an airport's own air of up to 1 °C tells that its snow counts here beside a dry forecast that is too warm for
 * it: something fell then in 55 to 76 of 100, more often than with snow the forecast is cold enough for. From 20 km on it
 * was no more often than that, and from 30 km on 26 to 29 against 40 to 43.
 */
const [SNOWS_KM, SNOWS_C] = [20, 1];
/**
 * "Light snow at Harrisburg airport, 6 mi away, 12 min ago." Ice, thunder and hail (`grave`) within 10 miles, and as long as
 * it counts. Beside a dry forecast something fell at the place in 60 of 100 looks with freezing rain so near, in 29 to 38
 * from further off; it thundered there or in sight in 55, from further off in 38 and 27 (counted, ARCHITECTURE.md).
 * Freezing drizzle is named too for safety, not by a count: automatic stations have no sensor for it.
 */
const told = (r: Omit<Reported, "say" | "until" | "named">, grave = false, goesOn = false): Reported => ({
  ...r,
  until: r.at + REPORT_MS,
  near: r.km < NAMED_KM,
  ...(grave && { grave }),
  named: grave ? (r.km <= HEARD_KM ? r.at + REPORT_MS : 0) : r.km < NAMED_KM ? r.at + (goesOn ? GOES_ON_MS : NAMED_MS) : 0,
  say(say) {
    const { t } = say;
    const v = facts(r, say);
    if (r.station) return t("{what} at the weather station at {station}, {distance} away, {n} min ago.", v);
    if (r.station === "") return t("{what} at a weather station {distance} away, {n} min ago.", v);
    return r.town ? t("{what} at {town} airport, {distance} away, {n} min ago.", v) : t("{what} at an airport {distance} away, {n} min ago.", v);
  },
});

/** Not snow or ice where it's warm, nor rain where it freezes; thunder anywhere. */
/** So cold that an airport's snow is believed whatever its own air. */
const fitsSnow = (temp: number | null) => temp == null || (temp <= 2 && fitsMix("snow", temp));
const fits = (frozen: boolean, temp: number | null) => temp == null || precipKind(temp) !== (frozen ? "rain" : "snow");

/** Freezing rain or drizzle at a Canadian station so near, whose own air lets it freeze: it counts however warm the forecast, as an airport's (`iceHere`). */
const iceAt = (s: StationNow) => s.code != null && isIceCode(s.code) && s.km <= HEARD_KM && (s.tempC ?? Infinity) <= FREEZES_C;
/** "Deer Lake" of "Deer Lake Airport". */
const townOf = ({ name }: StationNow) => /^(.+?)(?: (?:Int'l|International|Regional|Municipal))? Airport$/.exec(name)?.[1] ?? null;

/** The same of a Canadian station (lib/canada-station), under the same rules. */
export function stationNear(s: StationNow | null | undefined, now: number, temp: number | null): Reported | null {
  if (!s || now - s.at > REPORT_MS) return null;
  const { what, code, km, at, name } = s;
  if (!isStorm(code) && what !== "Hail" && !iceAt(s) && !fits(code == null || isSnow(code) || isIceCode(code), temp)) return null;
  const town = townOf(s);
  return told({ what, at, km, town, ...(code != null && !isStorm(code) && { code }), ...(!town && { station: name }) }, isStorm(code) || what === "Hail" || (code != null && isIceCode(code)));
}

/** Its freezing rain as a report for Radar's sentence, however warm it is here: that takes an airport's in the same way. */
export function stationIce(s: StationNow | null | undefined, place: LatLon, now: number): NearestReport | null {
  if (s?.code == null || !isIceCode(s.code) || !stationNear(s, now, null)) return null;
  const [falls, town] = [s.code === 57 ? "+FZDZ" : s.code === 56 ? "FZDZ" : s.code === 67 ? "+FZRA" : "FZRA", townOf(s)];
  return { airport: { id: s.name, town, ...(!town && { station: s.name }), lat: s.lat, lon: s.lon, at: s.at, falls }, km: s.km, deg: bearingDeg(place, s), minutes: Math.max(0, (now - s.at) / 60_000), falls: fallingIn(falls) };
}

const STORM = describeCode(95).label;
/** So near an airport with nothing falling counts against the forecast's rain. */
export const DRY_KM = 30;
/**
 * The nearest airport's report, when nothing falls there nor at any other as near, for a forecast that has something
 * falling: then it was dry at the place in 54 to 77 of 100 hours, from 30 km on in 35 (research/now-word), and just as
 * often when the report was up to an hour old. So the page says "possible", and who has nothing. Only of airports whose
 * sensor would tell.
 */
export function dryNear(airports: AirportsNowResponse["airports"] | undefined, place: LatLon & { elevM?: number | null }, now: number): NearestReport | null {
  const { nearest, falling } = reportsNear(airports, place, now);
  return nearest && !nearest.falls && nearest.km <= DRY_KM && (nearest.airport.station ?? nearest.airport.town) && !falling.some((r) => r.km <= DRY_KM) ? nearest : null;
}
/** "Light snow possible now. Nothing was falling at Reno airport, 3 mi away, 36 min ago." */
function notThere({ airport: { town, station, at }, km }: NearestReport, code: number): Reported {
  const what = describeCode(code).label;
  return {
    ...told({ what, at, town, station, km }),
    named: at + REPORT_MS,
    instead: code,
    near: false,
    say(say) {
      const v = facts({ what, at, town, station, km }, say);
      return station ? say.t("{what} possible now. Nothing was falling at the weather station at {station}, {distance} away, {n} min ago.", v) : say.t("{what} possible now. Nothing was falling at {town} airport, {distance} away, {n} min ago.", v);
    },
  };
}

/**
 * So long after its report an airport's word for now counts. Freezing rain as long as the page tells of a report: the next
 * one comes a little over an hour later, and in between the page took the danger back. It had freezing rain again in 85 of
 * 100 (81-89; 234 cases, winters 2023/24 and 2024/25), plain rain above freezing in 3.
 */
export const goodFor = (code: number | null | undefined) => (code != null && isIceCode(code) ? REPORT_MS : OLDEST_MS);

/** The same between an airport and a Canadian station: whether the ice of one is in its last quarter of an hour, and the other nearer with fresher rain. */
export const isPast = (ice: { code: number | null; at: number; km?: number }, rain: { code: number | null; at: number; km?: number; freezes?: true }, now: number) =>
  ice.code != null && isIceCode(ice.code) && now - ice.at > OLDEST_MS && now - rain.at <= OLDEST_MS && [51, 53, 55, 61, 63, 65, 80, 81, 82].includes(rain.code ?? 0) && !rain.freezes && (rain.km ?? 0) < (ice.km ?? 0);

/** The nearer of two reports, but one that is named before one that isn't. */
export const nearer = (a: Reported | null, b: Reported | null, now: number): Reported | null => (a && b ? ((now <= a.named) === (now <= b.named) ? b.km < a.km : now <= b.named) ? b : a : (a ?? b));

/**
 * A Canadian station's word where the forecast has something falling too, as an airport's (`nowWord`). Its snow counts by
 * its own air where the forecast (`temp`, °C) is too warm for it, but as "either" at most: how high the station lies isn't
 * known, and it was counted in the United States only.
 */
export function stationWord(s: StationNow | null | undefined, temp: number | null): NowWord | null {
  if (s?.code == null || (isStorm(s.code) && s.km > HEARD_KM)) return null;
  // As with an airport's: from further off than 10 miles only where it freezes here too. Then it's told of with its place (hooks/word-near).
  if (isIceCode(s.code) && s.km > HEARD_KM && !(temp != null && temp <= FREEZES_C)) return null;
  const either = isSnow(s.code) && !fitsSnow(temp) && snowHere({ airport: s, km: s.km }, null, temp!);
  return { code: s.code, at: s.at, ...(either && { snow: "either" }), ...(iceAt(s) && { ice: true }) };
}

/** Rain and snow, or which of the two isn't known (lib/weather/wmo). */
const [BOTH, EITHER] = [68, 69];
/** Snow with rain in it, in whatever order it's reported. With ice pellets alone it's snow: nobody is told of rain for them. */
const isMixed = ({ phenomena, descriptor }: WxGroup) => descriptor !== "FZ" && phenomena.some((p) => p === "SN" || p === "SG") && phenomena.some((p) => p === "RA" || p === "DZ");
/** Rain or drizzle and nothing else, without thunder. */
const isPlainRain = (falls: WxGroup | null | undefined) => !!falls && !isIce(falls) && !isThunder(falls) && falls.phenomena.every((p) => p === "RA" || p === "DZ");
/** The code of what falls there, for all but thunder and hail; null for what the codes have no word for. */
function codeOf(falls: WxGroup): number | null {
  const kind = falls.phenomena.find((p) => p === "DZ" || p === "RA" || p === "SN" || p === "SG");
  if (!kind) return null;
  const step = falls.intensity === "light" ? 0 : falls.intensity === "heavy" ? 2 : 1;
  const codes = kind === "SG" ? [77, 77, 77] : kind === "SN" ? [71, 73, 75] : isIce(falls) ? (kind === "DZ" ? [56, 56, 57] : [66, 66, 67]) : kind === "DZ" ? [51, 53, 55] : [61, 63, 65];
  return codes[step]!;
}

/**
 * The nearest report of the last 75 minutes, up to 40 km away, of rain, snow, ice or thunder, one that is named (`told`)
 * before any other, whatever a nearer airport says: one with nothing falling proves nothing for the place. Beside a dry
 * forecast something fell at the place in 36 to 57 of 100 hours with a new report, and in 1 to 3 where the airport was dry
 * too (counted, research/now-word). So the page says who reports it, not that it falls here, and nothing on it says "dry",
 * also where it isn't named. Not snow or ice where it's warm (`temp`, °C), nor
 * rain where it freezes.
 */
export function reportedNear(airports: AirportsNowResponse["airports"] | undefined, place: LatLon & { elevM?: number | null }, now: number, temp: number | null): Reported | null {
  const { falling } = reportsNear(airports, place, now);
  let nearest: Reported | null = null;
  // Ice first, where it's named: it's the most dangerous on the road, and the least to be seen.
  for (const r of [...falling.filter((r) => isIce(r.falls) && r.km <= HEARD_KM), ...falling]) {
    const { airport, km, falls } = r;
    const has = (p: string) => falls!.phenomena.includes(p);
    const frozen = isIce(falls) || has("SN") || has("SG") || has("PL");
    const cold = frozen && !isIce(falls) && km <= SNOWS_KM && (airAt(airport, place.elevM) ?? Infinity) <= SNOWS_C;
    const ice = iceHere(r, place.elevM);
    // Freezing rain with thunder is told of as freezing rain, unless it's too warm for it here.
    const [thunder, code] = [isThunder(falls) && !(isIce(falls) && (ice || fits(true, temp))), isMixed(falls!) ? BOTH : codeOf(falls!)];
    if (!thunder && !has("UP") && !has("GR") && !cold && !ice && !fits(frozen, temp)) continue;
    const what = thunder ? STORM : has("GR") ? "Hail" : has("PL") ? "Ice pellets" : code != null ? describeCode(code).label : has("UP") ? "Precipitation" : null;
    if (!what) continue;
    const said = told({ what, at: airport.at, town: airport.town, station: airport.station, km, ...(!thunder && code != null && { code }) }, thunder || has("GR") || isIce(falls), airport.goesOn);
    if (now <= said.named) return said;
    nearest ??= said;
  }
  return nearest;
}

/**
 * The nearest report of the last hour, up to 40 km away as in Radar's sentence; null when nothing falls there, or
 * something the codes have no word for. Freezing rain of the three nearest comes first, from within 10 miles, or where
 * it's cold enough for it here (`temp`, °C).
 */
export function nowWord(airports: AirportsNowResponse["airports"] | undefined, place: LatLon & { elevM?: number | null }, now: number, temp: number | null): NowWord | null {
  const near = reportsNear(airports, place, now);
  const counts = (r: NearestReport | null) => (r && isIce(r.falls) && r.km > HEARD_KM && !(temp != null && temp <= FREEZES_C) ? null : r);
  const other = near.nearest;
  // In its last quarter of an hour it gives way to a nearer airport's fresher rain, unless that can freeze, there or here: what isn't known counts as cold.
  const freezes = (r: NearestReport) => !((airAt(r.airport, place.elevM) ?? -Infinity) > FREEZES_C && temp != null && temp > FREEZES_C);
  const past = near.ice && now - near.ice.airport.at > OLDEST_MS && isPlainRain(other?.falls) && other!.km < near.ice.km && !freezes(other!);
  const nearest = (past ? null : counts(near.ice)) ?? counts(near.nearest);
  const falls = nearest?.falls;
  if (!falls) return null;
  const { town, at } = nearest.airport;
  const hail = falls.phenomena.includes("GR");
  const thunder = town && isThunder(falls) ? { thunder: { town, km: nearest.km, deg: nearest.deg } } : null;
  // Thunder alone says nothing about rain here.
  if (!isWetThere(falls)) return thunder && { code: null, at, ...thunder };
  if (!isIce(falls) && (isThunder(falls) || hail)) return nearest.km <= HEARD_KM ? { code: hail ? 96 : 95, at } : town ? { code: null, at, thunder: { town, km: nearest.km, deg: nearest.deg } } : null;
  const code = codeOf(falls);
  if (code == null) return null;
  const mixed = isMixed(falls);
  // Cold enough by the forecast, where its rain counts only above freezing, then by its own air.
  const snow = !(mixed || isSnow(code)) ? null : fitsSnow(temp) ? (mixed && temp != null && temp > 0 ? "snow" : null) : snowHere(nearest, place.elevM, temp!);
  const ice = iceHere(nearest, place.elevM);
  // Too warm for its snow by either: then its rain counts.
  const rain = mixed && !snow && !fitsSnow(temp) ? codeOf({ ...falls, phenomena: falls.phenomena.filter((p) => p === "RA" || p === "DZ") }) : null;
  return { code: snow && mixed ? BOTH : (rain ?? code), at, km: nearest.km, ...thunder, ...(snow && { snow }), ...(ice && { ice }), ...(isPlainRain(falls) && freezes(nearest) && { freezes: true }) };
}

/**
 * `named` (`withNowWord`), which is `f` or has its word for now, with what is reported nearby, if nothing falls by the
 * forecast. The hour we're in, which the chart calls "Now", has a cloud then, not a sun, and the sky's word isn't "Clear". In a module that only comes with an answer.
 */
export function withReported(named: Forecast, f: Forecast, now: number, reported: Reported | null | undefined, dry?: NearestReport | null): Forecast {
  const word = named.current.code;
  // Thunder and freezing rain are never talked away, nor the word of Environment Canada's own forecast, which is a station's.
  if (dry && f.source !== "eccc" && now - dry.airport.at <= OLDEST_MS && named.current.falls && word != null && word >= 51 && !isStorm(word) && !isIceCode(word)) return { ...named, current: { ...named.current, code: 3, falls: false, reported: notThere(dry, word) } };
  // The word of Environment Canada's own forecast is that station's: it's said whose.
  if (!reported || now > reported.until || (named.current.falls && f.source !== "eccc") || (named === f && fallsNow(f, now))) return named;
  const at = f.hourly.time.findIndex((t) => t * 1000 > now);
  const { code } = named.hourly;
  const own = code[at];
  /** Rain or snow in the hour called "Now", whose picture stays beside the word. */
  const hour: Likely | null = graveHour(own) ?? (own != null && own >= 51 ? { what: describeCode(own).label, code: own, sure: "Maybe" } : null);
  const said: Reported = {
    ...reported,
    ...(f.source === "eccc" && { named: reported.until }),
    ...(!named.current.falls && (!reported.grave || reported.what === STORM || graveHour(own)) && standsAlone((now) => graveHour(own) ?? (now <= reported.named && !reported.grave ? { what: reported.what, code: reported.code, sure: "Probably" } : now <= reported.until ? hour : null))),
  };
  // One that isn't named only keeps the page from promising a dry day.
  if (now > said.named) return { ...named, current: { ...named.current, reported: said } };
  const { code: there } = reported;
  const graver = there != null && hour && !graveHour(own) && (isIceCode(there) || (isSnow(there) && !isSnow(own!)));
  if (graver) said.icon = there;
  return { ...named, current: { ...named.current, thunder: reported.what === STORM ? undefined : named.current.thunder, code: Math.max(2, named.current.code ?? 2), reported: said }, hourly: { ...named.hourly, code: isSky(code[at]) ? code.map((c, i) => (i === at ? 3 : c)) : code } };
}

/** So near, and for so long, an airport's sky is the place's: further off and later it's another's. */
const SKY_KM = 10;
/** The sky the nearest airport reports; null without one. */
export function skyNear(airports: AirportsNowResponse["airports"] | undefined, place: LatLon & { elevM?: number | null }, now: number): AirportNow | null {
  const near = (airports ?? []).filter((a) => a.sky != null && haversineKm(place, a) <= SKY_KM && now - a.at <= OLDEST_MS && a.at - now <= AHEAD_MS);
  return atItsHeight(near, place.elevM).sort((a, b) => haversineKm(place, a) - haversineKm(place, b))[0] ?? null;
}
/** With that sky in place of the forecast's, for now and the hour the chart calls "Now". Only where nothing falls, here or nearby, and not in place of what a Canadian station says of its own city. */
export function withSkyNear(f: Forecast, now: number, airport: AirportNow | null): Forecast {
  const { code, reported } = f.current;
  if (airport?.sky == null || now - airport.at > OLDEST_MS || !isSky(code) || reported || f.source === "eccc") return f;
  const seen = (was: SkyCode) => (airport.skyLeast ? moreCloud([was, airport.sky!])! : airport.sky!);
  const at = f.hourly.time.findIndex((t) => t * 1000 > now);
  return { ...f, current: { ...f.current, code: seen(code) }, hourly: { ...f.hourly, code: f.hourly.code.map((c, i) => (i === at && isSky(c) ? seen(c) : c)) } };
}

/** Everything heavy, and the word without "heavy". */
const LESS: Record<number, number> = { 55: 53, 57: 56, 65: 63, 67: 66, 75: 73, 82: 81, 86: 85 };
/** The forecast with the word for now, an airport's in it (`withNowWord`). Its snow, up to 40 km off or up a mountain, isn't the place's where it's warm, nor its rain where it freezes. */
export function withAirport(f: Forecast, now: number, word: NowWord | null | undefined): Forecast {
  if (!word || now - word.at > goodFor(word.code)) return withNowWord(f, now);
  const { code, thunder, snow, ice } = word;
  const { temp, code: own } = f.current;
  // The forecast is too warm for its snow, and the airport cold enough. Where the forecast has snow as well, that's what it is.
  if (snow) {
    const heard = snow === "either" && !(own != null && isSnow(own)) ? EITHER : code!;
    return withNowWord(f, now, { thunder, heard, less: LESS[heard] ?? heard });
  }
  const counts = code != null && (isStorm(code) || ice || fits(isSnow(code) || isIceCode(code), temp));
  // Between 0 and 2 °C its snow or rain that doesn't fit the place's own heat says that something falls, not what.
  const unfit = counts && temp != null && precipKind(temp) === "mix" && own != null && own >= 51 && !isStorm(code) && !isIceCode(code) && !fitsMix(isSnow(code) ? "snow" : "rain", temp);
  return withNowWord(f, now, { thunder, ...(counts && (unfit ? { falling: true } : { heard: code, less: LESS[code] ?? code })) });
}
