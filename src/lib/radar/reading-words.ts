/** What the radar shows around a place (reading.ts), as one sentence. It speaks of the radar's picture only: it's no forecast and no all-clear. */
import { AGED_MIN, isIce, isThunder, isWetThere, snowHere, type NearestReport, type ReportsNear } from "../aviation/now";
import { isStorm } from "../day-chance";
import { weatherText, WX_NAMES, type WxGroup } from "../aviation/weather";
import { compassWord, haversineKm, type LatLon } from "../geo";
import type { Translator } from "../i18n/core";
import { fitsMix, precipKind, roundMinutes, type PrecipKind } from "../weather/rain-outlook";
import { atSide } from "../weather/say-time";
import { describeCode } from "../weather/wmo";
import { canadaInView, FAR_KM, SEES_WELL_KM } from "./areas";
import { nearestSites } from "./site-utils";
import { AROUND_KM, MAY_MIN, TIMED_MIN, type Echo, type Going, type Faint, type Reading, type Strength } from "./reading";

/** The nearest radar has sent nothing for this long, in minutes: what's near it can be missing from the picture. Every radar sends one within ten. */
export const SILENT_MIN = 20;
/** The US radar whose silence can leave rain at a place out of the picture: the nearest, up to 300 km away; from 200 km on only where none of Canada's sees the place as well. Winnipeg is 264 km from the nearest of these. */
export function radarToMiss(p: LatLon): string | null {
  const [site] = nearestSites(p, 1);
  const km = site ? haversineKm(p, site) : Infinity;
  return km <= FAR_KM || (km <= SEES_WELL_KM && !canadaInView([p.lon, p.lat, p.lon, p.lat])) ? site!.icao : null;
}

/** "storm": strong, here or on its way; "ice": freezing rain; "soon": weaker rain, here within a quarter of an hour; "unknown": the picture can't tell. */
export type Weather = "ice" | "storm" | PrecipKind | "soon" | "dry" | "unknown";

/** How bad a strong storm or freezing rain is for the place: what makes a screen reader tell of it again (reading-told.ts). */
export interface Danger {
  /** Until it's here: 0 when it is, Infinity when nobody can tell. */
  minutes: number;
  hail: boolean;
  ice: boolean;
}

export interface ReadingSaid {
  text: string;
  /** What it's made of. */
  meaning: string;
  /** The kind of weather it tells of. A screen reader is only told when that changes, not with every scan. */
  weather: Weather;
  /** With "storm" and "ice". */
  danger?: Danger;
  /** For screen readers only: whoever sees the map doesn't need it. */
  spoken?: boolean;
  /** The nearest radar has stopped sending: a picture without rain says nothing here. */
  silent?: boolean;
  /** The nearest airport is still being asked, which may change it: it's shown, and announced once, with that. */
  waiting?: boolean;
}

const WHAT: Record<PrecipKind, readonly [string, string, string, string]> = {
  rain: ["Light rain", "Moderate rain", "Heavy rain", "Heavy rain, hail likely"],
  // How strong an echo of snow is says little about how much falls.
  snow: ["Snow", "Snow", "Heavy snow", "Heavy snow"],
  mix: ["Rain or snow", "Rain or snow", "Heavy rain or snow", "Heavy rain or snow"],
};

/**
 * How sure it is that something falls from a faint echo over a place. Counted at 119 random moments from 2021 to 2026 at
 * the 2,246 airports of the lower 48 that have a sensor for it, up to 200 km from a radar: so many of 100 reported rain
 * or snow, by the temperature and the strongest echo within 2 km in NOAA's picture. (At 64 other moments the same within
 * 5, in a few places 8.) Then by what the nearest airport reported, when that was within 40 km:
 *
 *   |              | no echo | 5 to 10 dBZ | 10 to 15 | 15 to 20 | 20 and more |
 *   | 0 °C or less | 6       | 52          | 66       | 78       | 90          |
 *   |   rain, snow | 54      | 81          | 89       | 92       | 95          |
 *   |   nothing    | 3       | 23          | 27       | 44       | 71          |
 *   | up to 2 °C   | 4       | 38          | 48       | 67       | 85          |
 *   |   rain, snow | 47      | 74          | 81       | 90       | 94          |
 *   |   nothing    | 2       | 19          | 19       | 24       | 47          |
 *   | above        | 2       | 27          | 33       | 46       | 70          |
 *   |   rain, snow | 27      | 62          | 66       | 71       | 87          |
 *   |   nothing    | 1       | 15          | 18       | 26       | 45          |
 *
 * Told as sure from 75 on, as probable from 50, and as a maybe below: an echo over somebody is never passed over, but in the heat (HOT).
 * Light snow has no echo at all half the time, and then only an airport tells (lib/aviation/now).
 */
type Sure = "here" | "probably" | "maybe";
const FALLS: Record<"unknown" | "wet" | "dry", Record<PrecipKind, Record<Faint, Sure>>> = {
  unknown: {
    snow: { 5: "probably", 10: "probably", 15: "here" },
    mix: { 5: "maybe", 10: "maybe", 15: "probably" },
    rain: { 5: "maybe", 10: "maybe", 15: "maybe" },
  },
  wet: {
    snow: { 5: "here", 10: "here", 15: "here" },
    mix: { 5: "probably", 10: "here", 15: "here" },
    rain: { 5: "probably", 10: "probably", 15: "probably" },
  },
  dry: {
    snow: { 5: "maybe", 10: "maybe", 15: "maybe" },
    mix: { 5: "maybe", 10: "maybe", 15: "maybe" },
    rain: { 5: "maybe", 10: "maybe", 15: "maybe" },
  },
};

/** From here on, in °C, hardly any faint echo reaches the ground on the mainland: rain fell under 82 of 903 (at 15 to 20 dBZ 58 of 481). */
const HOT = 25;

/**
 * `falls`: Daily says that something falls there now. With an echo that's true 83 times in 100, so where no airport
 * tells, it makes it one step surer; an airport nearby that reports nothing weighs more. `far`: nothing was counted that
 * far from a radar. Null: the echo alone isn't worth a word.
 */
function falling(over: Faint, kind: PrecipKind, airport: "unknown" | "wet" | "dry", { falls, far, temp, island }: Pick<How, "falls" | "far" | "temp" | "island">): Sure | null {
  if (far) return airport === "wet" ? "probably" : falls ? "maybe" : null;
  if (!island && temp != null && temp >= HOT) return falls && airport !== "dry" ? "maybe" : null;
  const sure = FALLS[airport][kind][over];
  return !falls || airport !== "unknown" ? sure : sure === "maybe" ? "probably" : "here";
}

/** Hot enough, in °C, for more of the rain to dry up on the way down. */
const VERY_HOT = 30;
/**
 * How sure it is that rain reaches the ground where the radar shows it over the place (20 dBZ and more), counted at
 * airports in ARCHITECTURE.md ("Light rain" and "Summer heat"): "here" from 75 of 100 on, "probably" from 50. Heavy rain is
 * never made smaller, and without a temperature nothing is.
 */
const reaches = (r: Reading, heat: number | null | undefined, how: How, kind: PrecipKind): Sure => LEAST_SURE.find((s) => s === inHeat(r, heat, how.island) || s === lightRain(r, how, kind))!;
const LEAST_SURE = ["maybe", "probably", "here"] as const;

/** Light rain: less sure where the nearest airport reports nothing, and at the edge of an echo where none tells. Counted on the mainland, up to 200 km from a radar, and for rain alone: too little snow of 20 dBZ was beside a dry airport to tell. */
function lightRain({ here, broad }: Reading, { temp, island, far, falls, airports, highest }: How, kind: PrecipKind): Sure {
  if (highest && here === 1 && kind === "rain") return falls ? "here" : "probably";
  if (here !== 1 || kind !== "rain" || temp == null || island || far) return "here";
  const nearest = airports?.nearest;
  return nearest ? (isWetThere(nearest.falls) ? "here" : "probably") : broad || falls ? "here" : "probably";
}

/** That the nearest airport reports rain doesn't make it surer in the heat: counted, 65 of 100 for "probably" and 36 for "maybe". */
function inHeat({ here, broad }: Reading, temp: number | null | undefined, island: How["island"]): Sure {
  if (island === "guam" || temp == null || temp < HOT || !here || here >= 3) return "here";
  const edge = here === 1 && !broad;
  return temp < VERY_HOT ? (edge ? "probably" : "here") : edge ? "maybe" : "probably";
}

/** Whether an alert for the place is about rain: a warning, advisory or statement for storms, floods or a hurricane. Not a watch, and not one for the heat, which would take the rule away on just the days it's for. */
export const tellsOfRain = (event: string): boolean => /thunderstorm|tornado|flood|hurricane|tropical|typhoon|special weather statement|marine warning/i.test(event) && !/watch|outlook/i.test(event);

/** What Daily says falls now, from its weather code; null when nothing does. */
export function fallsNow(code: number | null | undefined): "rain" | "snow" | "ice" | null {
  if (code == null || code < 51) return null;
  return [56, 57, 66, 67].includes(code) ? "ice" : [71, 73, 75, 77, 85, 86].includes(code) ? "snow" : "rain";
}

const LIGHT: Record<PrecipKind, Record<Sure, string>> = {
  rain: { here: "Light rain here now.", probably: "Light rain is probably falling here.", maybe: "Faint echoes here: maybe light rain, maybe nothing at the ground." },
  snow: { here: "Light snow here now.", probably: "Light snow is probably falling here.", maybe: "Faint echoes here: maybe light snow, maybe nothing at the ground." },
  mix: { here: "Light rain or snow here now.", probably: "Light rain or snow is probably falling here.", maybe: "Faint echoes here: maybe light rain or snow, maybe nothing at the ground." },
};
/** What's further off, after that: more than what's here. */
const MORE: Record<PrecipKind, readonly [string, string, string, string]> = {
  rain: ["More rain", "Moderate rain", "Heavy rain", "Heavy rain, hail likely"],
  snow: ["Heavier snow", "Heavier snow", "Heavy snow", "Heavy snow"],
  mix: ["Heavier rain or snow", "Heavier rain or snow", "Heavy rain or snow", "Heavy rain or snow"],
};

interface Around {
  /** At the place, °C: the picture itself doesn't tell rain from snow. */
  temp: number | null | undefined;
  /** The place's height, in metres. */
  elevM?: number | null;
  /** That was measured over an hour ago: it still tells rain from snow, but not how hot it is. */
  tempOld?: boolean;
  /** Daily's weather code. */
  code?: number | null;
  /** What the airports nearby report; nothing while that isn't known. */
  airports?: ReportsNear;
  /** A distance in the person's units. */
  km: (km: number) => string;
  t: Translator;
}
interface How extends Around {
  /** How old the picture is. */
  ageMin: number;
  /** The nearest radar, when it has stopped sending (`minutes`: for how long, null for over an hour). A picture without it looks dry there. */
  silent?: { icao: string; minutes: number | null } | null;
  /** No radar is nearer than 200 km (`farFromRadar` in areas.ts). */
  far?: boolean;
  /** No radar at all sees part of what's within `AROUND_KM`: so "nothing" is only for the rest. */
  part?: boolean;
  /** The picture has the strongest echo at any height (Europe's): light rain in it may not reach the ground. */
  highest?: boolean;
  /** In the moist air of these islands (the last two are Puerto Rico with the Virgin Islands, and Guam) faint echo is rain in the heat as well, and on Guam all of it. */
  island?: "hawaii" | "carib" | "guam" | null;
  falls?: "rain" | "snow" | "ice" | null;
  /** The weather service tells of storms or floods here (`tellsOfRain`): then no rain is made smaller. */
  rainAlert?: boolean;
  /** The forecast has more in the hours after (rain-later.ts): what ends here is a pause. */
  more?: boolean;
  /** The clock so many minutes from now, "12:35 PM". */
  clock: (minutes: number) => string;
  /** The storm of the arrival line (lib/opening.ts), when there is one: its words, "Strong storm about 12:35 PM", and the minutes until then. Both lines have one time that way. `title` null: a warned storm, whose heading ("Tornado Warning approaching") has the time. */
  track?: { title: string | null; /** What its turning means, where that's told with it. */ turns?: string; minutes: number; hail: boolean } | null;
}
type Part = Pick<ReadingSaid, "text" | "meaning">;

/**
 * Freezing rain at an airport nearby, or by Daily's forecast: told whatever the radar shows. `unseen`: the radar shows
 * nothing here. Where one of the three nearest airports reported some, it fell at 78 of 250 places, with an echo and at
 * 0 °C or less at 63 of 139: "may".
 */
function iceWords(how: Around, unseen = false): Part | null {
  const { airports, code, t } = how;
  if (airports?.ice) return { text: airportWords(airports.ice, unseen, how), meaning: `airport-${airports.ice.falls!.code}` };
  if (fallsNow(code) !== "ice") return null;
  const weather = lower(t(describeCode(code).label));
  // An airport nearby that measures something else, or nothing falling: then it isn't said that the ice is here.
  const other = airports?.nearest;
  if (other) return { text: `${t("The forecast has {weather}.", { weather })} ${airportWords(other, false, how)}`, meaning: `forecast-ice${other.falls ? `-airport-${other.falls.code}` : "-airport-dry"}` };
  return { text: t("The forecast has {weather} here now.", { weather }), meaning: "forecast-ice" };
}

/** What is known of freezing rain, where there's no picture to tell of. */
export function iceAlone(around: Around): ReadingSaid | null {
  const ice = iceWords(around);
  return ice && { ...ice, weather: "ice", danger: { minutes: Infinity, hail: false, ice: true } };
}

/** A sentence that says why the picture doesn't tell, behind what else is known of freezing rain. */
export function withIce(said: ReadingSaid, around: Around): ReadingSaid {
  const ice = iceAlone(around);
  return ice ? { ...said, text: `${ice.text} ${said.text}`, meaning: `${ice.meaning}-${said.meaning}`, weather: ice.weather, danger: ice.danger } : said;
}

/** From here on the forecast's snow is taken for rain; from 2 °C to here for either. */
const WARM_C = 4;

/** What falls at the place by what's known besides the picture. */
function kindAt({ temp, elevM, code, airports }: Around, storm: boolean): PrecipKind {
  const nearest = airports?.nearest;
  const reported = nearest?.falls;
  const theirs = reported && kindOf(reported);
  // As on Daily: a near airport's own air can tell that its snow is the place's. Never in place of a strong storm.
  const cold = !storm && theirs && reported!.phenomena.some((p) => p === "SN" || p === "SG") && temp != null && !(temp <= 2 && fitsMix("snow", temp)) ? snowHere(nearest!, elevM, temp) : null;
  if (cold) return cold === "snow" && !reported!.phenomena.some((p) => p === "RA" || p === "DZ") ? "snow" : "mix";
  const here = precipKind(temp);
  const forecast = fallsNow(code);
  // The forecast's snow at 10 °C is a mountain's in the same square of its model.
  const daily = forecast === "snow" && temp != null && temp > 2 ? (temp > WARM_C ? "rain" : "mix") : forecast;
  // Where it's warmer than 2 °C an airport's snow, 40 km off or up a mountain, isn't the place's: counted, 22 times in 236.
  // And between 0 and 2 °C snow or rain that doesn't fit the place's own heat leaves both open.
  const said = here === "mix" && (theirs === "snow" || theirs === "rain") && !fitsMix(theirs, temp!) ? "mix" : theirs;
  const kind = (reported && (temp != null && here === "rain" ? "rain" : said)) ?? (daily === "ice" ? "mix" : daily) ?? here;
  // And below freezing nobody is told of plain rain: where the nearest airport had some, it was snow 66 times, rain 29, freezing rain 4.
  return kind === "rain" && (here === "snow" || (here === "mix" && (airports?.ice || daily === "ice"))) ? "mix" : kind;
}

/** How sure it is that something falls from what the picture has over the place; null where it has nothing worth a word. */
function surely(r: Reading, how: How, kind: PrecipKind): Sure | null {
  const heat = how.tempOld ? null : how.temp;
  if (r.here) return how.rainAlert ? "here" : reaches(r, heat, how, kind);
  const nearest = how.airports?.nearest;
  return r.over && falling(r.over, kind, !nearest ? "unknown" : isWetThere(nearest.falls) ? "wet" : "dry", { ...how, temp: heat });
}
const probably = (here: Strength, kind: PrecipKind, t: Translator) => (kind !== "rain" ? t(here < 3 ? LIGHT[kind].probably : kind === "snow" ? "Snow is probably falling here." : "Rain or snow is probably falling here.") : here === 1 ? t(LIGHT.rain.probably) : t("Moderate rain is probably falling here."));

/** Daily's word by the radar where its forecast is dry (hooks/radar-near). */
export interface FallsHere {
  /** What falls, as a weather code. */
  code: number;
  sure: "here" | "probably";
  /** Radar's own sentence for what's over the place. */
  text: (t: Translator) => string;
}
/** So long ago an airport's "nothing" still says something of now. */
const JUST_MIN = 60;
/**
 * What this page says of the place itself, for Daily, where its forecast has nothing in the 15 minutes we're in. Counted
 * there (48 days kept for it, November 2023 to October 2025, 827 stations; branch radar-now-count): something fell at 87 of
 * 100 (85 to 89) with "here now", against 72 with the forecast's own "now", at 64 with "probably", and at 31 with "maybe", of
 * which Daily says nothing. Up to 2 °C it was 81, and where the nearest airport had just reported nothing 77: there it's
 * "probably". The forecast's code doesn't make it surer here, as it does on Radar: that wasn't counted beside dry 15 minutes. Null too beside thunder and freezing rain, which have words of their own.
 */
export function fallsHere(r: Reading, { snowy, ...about }: Pick<How, "temp" | "tempOld" | "elevM" | "code" | "airports" | "far"> & { /** The forecast has snow for this very hour. */ snowy?: boolean }): FallsHere | null {
  const how = { ...about, falls: null } as How;
  const { airports, temp } = how;
  if (airports?.ice || isStorm(how.code) || fallsNow(how.code) === "ice" || isThunder(airports?.nearest?.falls)) return null;
  const by = kindAt(how, r.here === 4);
  const kind = snowy && by === "rain" ? "mix" : by;
  const sure = surely(r, how, by);
  if (!sure || sure === "maybe") return null;
  const dry = airports?.nearest && !airports.nearest.falls && airports.nearest.minutes <= JUST_MIN;
  const here: Strength = r.here ?? 1;
  const step = here === 4 ? 2 : here - 1;
  const code = kind === "snow" ? [71, 73, 75][step]! : kind === "mix" ? 69 : [61, 63, 65][step]!;
  if (sure === "probably" || kind !== "rain" || dry || temp == null || temp <= 2) return { code, sure: "probably", text: (t) => probably(here, kind, t) };
  return { code, sure, text: (t) => (r.here ? t("{what} here now.", { what: t(WHAT[kind][here - 1]!) }) : t(LIGHT[kind].here)) };
}

/** The arrival line's storm and the picture's are one when their times are this close, in minutes. */
const SAME_MIN = 10;

export function readingWords(r: Reading, about: Omit<How, "falls">): ReadingSaid {
  const how: How = { ...about, falls: fallsNow(about.code) };
  const { airports, silent, far, track, t } = how;
  const nearest = airports?.nearest ?? null;
  const reported = nearest?.falls ?? null;
  const kind = kindAt(how, r.strongIn !== null || r.strongMay || !!track || isStorm(how.code) || r.here === 4 || r.coming?.strength === 4 || [r.nearest, r.beside].some((e) => e?.strength === 4));
  const parts: Part[] = [];
  const sure = surely(r, how, kind);
  const sureHere = sure ?? "here";
  /** The edge of a storm is never told without the storm. */
  const { beside } = r;
  const strongHere = (r.here ?? 0) >= 3;
  // The front edge of a storm is weaker than its middle, but it's the same storm.
  const ahead = r.coming ? Math.max(1, r.coming.minutes - how.ageMin) : Infinity;
  const strong = Math.max(r.here ?? Math.max(r.coming?.strength ?? 0, r.nearest?.going === "here" ? r.nearest.strength : 0), beside?.going === "here" ? beside.strength : 0) >= 3;
  /** The minutes until the picture's own strong storm is here, where they're known. */
  const mine = strongHere ? null : r.strongIn !== null && kind === "rain" ? Math.max(1, r.strongIn - how.ageMin) : strong && r.coming ? ahead : null;
  /** The minutes until the arrival line's is. Never 0: that it's here is for the picture to say. */
  const lines = track ? Math.max(1, track.minutes) : null;
  /** The two are one storm: then it has the line's words and time. Else each has its own. */
  const oneStorm = lines !== null && mine !== null && Math.abs(lines - mine) <= SAME_MIN;
  /** Its time stands in the heading right above: here only what may come well before it. */
  const warned = track?.title === null;
  const lineSays = () => (track!.title === null ? t("A strong storm may be here about {time} (our estimate).", { time: how.clock(lines!) }) : [t("{storm} (our estimate).", { storm: track!.title }), track!.turns].filter(Boolean).join(" "));
  const may = !warned && !strongHere && r.strongIn === null && r.strongMay && kind === "rain" && (lines === null || lines > MAY_MIN + SAME_MIN);
  const soon = strongHere ? null : mine !== null || lines !== null ? Math.min(mine ?? Infinity, lines ?? Infinity) : null;
  let saysFar = false;
  let owned = false;
  const own = (names = WHAT) => {
    if (owned) return;
    owned = true;
    // The arrival line knows of a storm that this picture doesn't have.
    if (track && !r.here && !r.coming && !r.nearest) return void parts.push({ text: lineSays(), meaning: "strong" });
    saysFar = !r.here && !r.coming && !r.nearest;
    // That it ends soon isn't worth a word when more is on its way.
    parts.push(first(track || soon !== null || may || beside?.going === "here" ? { ...r, ends: null } : r, how, kind, names, oneStorm || warned, sureHere));
    /** What gets heavier is the line's storm. */
    const lineSoon = lines !== null && lines <= MAY_MIN + SAME_MIN;
    const n = r.heavierIn === null ? 0 : r.heavierIn - how.ageMin;
    if (warned && mine !== null && !oneStorm) {
      if (kind === "rain" && mine < lines!) parts.push({ text: t("Heavy rain may be here before the storm, about {time} (our estimate).", { time: how.clock(mine) }), meaning: "strong" });
    } else if (r.strongIn !== null && kind === "rain" && mine !== null && !oneStorm) parts.push({ text: t("A strong storm may be here about {time} (our estimate).", { time: how.clock(mine) }), meaning: "strong" });
    else if (may) parts.push({ text: t("A strong storm may be here within half an hour (our estimate)."), meaning: "strong-may" });
    else if (n >= 2 && !lineSoon) parts.push({ text: t({ snow: "Heavier snow in about {n} minutes (our estimate).", rain: "Heavier rain in about {n} minutes (our estimate).", mix: "Heavier rain or snow in about {n} minutes (our estimate)." }[kind], { n: roundMinutes(n) }), meaning: "heavier" });
    else if ((r.heavier || r.heavierIn) && !lineSoon && (!beside || beside.going === "away")) parts.push({ text: t({ snow: "Heavier snow follows.", rain: "Heavier rain follows.", mix: "Heavier rain or snow follows." }[kind]), meaning: "heavier" });
    // Unless it was just told of.
    if (beside && mine === null && !may && !lineSoon) parts.push(near(beside, how, kind, names));
    // One that's here may be the line's own, a little early.
    if (track && !warned && (!strongHere || track.minutes > SAME_MIN)) parts.push({ text: lineSays(), meaning: "strong-line" });
  };

  // A strong storm on its way comes before anything an airport says.
  const storm = soon !== null || may || (strong && !r.here);
  if (storm) own();
  const nothing = !r.here && !r.over && !silent && !storm;
  const ice = iceWords(how, nothing);
  if (ice) parts.push(ice);
  /** What falls here is that, as far as anybody knows; not where it's warm, or only an airport behind the nearest has it. */
  const same = ice && !(how.temp != null && precipKind(how.temp) === "rain") && (!airports?.ice || !nearest || airports.ice.airport.id === nearest.airport.id) && !(reported && !isIce(reported));
  let light: Sure | null = null;
  if (same) {
    if (r.here && strong) own();
    else if (r.here && !owned) parts.push({ text: t("Radar shows precipitation here too."), meaning: "ice-here" });
    else if (r.over) parts.push({ text: airports?.ice ? t("It may be falling here too.") : t("Radar shows faint echoes here."), meaning: "ice-maybe" });
    if (silent) own();
  } else {
    if (r.here || silent) own();
    if (r.over) light = sure;
    if (light) parts.push({ text: t(LIGHT[kind][light]), meaning: `light-${light}` });
    // The nearest airport's word where the radar sees nothing, or where it reports more than the radar shows (whose weakest snow is "Snow").
    const shown = r.here && sureHere === "maybe" ? 0 : r.here ? Math.max(r.here, kind === "rain" ? 1 : 2) : light ? 1 : 0;
    if (nearest && reported && !isIce(reported) && strength(reported) > shown && !(ice && !airports?.ice)) parts.push({ text: airportWords(nearest, nothing && !ice, how), meaning: `airport-${reported.code}` });
  }
  // What's near, or that there's nothing. After "nothing here, but" and "light snow here now" that's more than what was told.
  if (!storm && !silent && !r.here) {
    if (r.coming || r.nearest) own(light || (parts.length && !ice && (!reported || strength(reported) === 1)) ? MORE : WHAT);
    else if (!parts.length || (ice && !airports?.ice && !r.over)) own();
  } else if (same && r.here && !strong && !owned && r.heavier) parts.push({ text: t("It gets heavier."), meaning: "heavier" });
  // With nothing to show, the sentence itself has it.
  if (far && !saysFar) parts.push({ text: t("The nearest radar is far away, so there can be more."), meaning: "far" });

  const danger: Danger | null = strong || may || soon !== null
    ? { minutes: strongHere ? 0 : (soon ?? Infinity), hail: (!strongHere && !!track?.hail) || (kind === "rain" && Math.max(r.here ?? 0, r.coming?.strength ?? 0, r.nearest?.going === "here" ? r.nearest.strength : 0, beside?.going === "here" ? beside.strength : 0) === 4), ice: !!ice }
    : ice
      ? { minutes: same && (r.here || r.over) ? 0 : Infinity, hail: false, ice: true }
      : null;
  const weather: Weather = danger && !(ice && !strong && !may && soon === null) ? "storm" : ice ? "ice" : r.here || (light && light !== "maybe") || isWetThere(reported) ? kind : silent ? "unknown" : r.coming && r.coming.minutes <= TIMED_MIN ? "soon" : "dry";
  return { text: parts.map((x) => x.text).join(" "), meaning: parts.map((x) => x.meaning).join("-"), weather, ...(danger && { danger }), ...(silent && { silent: true }) };
}

/** Rain or snow, as an airport reports it; null for what its sensor couldn't tell ("UP"). Small hail from a thunderstorm isn't snow. */
function kindOf({ phenomena, descriptor }: WxGroup): PrecipKind | null {
  const [snow, rain] = [phenomena.some((p) => /SN|SG|IC/.test(p) || (p === "GS" && descriptor !== "TS")), phenomena.some((p) => /RA|DZ/.test(p))];
  return phenomena.includes("PL") || (snow && rain) ? "mix" : snow ? "snow" : rain ? "rain" : null;
}
/** On the radar's scale: 1 light, 2, 3 heavy, or with thunder, which no picture of rain tells of. */
const strength = (w: WxGroup) => (w.intensity === "heavy" || isThunder(w) ? 3 : w.intensity !== "light" && w.phenomena.some((p) => /SN|RA|PL|GR/.test(p)) ? 2 : 1);
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** The sensor couldn't tell the kind: that's for the airport's card, here it's precipitation. */
const NAMES = { ...WX_NAMES, UP: "Precipitation" };
/** "The airport at Duluth, 12 mi north, reports light snow.", or the weather station, where it's no airport. */
function airportWords({ airport, km, deg, minutes, falls }: NearestReport, unseen: boolean, how: Around): string {
  const { t } = how;
  const { station, town } = airport;
  const name = station ?? town;
  const who = station != null ? (station ? t("the weather station at {station}", { station }) : t("the weather station")) : town ? t("the airport at {town}", { town }) : t("the airport");
  const v = { who: unseen ? who : who.charAt(0).toUpperCase() + who.slice(1), distance: how.km(Math.max(1, Math.round(km))), side: atSide(t(compassWord(deg)), t), weather: falls ? lower(weatherText(falls, t, NAMES)).replace(/^thunderstorm\b/, "a thunderstorm") : t("nothing falling"), n: Math.round(minutes / 5) * 5 };
  if (minutes >= AGED_MIN) {
    if (unseen) return name ? t("Radar shows nothing here, but {who}, {distance} {side}, reported {weather} {n} minutes ago.", v) : t("Radar shows nothing here, but {who} {distance} {side} reported {weather} {n} minutes ago.", v);
    return name ? t("{who}, {distance} {side}, reported {weather} {n} minutes ago.", v) : t("{who} {distance} {side} reported {weather} {n} minutes ago.", v);
  }
  if (unseen) return name ? t("Radar shows nothing here, but {who}, {distance} {side}, reports {weather}.", v) : t("Radar shows nothing here, but {who} {distance} {side} reports {weather}.", v);
  return name ? t("{who}, {distance} {side}, reports {weather}.", v) : t("{who} {distance} {side} reports {weather}.", v);
}

const placed = (e: Echo, { km, t }: Pick<How, "km" | "t">, kind: PrecipKind, names: typeof WHAT) => ({ what: t(names[kind][e.strength - 1]!), distance: km(Math.max(1, Math.round(e.km))), side: atSide(t(compassWord(e.deg)), t) });

/** "Heavy rain 2 mi east, moving away." */
function near(e: Echo & { going: Going }, how: Pick<How, "km" | "t">, kind: PrecipKind, names: typeof WHAT): Part {
  const { t } = how;
  const v = placed(e, how, kind, names);
  const text = {
    here: t("{what} {distance} {side}, moving your way. It may pass close by.", v),
    past: t("{what} {distance} {side}, moving past you.", v),
    away: t("{what} {distance} {side}, moving away.", v),
    nowhere: t("{what} {distance} {side}, hardly moving.", v),
    unknown: t("{what} {distance} {side}.", v),
  }[e.going ?? "unknown"];
  return { text, meaning: `near-${e.strength}-${e.going}` };
}

function first(r: Reading, { ageMin, km, silent, far, part, more, t }: How, kind: PrecipKind, names: typeof WHAT, timed: boolean, sure: Sure): Part {
  const what = (s: Strength) => t(names[kind][s - 1]!);
  const where = (e: Echo) => placed(e, { km, t }, kind, names);
  const left = (minutes: number) => minutes - ageMin;
  if (r.here) {
    if (sure !== "here") return { text: sure === "maybe" ? t("Echoes here: maybe light rain, maybe nothing at the ground.") : probably(r.here, kind, t), meaning: `light-${sure}` };
    const meaning = `here-${r.here}`;
    if (r.ends == null || r.ends > TIMED_MIN) return { text: t("{what} here now.", { what: what(r.here) }), meaning };
    const n = left(r.ends);
    const v = { what: what(r.here), n: roundMinutes(n) };
    if (more) return { text: n < 2 ? t("{what} here now, a pause soon (our estimate).", v) : t("{what} here now, a pause in about {n} minutes (our estimate).", v), meaning: `${meaning}-pausing` };
    return { text: n < 2 ? t("{what} here now, about to end (our estimate).", v) : t("{what} here now, ending in about {n} minutes (our estimate).", v), meaning: `${meaning}-ending` };
  }
  if (r.coming) {
    const n = left(r.coming.minutes);
    // `timed`: a strong one that has the arrival line's time.
    if (r.coming.minutes > TIMED_MIN || (timed && r.coming.strength >= 3)) return { text: t("{what} {distance} {side}, moving toward you.", where(r.coming)), meaning: `coming-${r.coming.strength}` };
    return { text: n < 2 ? t("{what} {distance} {side}, about to get here (our estimate).", where(r.coming)) : t("{what} {distance} {side}, moving toward you, here in about {n} minutes (our estimate).", { ...where(r.coming), n: roundMinutes(n) }), meaning: `soon-${r.coming.strength}` };
  }
  if (r.nearest) return near(r.nearest, { km, t }, kind, names);
  const around = { distance: km(AROUND_KM) };
  if (silent) {
    const quiet = silent.minutes == null ? t("The nearest radar, {site}, hasn't sent a picture for over an hour.", { site: silent.icao }) : t("The nearest radar, {site}, hasn't sent a picture for {n} minutes.", { site: silent.icao, n: Math.round(silent.minutes) });
    return { text: `${quiet} ${t("Rain near you could be missing here.")}`, meaning: "silent" };
  }
  if (far)
    return r.faint
      ? { text: t("Radar shows only faint echoes within {distance}, but the nearest radar is far away: rain and snow can be missing.", around), meaning: "faint-far" }
      : { text: t("Radar shows nothing within {distance}, but the nearest radar is far away: rain and snow can be missing.", around), meaning: "nothing-far" };
  if (part) return { text: `${r.faint ? t("Radar shows only faint echoes within {distance}.", around) : t("Radar shows nothing within {distance}.", around)} ${t("No radar sees part of that area.")}`, meaning: r.faint ? "faint-part" : "nothing-part" };
  return r.faint
    ? { text: t("Radar shows only faint echoes within {distance}. They may not reach the ground.", around), meaning: "faint" }
    : { text: t("Radar shows nothing within {distance}.", around), meaning: "nothing" };
}
