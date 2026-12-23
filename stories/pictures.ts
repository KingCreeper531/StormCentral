/**
 * The pictures of our own stories: for each, the official map that fits what it is about and the day it is about,
 * fetched while the story is new, made smaller (studio.ts) and kept with it, so it still shows that moment a week
 * later. For the bigger storms a radar map of that hour goes into the text.
 *
 * A picture has to say something: no maps with nothing on them, none of a storm somewhere else. Anything that goes
 * wrong means one picture less, never a story less.
 */
import { createHash } from "node:crypto";
import { PICTURE_WORDS, type PictureTopic, type StoredPicture } from "../src/lib/feeds/news-pictures";
import { parseCurrentStorms, stormNumber } from "../src/lib/feeds/tropical-parse";
import type { Briefing } from "./collect";
import { boxOf, reaches, statesIn } from "./places";
import type { Drawn, Original, Size, Studio } from "./studio";
import { LEVELS, winterMap, wpcTime, type Severity } from "./winter-map";
import type { Story } from "./write";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const iso = (ms: number) => new Date(ms).toISOString();
/** "20261223" and "202612230100" in UTC. */
const ymd = (ms: number) => iso(ms).slice(0, 10).replaceAll("-", "");
const ymdhm = (ms: number) => iso(ms).slice(0, 16).replace(/[-:T]/g, "");

export type Get = (url: string) => Promise<Response>;

/** What a story needs to have for its pictures. */
export type Told = Pick<Story, "headline" | "dek" | "topic" | "region" | "importance" | "paragraphs">;

/** A picture found, not drawn yet. */
export interface Found {
  /** What makes it this picture: its address, and the time when the address always shows the newest. */
  key: string;
  original: Original;
  words: PictureTopic;
  vars: Record<string, string>;
  credit: string;
  creditUrl: string;
}

const TYPES = ["image/png", "image/gif", "image/jpeg", "image/webp"] as const;
const MAX_BYTES = 8_000_000;

/** Downloads a picture; null when there is none at that address. */
export async function fetchPicture(get: Get, url: string): Promise<Original | null> {
  const res = await get(url);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${new URL(url).host} ${res.status}`);
  const type = TYPES.find((t) => res.headers.get("content-type")?.startsWith(t));
  if (!type) throw new Error(`${new URL(url).host} sent no picture`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (!bytes.length || bytes.length > MAX_BYTES) throw new Error(`A picture of ${bytes.length} bytes`);
  return { type, bytes };
}

// ─── Which day a story is about ─────────────────────────────────────────────

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

/** The day the outlooks call Day 1 at `now`, as a UTC date at midnight: they run from morning to morning, and the night's outlook is still the day before's. */
export const outlookDay1 = (now: number) => Math.floor((now - 6 * HOUR) / DAY) * DAY;

/**
 * 1 to 3: which of the outlook days a story is about, by the weekday it names ("Severe storms return Tuesday"), or
 * today. "Through Thursday" and "since Monday" are not the day it's about. Null: a day too far off for the outlooks.
 */
export function outlookDay(story: Pick<Told, "headline" | "dek">, now: number): number | null {
  const today = new Date(outlookDay1(now)).getUTCDay();
  for (const text of [story.headline, story.dek]) {
    if (/\b(tonight|today|this (morning|afternoon|evening)|now|in effect)\b/i.test(text)) return 1;
    const m = new RegExp(`(?<!\\b(?:through|until|since|by|after|from|early)\\s)\\b(${WEEKDAYS.join("|")})\\b`, "i").exec(text);
    if (!m) continue;
    const ahead = (WEEKDAYS.indexOf(m[1]!.toLowerCase()) - today + 7) % 7;
    // Yesterday's name reads as six days ahead: a story that looks back, still about now.
    return ahead === 6 ? 1 : ahead <= 2 ? ahead + 1 : null;
  }
  return 1;
}

// ─── The maps ───────────────────────────────────────────────────────────────

const SPC = "https://www.spc.noaa.gov/products/outlook/archive";
/** When each day's outlooks come out (UTC hour), and the hour in their file's name. The morning ones come an hour earlier in summer, under another name. */
const ISSUES: Record<number, [hour: number, name: string][]> = {
  1: [[1, "0100"], [6, "1200"], [13, "1300"], [16.5, "1630"], [20, "2000"]],
  2: [[6, "0600"], [7, "0700"], [17.5, "1730"]],
  3: [[7.5, "0730"], [8.5, "0830"], [19.5, "1930"]],
};

/** The pages of the outlooks for `day` that were out at `now`, newest first: the archive keeps each with its map (`_prt.png`). */
export function outlookPages(day: number, now: number): string[] {
  const midnight = Math.floor(now / DAY) * DAY;
  return [midnight, midnight - DAY]
    .flatMap((d) => (ISSUES[day] ?? []).map(([hour, name]) => ({ at: d + hour * HOUR, page: `${SPC}/${ymd(d).slice(0, 4)}/day${day}otlk_${ymd(d)}_${name}` })))
    .filter((o) => o.at <= now)
    .sort((a, b) => b.at - a.at)
    .slice(0, 4)
    .map((o) => o.page);
}

const RISKS = ["Marginal", "Slight", "Enhanced", "Moderate", "High"];

async function severeMap(story: Told, b: Briefing, now: number, get: Get): Promise<Found | null> {
  const day = outlookDay(story, now);
  const risk = day === 1 ? b.outlook?.day1.risk : day === 2 ? b.outlook?.day2 : day === 3 ? b.outlook?.day3 : null;
  const level = RISKS.findIndex((r) => risk?.startsWith(r));
  if (!day || level < 0) return null;
  for (const page of outlookPages(day, now)) {
    const original = await fetchPicture(get, `${page}_prt.png`);
    if (!original) continue;
    const vars = { date: iso(outlookDay1(now) + (day - 1) * DAY).slice(0, 10), risk: `${RISKS[level]} (${level + 1} of 5)` };
    return { key: page, original, words: "severe", vars, credit: "NOAA/NWS Storm Prediction Center", creditUrl: `${page}.html` };
  }
  return null;
}

const MAPS = "https://mapservices.weather.noaa.gov/vector/rest/services";
const IEM = "https://mesonet.agron.iastate.edu";
const RAIN_RISKS = ["Marginal", "Slight", "Moderate", "High"];

async function shapesOf<P>(get: Get, layer: string, fields: string): Promise<Severity<P>[]> {
  const res = await get(`${MAPS}/${layer}/query?where=1%3D1&outFields=${fields}&outSR=4326&geometryPrecision=2&maxAllowableOffset=0.03&f=geojson`);
  if (!res.ok) throw new Error(`mapservices.weather.noaa.gov ${res.status}`);
  const { features } = (await res.json()) as { features?: Severity<P>[] };
  // A failed query is an error in a good answer: read as "no risk", that would be wrong.
  if (!Array.isArray(features)) throw new Error("mapservices.weather.noaa.gov sent no shapes");
  return features.filter((f) => f.geometry);
}

/** "2026-12-23 01:00:00", in UTC. */
const utc = (s: string | undefined) => Date.parse(`${s?.replace(" ", "T")}Z`);

async function rainMap(story: Told, now: number, get: Get): Promise<Found | null> {
  const day = outlookDay(story, now);
  if (!day) return null;
  // These outlooks change over at another hour than the storm ones, so the one that covers the afternoon the story is about is looked up.
  const about = Math.max(now, outlookDay1(now) + (day - 1) * DAY + 18 * HOUR);
  for (const n of [day, day + 1]) {
    const areas = await shapesOf<{ outlook?: string; start_time?: string; end_time?: string }>(get, `hazards/wpc_precip_hazards/MapServer/${n - 1}`, "outlook,start_time,end_time");
    if (areas.some((f) => utc(f.properties?.start_time) <= about && about < utc(f.properties?.end_time))) return rainOutlook(story, now, get, n, areas);
  }
  return null;
}

async function rainOutlook(story: Told, now: number, get: Get, day: number, areas: Severity<{ outlook?: string; start_time?: string }>[]): Promise<Found | null> {
  const levelOf = (f: (typeof areas)[number]) => RAIN_RISKS.findIndex((r) => f.properties?.outlook?.startsWith(r));
  const risky = areas.filter((f) => levelOf(f) >= 0);
  if (!reaches(risky.map((f) => f.geometry), statesIn(`${story.headline} ${story.dek} ${story.region}`))) return null;
  const level = Math.max(...risky.map(levelOf));
  // Their maps of a past moment aren't kept anywhere we can reach; Iowa State University draws the same outlook for any time.
  const url = `${IEM}/plotting/auto/plot/220/which:${day}E::cat:categorical::t:state::csector:conus::valid:${iso(now).slice(0, 10)}%20${iso(now).slice(11, 16).replace(":", "")}::_r:t::dpi:100.png`;
  const original = await fetchPicture(get, url);
  if (!original) return null;
  // They run from morning to morning too; the night's starts after midnight and is still the day before's.
  const vars = { date: iso(utc(areas[0]!.properties?.start_time) - 12 * HOUR + 1).slice(0, 10), risk: `${RAIN_RISKS[level]} (${level + 1} of 4)` };
  return { key: url, original, words: "rain", vars, credit: "Iowa Environmental Mesonet, data NWS Weather Prediction Center", creditUrl: url };
}

/** The least that counts as trouble on the winter map: "Minor impacts". */
const LEAST_WINTER = 1;

async function snowMap(story: Told, now: number, get: Get): Promise<Found | null> {
  const day = outlookDay(story, now);
  if (!day) return null;
  const areas = await shapesOf<{ impact?: string; start_time?: string; end_time?: string }>(get, `outlooks/wpc_wssi/MapServer/${day}`, "impact,start_time,end_time");
  const levelOf = (f: (typeof areas)[number]) => LEVELS.findIndex((l) => l.id === f.properties?.impact);
  const trouble = areas.filter((f) => levelOf(f) >= LEAST_WINTER);
  if (!reaches(trouble.map((f) => f.geometry), statesIn(`${story.headline} ${story.dek} ${story.region}`))) return null;
  const [from, to] = [wpcTime(areas[0]?.properties?.start_time), wpcTime(areas[0]?.properties?.end_time)];
  if (!from || !to || to < now) return null;
  const original: Original = { type: "image/svg+xml", bytes: new TextEncoder().encode(winterMap(areas, from, to)) };
  const vars = { time: iso(from), end: iso(to), risk: LEVELS[Math.max(...trouble.map(levelOf))]!.name };
  return { key: `wssi ${day} ${from}`, original, words: "winter", vars, credit: "Storm Central, data NOAA/NWS Weather Prediction Center", creditUrl: "https://www.wpc.ncep.noaa.gov/wwd/wssi/wssi.php" };
}

/** Every watch, warning and advisory in the country. Its address always shows the newest, so this copy is the only one of that moment. */
async function warningsMap(now: number, get: Get): Promise<Found | null> {
  const url = "https://www.weather.gov/wwamap/png/US.png";
  const original = await fetchPicture(get, url);
  return original && { key: `${url} ${now}`, original, words: "warnings", vars: { time: iso(now) }, credit: "National Weather Service", creditUrl: "https://www.weather.gov/" };
}

async function tropicalMap(story: Told, now: number, get: Get): Promise<Found | null> {
  const words = `${story.headline} ${story.dek}`.toLowerCase();
  const res = await get("https://www.nhc.noaa.gov/CurrentStorms.json");
  const storms = res.ok ? (parseCurrentStorms(await res.json()) ?? []) : [];
  const storm = storms.find((s) => s.name.length > 2 && words.includes(s.name.toLowerCase()));
  const advisory = parseInt(storm?.advisory?.number ?? "", 10);
  if (storm && Number.isFinite(stormNumber(storm.id)) && advisory > 0) {
    const id = storm.id.toUpperCase();
    const url = `https://www.nhc.noaa.gov/archive/${id.slice(-4)}/graphics/${id}/${id}_5day_cone_${String(advisory).padStart(2, "0")}.png`;
    const original = await fetchPicture(get, url);
    const time = storm.advisory?.issued ?? iso(now);
    if (original) return { key: url, original, words: "cone", vars: { storm: storm.title, time }, credit: "NOAA/NWS National Hurricane Center", creditUrl: url };
  }
  // No storm with a name: where one could form, unless the outlook says nowhere.
  const pacific = /\bpacific\b/.test(words);
  const outlook = (await (await get(`https://www.nhc.noaa.gov/xml/TWO${pacific ? "EP" : "AT"}.xml`)).text()).replace(/<br\s*\/?>/gi, " ").replace(/\s+/g, " ");
  if (!/form/i.test(outlook) || /not expected during the next (7|seven) days/i.test(outlook)) return null;
  for (let slot = Math.floor((now - 2 * HOUR) / (6 * HOUR)) * 6 * HOUR, tries = 0; tries < 3; slot -= 6 * HOUR, tries++) {
    const url = `https://www.nhc.noaa.gov/archive/xgtwo/responsive/${ymdhm(slot)}/resize/xgtwo_${pacific ? "pac" : "atl"}_7d0_w1024.png`;
    const original = await fetchPicture(get, url);
    if (original) return { key: url, original, words: "tropics", vars: { time: iso(slot) }, credit: "NOAA/NWS National Hurricane Center", creditUrl: url };
  }
  return null;
}

/** On a radar map with less than this in color there is nothing to see. */
const LEAST_RADAR = 0.015;

/** The radar over the story's states, minutes before it was written. */
async function radarMap(story: Told, now: number, get: Get, studio: Studio): Promise<Found | null> {
  const box = boxOf(statesIn(`${story.headline} ${story.dek} ${story.region}`).filter((s) => !["AK", "HI", "PR"].includes(s)));
  if (!box) return null;
  // As wide as the picture is: 16 by 9, with a margin.
  const [lon, lat] = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
  const wide = Math.cos((lat * Math.PI) / 180);
  const height = Math.max((box[3] - box[1]) * 1.15, ((box[2] - box[0]) * 1.1 * wide) / (16 / 9), 4);
  const width = (height * (16 / 9)) / wide;
  // The whole country is no close look.
  if (width > 45) return null;
  const at = Math.floor((now - 5 * 60_000) / (5 * 60_000)) * 5 * 60_000;
  const url = (layers: string) => `${IEM}/GIS/radmap.php?width=1200&height=675&bbox=${[lon - width / 2, lat - height / 2, lon + width / 2, lat + height / 2].map((n) => n.toFixed(2)).join(",")}&ts=${ymdhm(at)}${layers}`;
  const [radar, empty] = [await fetchPicture(get, url("&layers[]=nexrad&layers[]=sbw")), await fetchPicture(get, url("&layers[]=sbw"))];
  if (!radar || !empty || (await studio.difference(radar, empty)) < LEAST_RADAR) return null;
  return { key: url(""), original: radar, words: "radar", vars: { area: story.region, time: iso(at) }, credit: "Iowa Environmental Mesonet, data NWS", creditUrl: url("&layers[]=nexrad&layers[]=sbw") };
}

// ─── Choosing ───────────────────────────────────────────────────────────────

/** The maps that could stand at the top of a story, best first. The first that has something to show is taken. */
export function mapsFor(story: Told): ("severe" | "rain" | "winter" | "warnings" | "tropical")[] {
  const head = `${story.headline} ${story.dek}`;
  const text = `${head} ${story.paragraphs.join(" ")}`;
  const warned = /\b(warnings?|watch(es)?|advisor(y|ies))\b/i.test(head);
  switch (story.topic) {
    case "severe":
      return ["severe"];
    case "outlook":
      return /\b(severe|thunderstorms?|tornado(es)?|hail)\b/i.test(head) ? ["severe"] : [];
    case "tropical":
      return ["tropical"];
    case "flood":
      return [...(/\b(flash flood\w*|excessive rain\w*|heavy rain|heavy downpours?|atmospheric river)\b/i.test(text) ? (["rain"] as const) : []), ...(warned ? (["warnings"] as const) : [])];
    case "winter":
      // What has already fallen isn't on a forecast map, and cold without snow isn't on this one.
      if (/\b(snow(fall)? (totals?|reports?|depths?)|reported)\b/i.test(head)) return [];
      return [...(/\b(snow\w*|ice|icy|blizzard|sleet|freezing rain|winter storms?|clipper)\b/i.test(head) ? (["winter"] as const) : []), ...(warned ? (["warnings"] as const) : [])];
    case "wind":
    case "heat":
    case "fire":
      return warned ? ["warnings"] : [];
    default:
      return [];
  }
}

/** Stories this important get a radar map in the text. */
const RADAR_FROM = 3;
const RADAR_TOPICS = ["severe", "flood", "winter"];

/** The pictures of one story, the one for the top first. Never throws: `log` hears what went wrong. */
export async function findPictures(story: Told, b: Briefing, studio: Studio, get: Get, log: (line: string) => void = console.warn): Promise<Found[]> {
  const now = Date.parse(b.gathered);
  const attempt = async (name: string, run: () => Promise<Found | null>) => {
    try {
      return await run();
    } catch (err) {
      log(`No ${name} map for "${story.headline}": ${err instanceof Error ? err.message : err}`);
      return null;
    }
  };
  const makers = {
    severe: () => severeMap(story, b, now, get),
    rain: () => rainMap(story, now, get),
    winter: () => snowMap(story, now, get),
    warnings: () => warningsMap(now, get),
    tropical: () => tropicalMap(story, now, get),
  };
  const found: Found[] = [];
  for (const map of mapsFor(story)) {
    const picture = await attempt(map, makers[map]);
    if (!picture) continue;
    found.push(picture);
    break;
  }
  // Radar belongs to a story about now, not to one about the day after tomorrow.
  if (story.importance >= RADAR_FROM && RADAR_TOPICS.includes(story.topic) && outlookDay(story, now) === 1) {
    const radar = await attempt("radar", () => radarMap(story, now, get, studio));
    if (radar) found.push(radar);
  }
  return found;
}

// ─── Keeping ────────────────────────────────────────────────────────────────

/** A picture's file name, without its size: what it shows, and a mark of its address and time. */
export const fileName = (kind: string, key: string) => `${kind}-${createHash("sha256").update(key).digest("hex").slice(0, 12)}`;

/** Where made pictures go: `<file>-large.webp` and so on. */
export type Save = (name: string, bytes: Uint8Array) => void;

/** Saves a drawn picture's three sizes and returns how big the large one is. */
export function saveDrawn(file: string, drawn: Drawn, save: Save): { width: number; height: number } {
  for (const size of Object.keys(drawn.files) as Size[]) save(`${file}-${size}.webp`, drawn.files[size]);
  return { width: drawn.width, height: drawn.height };
}

/** Gives a run's stories their pictures, drawn and saved, one story at a time. The same map for two stories is made once. */
export function illustrator(b: Briefing, studio: Studio, get: Get, save: Save, log: (line: string) => void = console.warn) {
  const made = new Map<string, { width: number; height: number }>();
  return async <S extends Told>(story: S): Promise<S & { pictures?: StoredPicture[] }> => {
    const pictures: StoredPicture[] = [];
    for (const f of await findPictures(story, b, studio, get, log)) {
      const file = fileName(f.words, f.key);
      try {
        const size = made.get(file) ?? saveDrawn(file, await studio.draw(f.original), save);
        made.set(file, size);
        pictures.push({ file, ...size, ...PICTURE_WORDS[f.words], credit: f.credit, creditUrl: f.creditUrl, vars: f.vars });
      } catch (err) {
        log(`Couldn't draw the ${f.words} map for "${story.headline}": ${err instanceof Error ? err.message : err}`);
      }
    }
    return pictures.length ? { ...story, pictures } : story;
  };
}
