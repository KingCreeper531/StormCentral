/**
 * Everything the on-air picture says, in words and in the viewer's language:
 * the one input of the layout (layout.ts), so the screen, the exported video
 * and a preview say the same. Pure.
 */
import { openEnded, startsAt } from "../alert-when";
import type { WeatherAlert } from "../api/types";
import { canadaColor } from "../canada";
import { geometryContains } from "../geo";
import type { Translator } from "../i18n/core";
import { alertName } from "../i18n/alert-name";
import { nameAlone } from "../i18n/name-alone";
import { eventName } from "../i18n/nws-events";
import type { ProductFamily } from "../radar/products";
import { fullPlaceName } from "../us-states-in-text";
import { deviceZone, timePrefsVersion } from "../clock";
import { fmtIn, shortZone } from "../weather/view";
import { airAdvice, type AirAdvice } from "./advice";
import { BROADCAST_EVENTS, type BroadcastEvent } from "./warnings";
import { AIR, airColors, airKind, inkOn, KINDS, readable, stationPlate, type KindColors, type Plate } from "./kinds";
import { timeLeftPct } from "./lead";
import type { BoxPlace, BroadcastLook } from "./look";
import { DEFAULT_LOOK, DEFAULT_TAGLINE } from "./look";
import { isDefault, OWN_BOX_KEYS } from "./look-keys";
import { placeLines, warnedPlaces } from "./places";
import { radarKey, type RadarKey } from "./radar-key";
import { radarAge, type AirSign } from "./sign";
import { midnightWords } from "../midnight";

/** Whether an empty list of warnings means there are none ("ready"), or only that they haven't loaded or couldn't be. */
export type WarningsState = "ready" | "loading" | "failed";

/** A word or two in bold inside a line: "**3** Tornado". */
export interface Run {
  text: string;
  bold: boolean;
}
export const runs = (text: string): Run[] =>
  text
    .split("**")
    .map((part, i) => ({ text: part.trim(), bold: i % 2 === 1 }))
    .filter((r) => r.text);

export interface AirLead {
  id: string;
  colors: KindColors;
  /** "National Weather Service", with the words that go with it for the worst ones. */
  source: string;
  official: boolean;
  name: string;
  /** Best first; the first that fits is shown. */
  places: string[];
  /** "Until" and "6:00 PM"; the time is null without one ("Until further notice"). */
  until: { label: string; time: string | null } | null;
  left: string;
  pct: number | null;
  advice: AirAdvice | null;
}

export interface AirTick {
  /** Changes with every turn. */
  key: string;
  color: string | null;
  name: string;
  /** Best first, like `places`. */
  texts: string[];
  /** "2 of 21". */
  count: string;
}

export interface AirModel {
  dark: boolean;
  sign: { kind: Exclude<AirSign, "live" | null>; word: string; detail: string; /** What's on the map is still to come: that has to be read on a phone too. */ large?: boolean } | null;
  /** "LIVE", beside the station's tag line. */
  live: { word: string; /** Off for a moment: the loop is showing a forecast. */ on: boolean } | null;
  station: { name: string; tag: string; plate: Plate; /** Null: the app's own icon. */ logo: string | null } | null;
  lead: AirLead | null;
  /** The place, and whether it has warnings, when none leads. */
  place: { title: string; status: Run[]; /** A warning of Canada's across the border, after the place's own words. */ across?: Run[]; alarm: boolean } | null;
  /** A box of the person's own: their words or the place in the colours they chose. */
  own: { title: string; line: string; bar: string; fill: string; opacity: number; ink: string; halo: string | null; size: number; square: boolean; compact: boolean } | null;
  counts: { label: string; items: { color: string; runs: Run[] }[]; note: Run[] | null } | null;
  ticker: { mode: "one"; tick: AirTick } | { mode: "scroll"; ticks: AirTick[]; seconds: number } | null;
  tickerLook: { label: string; labelInk: string; fill: string | null; ink: string; soft: string; large: boolean };
  /** The person's own message. */
  message: string[] | null;
  /** Null in the Pro view, whose panels say it themselves. */
  radar: { label: string; age: string; /** Every label the loop will show, so nothing moves while it plays. */ labels: string[]; ages: string[]; key: RadarKey } | null;
  clock: { time: string; zone: string; date: string } | null;
  credit: string;
  boxAt: BoxPlace;
}

// ── Times ───────────────────────────────────────────────────────────────────

/** The picture is worked out again with every frame of the loop, and a new formatter costs more than all the rest of it. */
const formats = new Map<string, Intl.DateTimeFormat>();
function format(zone: string | undefined, opts: Intl.DateTimeFormatOptions, locale: string | undefined): Intl.DateTimeFormat {
  const key = `${timePrefsVersion()}|${zone ?? ""}|${locale ?? ""}|${Object.entries(opts).join()}`;
  let f = formats.get(key);
  if (!f) {
    if (formats.size > 60) formats.clear();
    formats.set(key, (f = fmtIn(zone, opts, locale)));
  }
  return f;
}

/** "6:00 PM" in the zone, in the clock people chose. */
export const airTime = (at: number, zone: string | undefined, t: Translator) => format(zone, { hour: "numeric", minute: "2-digit" }, t.locale).format(at).replace(/\s/g, " ");
/** "May 17, 2019". */
export const airDate = (at: number, zone: string | undefined, t: Translator) => format(zone, { month: "long", day: "numeric", year: "numeric" }, t.locale).format(at);
const dayKey = (at: number, zone: string | undefined) => format(zone, { year: "numeric", month: "numeric", day: "numeric" }, "en-US").format(at);
const weekday = (at: number, zone: string | undefined, t: Translator) => format(zone, { weekday: "short" }, t.locale).format(at).replace(/^mar$/, "martes"); // "hasta el mar" is as far as the sea

/** `year`: for an old storm, whose date says which year it was. */
export function airClock(now: number, zone: string | undefined, t: Translator, year = false) {
  const zoned = format(zone, { hour: "numeric", minute: "2-digit", timeZoneName: "short" }, t.locale).formatToParts(now);
  return {
    time: airTime(now, zone, t),
    zone: shortZone(zoned.find((p) => p.type === "timeZoneName")?.value ?? "", zone ?? deviceZone()),
    date: format(zone, { weekday: "short", month: "short", day: "numeric", ...(year && { year: "numeric" }) }, t.locale).format(now),
  };
}

/** "20 min left", "2 h 35 min left". */
export function leftText(end: number, now: number, t: Translator): string {
  const min = Math.floor((end - now) / 60_000);
  // Long over by this clock and still in effect: that clock is wrong, and its end says enough.
  if (min < -2) return "";
  if (min < 1) return t("Ending now");
  if (min < 60) return t("{n} min left", { n: min });
  const h = Math.floor(min / 60);
  if (h >= 48) return t("{n} days left", { n: Math.floor(h / 24) });
  return h >= 24 || min % 60 === 0 ? t("{h} h left", { h }) : t("{h} h {m} min left", { h, m: min % 60 });
}

export function ageText(time: number, now: number, t: Translator): string {
  const { unit, n } = radarAge(time, now);
  if (unit === "now") return t("Now");
  if (unit === "min") return t("{n} min ago", { n });
  if (unit === "ahead") {
    const [h, m] = [Math.floor(n / 60), n % 60];
    return n < 90 ? t("In {n} min", { n }) : m ? t("In {h} h {m} min", { h, m }) : t("In {h} h", { h });
  }
  return unit === "hours" ? t("{n} h ago", { n }) : t("{n} days ago", { n });
}

// ── Names ───────────────────────────────────────────────────────────────────

/** The name to show: emergencies and particularly dangerous situations by their own names. */
export function airName(a: Pick<WeatherAlert, "event" | "tags"> & Partial<Pick<WeatherAlert, "source" | "severity">>, t: Translator): string {
  const name = nameAlone(a, t);
  return a.tags.includes("PDS") && !a.tags.some((tag) => / EMERGENCY$/.test(tag)) ? t("PDS {event}", { event: name }) : name;
}

/** "Red: Tornado Warning": Canada's color in words too. */
const colored = (color: string | null, event: string, t: Translator) => (color ? t("{color}: {event}", { color: t(color), event: eventName(t.lang, event) }) : eventName(t.lang, event));

/** Who says so. An unofficial warning never stands under the Weather Service's name. */
function sourceOf(a: Pick<WeatherAlert, "source" | "sender" | "tags">, t: Translator): { source: string; official: boolean } {
  if (a.source === "spotter") return { source: t("From a spotter, not official"), official: false };
  const source = (a.source ?? "nws") === "nws" ? t("National Weather Service") : a.source === "eccc" ? "Environment Canada" : a.sender;
  // "PDS" in the name says little to most viewers: the words themselves beside it.
  return { source: a.tags.includes("PDS") ? `${source}: ${t("particularly dangerous situation")}` : source, official: true };
}

const COUNT_WORDS: Record<BroadcastEvent, string> = {
  "Tornado Warning": "**{n}** Tornado",
  "Extreme Wind Warning": "**{n}** Extreme wind",
  "Severe Thunderstorm Warning": "**{n}** Severe",
  "Flash Flood Warning": "**{n}** Flash flood",
};
/** For the short codes in the ticker. */
const CODES: Record<BroadcastEvent, string> = { "Tornado Warning": "TOR", "Extreme Wind Warning": "EWW", "Severe Thunderstorm Warning": "SVR", "Flash Flood Warning": "FFW" };

/** What's known of warnings around the place or in the scene's view while none leads. */
export interface Nearby {
  /** The list is an archive's (AlertsResponse.from), so none doesn't mean there are none. */
  standsIn?: boolean;
  /** The list is old, which means the same. */
  old?: boolean;
  warnings: number;
  /** Another kind in effect there: "Winter Storm Warning". */
  other: string | null;
  /** Of one of Canada's: "Orange". */
  color?: string | null;
  /** Every kind was looked at, not only storm warnings, and there is none. */
  all: boolean;
  /** Any of it is in the U.S. "loading", "failed": nobody has said yet, or can't, whether the place is. */
  covered: boolean | "loading" | "failed";
  /** It is in Germany, and warnings of its weather service are on the map. */
  theirs?: boolean;
  /** It is in Canada: whether its weather service's list is here, which says it then. */
  canada?: WarningsState;
  /** One of Canada's across the border from it, which the map shows (lead.ts `acrossBorder`). */
  across?: WeatherAlert | null;
}

export interface AirInput {
  t: Translator;
  /** The person's 12 or 24-hour clock and time zone (hooks/use-time-prefs.ts): with another choice every time is said anew. */
  times?: string;
  timeZone?: string;
  /** The moment on air: now, or the archive's. */
  now: number;
  /** A dark map or a satellite one: light letters for what stands on it. */
  dark: boolean;
  sign: AirSign;
  station: { name: string; tagline: string; accent: string; /** Its picture as a data: URL; without one the app's icon. */ logo?: string | null };
  parts: { bug: boolean; clock: boolean; counts: boolean; lower: boolean; ticker: boolean };
  look: BroadcastLook;
  radar: { family: ProductFamily; /** Where the picture on screen comes from, for its colours. */ tileUrl: string | null; frame: AirFrame | null; frames: readonly AirFrame[]; /** It can't be loaded. */ failed?: boolean; /** No radar reaches there. */ none?: boolean; /** Canada's radars are in it (NOAA's mosaic has them). */ canada?: boolean } | null;
  /** The warnings in effect (broadcastWarnings). */
  warnings: readonly WeatherAlert[];
  state: WarningsState;
  lead: WeatherAlert | null;
  /** The leading warning's text, when it arrived without. */
  leadText?: string | null;
  /** The place on air, "Culbertson, NE", or the scene's name. */
  place: string;
  /** A scene is on: its name takes the place of the person's own title. */
  scene?: boolean;
  /** What's known about the place itself when no warning leads. */
  nearby: Nearby;
  /** Whose turn it is in the ticker, and its text when it arrived without. */
  turn: number;
  turnText?: string | null;
  /** The credits of what's on the map, in plain words, as the map gives them. */
  credits?: readonly string[];
}

export interface AirFrame {
  time: number;
  kind: "radar" | "forecast" | "extrapolated";
  /** Some of it is striped: what gets there comes from beyond the radar. */
  striped?: boolean;
  /** Its time is only about right. */
  approximate?: boolean;
}

/** The clock says which time zone the picture's times are in. While it's off, one other time does: the radar's, or without one the warnings' (`before`: nobody said it yet). */
const zoneBeside = (i: AirInput, before: boolean) => (i.parts.clock || !before ? "" : ` ${airClock(i.now, i.timeZone, i.t).zone}`.trimEnd());

const frameTime = (f: AirFrame, i: AirInput) => `${f.approximate ? "~" : ""}${airTime(f.time, i.timeZone, i.t)}${zoneBeside(i, true)}`;
const frameLabel = (f: AirFrame, i: AirInput) => {
  const time = frameTime(f, i);
  return f.kind === "forecast" ? i.t("Forecast {time}", { time }) : f.kind === "extrapolated" ? i.t(f.striped ? "Extrapolated {time}. Striped: unknown" : "Extrapolated {time}", { time }) : i.t("Radar {time}", { time });
};

/** Said shorter in the line's own words: the basemap and the radar. */
const OWN_CREDIT = /OpenStreetMap|CARTO|MapTiler|Overture|^NEXRAD via|^Radar: NOAA/;
/** Who made what is on the map: our own has no company's name on it, only with some of CARTO's tiles in it. Before the map says anything, today's usual one. */
function mapMakers(credits: readonly string[]): string {
  const by = (who: string) => credits.some((c) => c.includes(who));
  if (by("MapTiler")) return "OpenStreetMap, MapTiler";
  return ["OpenStreetMap", by("Overture") && "Overture", (by("CARTO") || !by("OpenStreetMap")) && "CARTO"].filter(Boolean).join(", ");
}
const CANADA_CREDIT = "Environment and Climate Change Canada";
const creditLine = (credits: readonly string[], canada: boolean, archive: boolean, t: Translator) => {
  const others = credits.filter((c) => !OWN_CREDIT.test(c));
  // NOAA's credit names Canada everywhere; here only with its radars in the picture, and once.
  return [t("Map © {map}, radar NOAA", { map: mapMakers(credits) }), ...(archive ? [t("warnings from the Iowa State University archive")] : []), ...(canada && !others.some((c) => c.includes(CANADA_CREDIT)) ? [CANADA_CREDIT] : []), ...others].join(", ");
};

/** The article Spanish puts before a time: "hasta la 1:00", "hasta las 5:45". Nothing in English. */
const article = (time: string, t: Translator) => (t.lang !== "es" ? "" : /^1\D/.test(time) ? "la" : "las");
/** A time inside a sentence. */
export const timeWords = (time: string, t: Translator) => [article(time, t), time].filter(Boolean).join(" ");

/** What stands above a large time: "Until", "Until Wed". */
function beforeTime(word: string, day: string, time: string, t: Translator): string {
  return [word, day && t.lang === "es" ? `el ${day}` : day || article(time, t)].filter(Boolean).join(" ");
}

/** Two warnings share some ground: a corner of one is inside the other. Where one has no outline: they are for the same county, or zone. */
function meets(a: WeatherAlert, b: WeatherAlert): boolean {
  if (!a.geometry || !b.geometry) {
    const areas = new Set(a.areaDesc.split(/;\s*/).filter(Boolean));
    return b.areaDesc.split(/;\s*/).some((area) => areas.has(area));
  }
  const cornerIn = (x: WeatherAlert, y: WeatherAlert) => (x.geometry?.type === "MultiPolygon" ? x.geometry.coordinates.flat(2) : (x.geometry?.coordinates.flat(1) ?? [])).some((p) => geometryContains(y.geometry, { lon: p[0]!, lat: p[1]! }));
  return cornerIn(a, b) || cornerIn(b, a);
}

/** For an end at midnight, the day that ends with it: "today", "Friday"; null for any other time. */
export function midnightOf(end: number, now: number, zone: string | undefined, t: Translator): string | null {
  if (!Number.isFinite(end) || format(zone, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }, "en-US").format(end) !== "00:00") return null;
  return dayKey(end - 1, zone) === dayKey(now, zone) ? "today" : format(zone, { weekday: "long" }, t.locale).format(end - 1);
}

function leadModel(a: WeatherAlert, i: AirInput): AirLead {
  const { t, now, timeZone } = i;
  const begins = startsAt(a, now);
  const end = Date.parse(a.ends ?? a.expires);
  const at = begins ?? end;
  const midnight = begins == null ? midnightOf(end, now, timeZone, t) : null;
  // "Until midnight" over a large "tonight" or "Friday".
  const [untilMidnight, night] = t.lang === "es" ? ["Hasta la medianoche", midnight === "today" ? "de hoy" : `del ${midnight}`] : ["Until midnight", midnight === "today" ? "tonight" : midnight];
  const until = openEnded(a) && begins == null
    ? { label: t("Until further notice"), time: null }
    : midnight
      ? { label: untilMidnight!, time: night + zoneBeside(i, !i.radar) }
      : Number.isFinite(at)
        ? { label: beforeTime(begins == null ? t("Until") : t("From"), dayKey(at, timeZone) === dayKey(now, timeZone) ? "" : weekday(at, timeZone, t), airTime(at, timeZone, t), t), time: airTime(at, timeZone, t) + zoneBeside(i, !i.radar) }
        : null;
  const known = a.event in CODES;
  return {
    id: a.id,
    colors: airColors(a),
    ...sourceOf(a, t),
    name: airName(a, t),
    places: placeLines(warnedPlaces(a, i.leadText), t, { first: i.place.split(",")[0]!.trim(), max: 3 }),
    until,
    left: until?.time && begins == null ? leftText(end, now, t) : "",
    pct: until?.time && begins == null ? timeLeftPct(a, now) : null,
    // Only the kinds with a fixed line in the NWS's words get one.
    advice: known && (a.source ?? "nws") === "nws" ? airAdvice(a, t, i.warnings.some((x) => /^(Flash Flood|Storm Surge) Warning$/.test(x.event) && meets(a, x))) : null,
  };
}

function tickModel(a: WeatherAlert, n: number, i: AirInput, text?: string | null): AirTick {
  const { t, timeZone } = i;
  const end = Date.parse(a.ends ?? a.expires);
  const beside = zoneBeside(i, !i.radar && !(i.lead && i.parts.lower));
  // Without an end that can be read there's only where it is.
  const open = openEnded(a);
  const ends = open || Number.isFinite(end);
  const time = ends && !open ? airTime(end, timeZone, t) + beside : "";
  const day = !time || dayKey(end, timeZone) === dayKey(i.now, timeZone) ? "" : weekday(end, timeZone, t);
  // "hasta la 1:00", "hasta el mié a las 5:45".
  const clock = timeWords(time, t);
  const midnight = midnightOf(end, i.now, timeZone, t);
  const when = open ? t("until further notice").replace(/^(?:until|hasta) /, "") : midnight ? midnightWords(midnight, t.lang) + beside : !day ? clock : t.lang === "es" ? `el ${day} a ${clock}` : `${day} ${clock}`;
  const places = placeLines(warnedPlaces(a, text), t, { max: 1, short: true });
  const code = i.look.tickerCodes && a.event in CODES && a.source !== "eccc" ? (a.tags.some((x) => /EMERGENCY/.test(x)) ? "EMERG" : a.tags.includes("PDS") ? `PDS ${CODES[a.event as BroadcastEvent]}` : CODES[a.event as BroadcastEvent]) : null;
  return {
    key: a.id,
    color: a.source === "eccc" ? airColors(a).line : KINDS[airKind(a) ?? "tor"].line,
    name: code ?? airName(a, t),
    // Where comes before until when, once there's only room for one of them.
    texts: ends ? [...places.map((area) => t("{area}, until {when}", { area, when })), ...places.slice(-1), t("until {when}", { when })] : places.length ? places : [""],
    count: t("{n} of {total}", { n: n + 1, total: i.warnings.length }),
  };
}

/** The ticker shows this many warnings at most before it starts over. */
export const MAX_TICKS = 30;
/** Seconds each one stays, by the ticker's speed. */
export const TICK_SECONDS = { slow: 12, normal: 8, fast: 5 } as const;

/** A message on two lines: where the person put a "|" or a dot between, else as it comes. */
export const messageLines = (message: string): string[] =>
  message
    .split(/\s*[|·•]\s*/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 2);

type Quiet = "failed" | "loading" | "near" | "view" | "abroad" | "theirs" | "other" | "none" | "noStorm";

/** What can be said of the place while no warning leads. The picture and the controls both go by it. */
function quietOf({ state, scene, nearby }: Pick<AirInput, "state" | "scene" | "nearby">): Quiet {
  // A place in Canada goes by Canada's list alone, a view there by both.
  if (state !== "ready" && !(nearby.canada && !scene)) return state;
  if (nearby.warnings) return "near";
  if (nearby.canada && nearby.canada !== "ready") return nearby.canada;
  if (!nearby.canada && (nearby.covered === "loading" || nearby.covered === "failed")) return nearby.covered;
  if (!nearby.canada && !nearby.covered) return nearby.theirs ? "theirs" : "abroad";
  if (!nearby.canada && (nearby.standsIn || nearby.old) && !nearby.other && !nearby.all) return "failed";
  if (!scene && nearby.other) return "other";
  // A view may reach over the border, where we know of no warnings.
  return scene ? "view" : nearby.all ? "none" : "noStorm";
}

/** Canada's own list is what's missing: then its page, not weather.gov. */
const lacksCanada = (i: Pick<AirInput, "nearby">) => i.nearby.canada === "failed";
const unavailable = (i: AirInput) => runs(lacksCanada(i) ? i.t("**Warnings unavailable,** check weather.gc.ca") : i.t("**Warnings unavailable,** check weather.gov"));

/** "Across the border: red, Tornado Warning, Windsor, Ontario", by the first name of a region like "Windsor - Essex - Chatham-Kent". Never alone: beside "Detroit" it would pass for Detroit's. Null while it isn't known whether the place has one of its own. */
function acrossWords(i: Pick<AirInput, "t" | "state" | "scene" | "nearby">): string | null {
  const { t, nearby } = i;
  const a = nearby.across;
  if (!a || ["failed", "loading", "abroad", "theirs"].includes(quietOf(i))) return null;
  const color = canadaColor(a);
  const event = alertName(t.lang, a);
  const area = a.areaDesc.split(/;| - /)[0]!.trim();
  const place = placeLines({ ...warnedPlaces(a), areas: area ? [area] : [] }, t, { max: 1 })[0] || "Canada";
  return t("Across the border: **{event},** {place}", { event: color ? `${t(color).toLowerCase()}, ${event}` : event, place });
}

function statusRuns(i: AirInput): Run[] {
  const { t, nearby } = i;
  const name = i.place.split(",")[0]!.trim();
  switch (quietOf(i)) {
    case "failed": return unavailable(i);
    case "loading": return runs(t("Loading warnings"));
    case "near": return runs(t.plural(nearby.warnings, "**{n} storm warning** nearby", "**{n} storm warnings** nearby"));
    case "view": return runs(nearby.canada ? t("No severe storm warnings in view") : t("No U.S. severe storm warnings in view"));
    case "abroad": return runs(t("Warnings are for the U.S. only"));
    case "theirs": return runs(t("On the map: Germany's warnings"));
    case "other": return runs(`**${colored(nearby.color ?? null, nearby.other!, t)}**`);
    case "none": return runs(t("No warnings for {place}", { place: name }));
    case "noStorm": return runs(t("No severe storm warnings for {place}", { place: name }));
  }
}

/** The same for the controls, with what happens next: title and line. `place`: the place's or the scene's short name. */
export function quietWords(i: Pick<AirInput, "t" | "state" | "scene" | "nearby">, place: string): [title: string, line: string] {
  const { t } = i;
  const across = acrossWords(i)?.replaceAll("**", "");
  const [title, line] = ownWords(i, place);
  return [title, across ? `${across}. ${t("To have it lead, click it on the map.")}` : line];
}

function ownWords(i: Pick<AirInput, "t" | "state" | "scene" | "nearby">, place: string): [title: string, line: string] {
  const { t, nearby } = i;
  const next = t("A storm warning that starts comes on by itself.");
  switch (quietOf(i)) {
    case "failed": return [t("Warnings couldn't be loaded"), t("Trying again. The picture says so too.")];
    case "loading": return [t("Warnings are loading"), t("The picture says so too.")];
    case "near": return [t.plural(nearby.warnings, "**{n} storm warning** nearby", "**{n} storm warnings** nearby").replaceAll("**", ""), place];
    case "view": return [nearby.canada ? t("No severe storm warnings in view") : t("No U.S. severe storm warnings in view"), next];
    case "abroad": return [t("Warnings are for the U.S. only"), t("There may be one for {place}. The picture says so too.", { place })];
    case "theirs": return [t("On the map: Germany's warnings"), t("They are only drawn: none of them comes on by itself.")];
    case "other": return [t("{event}: {place}", { event: colored(nearby.color ?? null, nearby.other!, t), place }), t("To have it lead, click it on the map.")];
    case "none": return [t("No warnings for {place}", { place }), next];
    case "noStorm": return [t("No severe storm warnings for {place}", { place }), next];
  }
}

export function airModel(i: AirInput): AirModel {
  const { t, parts, look, state } = i;
  const lead = parts.lower && i.lead ? leadModel(i.lead, i) : null;
  const status = statusRuns(i);
  const beyond = acrossWords(i);
  const across = beyond ? runs(beyond) : undefined;

  // The person's own box: their words, or the place in colours, a size or a shape they chose.
  const title = i.scene ? "" : look.lowerTitle.trim();
  const line = look.lowerSubtitle.trim();
  const boxed = parts.lower && !lead && !isDefault(look, OWN_BOX_KEYS);
  const ink = readable(look.lowerText, look.lowerBg);
  const own = boxed
    ? {
        title: title || fullPlaceName(i.place),
        line: line || (title || across ? "" : status.map((r) => r.text).join(" ")),
        bar: look.lowerColor ?? i.station.accent,
        fill: look.lowerBg,
        opacity: look.lowerOpacity,
        ink,
        // Letters on a box one can see the map through need an edge to stay readable.
        halo: look.lowerOpacity < 0.75 ? inkOn(ink) : null,
        size: { s: 0.82, m: 1, l: 1.22 }[look.lowerSize],
        square: look.lowerSquare,
        compact: look.lowerCompact,
      }
    : null;
  // The strip keeps saying where this is and whether there are warnings, unless the box says both. What's across the border has no room in the box.
  const place = parts.lower && !lead && !(own && !title && !line && !across) ? { title: own && !title ? "" : fullPlaceName(i.place), status, ...(across && { across }), alarm: quietOf(i) === "failed" } : null;

  const known = state === "ready";
  const items = BROADCAST_EVENTS.map((e) => ({ color: KINDS[airKind({ event: e, tags: [] })!].line, n: i.warnings.filter((w) => w.event === e && w.source !== "eccc").length, words: COUNT_WORDS[e] }))
    .filter((c) => c.n > 0)
    .map((c) => ({ color: c.color, runs: runs(t(c.words, { n: c.n })) }));
  // One of Canada's that leads goes on while its list can't be had.
  const failed = state === "failed" || (!!lead && i.lead?.source === "eccc" && lacksCanada(i));
  const note = failed ? unavailable(i) : state === "loading" ? runs(t("Loading warnings")) : null;
  // With nothing to count, the ticker's own switch is reason enough to say why, and so is a warning that still leads
  // when the list is old; but only once, and the place says it already.
  const told = !!place || !!(own && !title && !line);
  const wanted = items.length && !failed ? parts.counts : (parts.counts || parts.ticker || (failed && !!lead)) && !told;
  const counts = wanted ? { label: note ? "" : t("U.S. warnings"), items: note ? [] : items, note: note ?? (items.length ? null : runs(t("None in effect"))) } : null;

  const message = parts.ticker && look.tickerMessage.trim() ? messageLines(look.tickerMessage) : null;
  const shown = known ? i.warnings.slice(0, MAX_TICKS) : [];
  let ticker: AirModel["ticker"] = null;
  if (parts.ticker && (shown.length || message) && !(message && !shown.length)) {
    const own: AirTick[] = message ? [{ key: "message", color: null, name: message.join("  "), texts: [""], count: "" }] : [];
    if (look.tickerMode === "scroll") {
      const ticks = [...own, ...shown.map((a, n) => tickModel(a, n, i))];
      const chars = ticks.reduce((n, x) => n + x.name.length + x.texts[0]!.length + 8, 0);
      ticker = { mode: "scroll", ticks, seconds: Math.round(Math.max(30, chars / 9) * { slow: 1.6, normal: 1, fast: 0.6 }[look.tickerSpeed]) };
    } else {
      const turn = i.turn % (own.length + shown.length);
      ticker = { mode: "one", tick: own.length && turn === 0 ? own[0]! : tickModel(shown[turn - own.length]!, turn - own.length, i, i.turnText) };
    }
  }

  const fill = look.tickerBg === DEFAULT_LOOK.tickerBg ? null : look.tickerBg;
  const base = fill ?? AIR.navy;
  const frame = i.radar?.frame ?? null;
  const words = { replay: t("REPLAY"), paused: t("PAUSED"), held: t("PICTURE HELD") };
  const kind = i.sign === "live" ? null : i.sign;
  /** The loop was stopped on an hour that's still to come. */
  const ahead = !!frame && frame.kind !== "radar" && (kind === "paused" || kind === "held");
  return {
    dark: i.dark,
    sign: kind && {
      kind,
      ...(ahead && { large: true }),
      word: ahead && kind === "paused" ? t("FORECAST") : words[kind],
      detail: ahead ? `${kind === "held" ? `${t("forecast")} ` : ""}${frameTime(frame, i)}` : kind === "replay" ? airDate(frame?.time ?? i.now, i.timeZone, t) : kind === "paused" && frame ? frameLabel(frame, i).replace(/^./, (c) => c.toLowerCase()) : "",
    },
    live: i.sign === "live" ? { word: t("LIVE"), on: !frame || frame.kind === "radar" } : null,
    station: parts.bug ? { name: i.station.name || "Storm Central", tag: i.station.tagline === DEFAULT_TAGLINE ? t(DEFAULT_TAGLINE) : i.station.tagline, plate: stationPlate(i.station.accent, look.plate), logo: i.station.logo ?? null } : null,
    lead,
    place,
    own,
    counts,
    ticker,
    tickerLook: {
      label: look.tickerLabel.trim(),
      labelInk: readable(look.tickerLabelColor ?? AIR.soft, base),
      fill,
      ink: readable(look.tickerText, base),
      soft: look.tickerText === DEFAULT_LOOK.tickerText && !fill ? AIR.soft : readable(look.tickerText, base),
      large: look.tickerLarge,
    },
    // On its own only when there are no warnings to take turns with.
    message: message && !ticker && look.tickerQuiet ? message : null,
    radar: i.radar && {
      label: frame ? frameLabel(frame, i) : i.radar.none ? t("No radar here") : i.radar.failed ? t("Radar unavailable") : t("Loading radar"),
      age: frame ? ageText(frame.time, i.now, t) : "",
      labels: i.radar.frames.map((f) => frameLabel(f, i)),
      ages: i.radar.frames.map((f) => ageText(f.time, i.now, t)),
      key: radarKey(i.radar.family, i.radar.tileUrl, t),
    },
    clock: parts.clock ? airClock(i.now, i.timeZone, t, i.sign === "replay") : null,
    credit: creditLine(i.credits ?? [], !!i.radar?.canada || !!i.nearby.across || i.warnings.some((w) => w.source === "eccc") || !!i.nearby.canada, !!i.nearby.standsIn, t),
    boxAt: look.boxAt,
  };
}
