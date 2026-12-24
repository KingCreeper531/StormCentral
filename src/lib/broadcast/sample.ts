/**
 * The two pictures the setup page shows before anyone is on air: the storm of
 * May 17, 2019 near Culbertson, Nebraska, with its real warnings, and a quiet
 * day in Miami. The maps are stills (public/broadcast); everything over them
 * comes from the same rules as the picture on air (model.ts, layout.ts,
 * marks.ts), so what's chosen there looks in them as it will.
 */
import type { WeatherAlert } from "../api/types";
import type { LatLon } from "../geo";
import type { Translator } from "../i18n/core";
import type { PathPlace } from "../storm-path";
import type { AirFormat, AirLayout, Measure } from "./layout";
import { COVERED_BELOW } from "./layout";
import type { BroadcastLook } from "./look";
import type { Point } from "./map-layout";
import { airMarks, UPRIGHT, type EstimateMark, type Marks, type RotationMark } from "./marks";
import { airTime, timeWords, type AirInput } from "./model";
import { motionIn, warnedPlaces } from "./places";

export type SampleKind = "storm" | "quiet";

const at = (hhmm: string) => `2019-05-17T${hhmm}:00Z`;
/** 5:40 PM in Nebraska. */
const STORM_NOW = Date.parse(at("22:40"));
const STORM_ZONE = "America/Chicago";

type Ring = readonly (readonly [number, number])[];
const warning = (id: string, event: string, until: string, areaDesc: string, ring: Ring | null, rest: Partial<WeatherAlert> = {}): WeatherAlert => ({
  id: `sample-${id}`,
  event,
  headline: null,
  severity: "Extreme",
  urgency: "Immediate",
  certainty: "Observed",
  sent: at("22:20"),
  effective: at("22:20"),
  expires: at(until),
  ends: at(until),
  areaDesc,
  sender: "NWS Goodland KS",
  description: "",
  instruction: null,
  hazards: {},
  tags: [],
  color: "#ff0000",
  rank: 100,
  motion: null,
  geometry: ring && { type: "Polygon", coordinates: [[...ring, ring[0]!].map(([lon, lat]) => [lon, lat])] },
  ...rest,
});

const TOR = "Tornado Warning";
const SVR = "Severe Thunderstorm Warning";
export const SAMPLE_LEAD: WeatherAlert = warning("lead", TOR, "23:00", "Hitchcock, NE; Red Willow, NE", [[-100.87, 40.01], [-100.99, 40.08], [-100.76, 40.33], [-100.54, 40.2]], {
  description: "* Locations impacted include...\nCulbertson and McCook.\n\nTIME...MOT...LOC 2235Z 215DEG 34KT 4013 10093",
});
const NEAR = [
  SAMPLE_LEAD,
  warning("tor", TOR, "22:45", "Hitchcock, NE", [[-100.79, 40.09], [-100.94, 40], [-101.04, 40.08], [-100.93, 40.22]]),
  warning("svr", SVR, "23:15", "Hitchcock, NE", [[-100.76, 40.11], [-100.88, 40], [-101.22, 40.08], [-100.99, 40.35], [-100.76, 40.35]]),
];
/** The other warnings in the U.S. at that moment, for the counts and the ticker. */
const REST = [
  warning("pecos", TOR, "23:15", "Pecos, TX", null),
  warning("upshur", "Flash Flood Warning", "23:59", "Upshur, WV", null),
  ...["Frontier, NE", "Hayes, NE", "Lincoln, NE", "Dundy, NE", "Logan, NE", "Rawlins, KS", "Decatur, KS", "Kanawha, WV", "Nicholas, WV", "Fayette, WV", "Putnam, WV", "Cabell, WV", "Reeves, TX", "Ward, TX", "Crane, TX", "Upton, TX"].map((where, i) => warning(`svr${i}`, SVR, i % 2 ? "23:30" : "23:15", where, null)),
];
const STORM_WARNINGS = [...NEAR, ...REST];

/** What the Goodland radar found in the storm at 5:32 PM. */
const SAMPLE_ROTATION = { id: "GLD-N1", tvs: "TVS" as const, lat: 40.1286, lon: -100.9303, rangeKm: 107, headingDeg: 38 };

const STORM_TOWNS: PathPlace[] = [
  { name: "Culbertson", size: 2, lat: 40.2292, lon: -100.8382 },
  { name: "McCook", size: 1, lat: 40.2006, lon: -100.6256 },
  { name: "Trenton", size: 2, lat: 40.1756, lon: -101.0129 },
  { name: "Indianola", size: 2, lat: 40.2343, lon: -100.4171 },
  { name: "Palisade", size: 2, lat: 40.3486, lon: -101.1074 },
  { name: "Benkelman", size: 2, lat: 40.0493, lon: -101.533 },
  { name: "Oberlin", size: 2, lat: 39.8183, lon: -100.5282 },
  { name: "Atwood", size: 2, lat: 39.8067, lon: -101.042 },
  { name: "Stratton", size: 2, lat: 40.1478, lon: -101.2277 },
  { name: "Cambridge", size: 2, lat: 40.282, lon: -100.1661 },
];
const QUIET_TOWNS: PathPlace[] = [
  { name: "Miami", size: 0, lat: 25.7617, lon: -80.1918 },
  { name: "Fort Myers", size: 1, lat: 26.6406, lon: -81.8723 },
  { name: "Naples", size: 1, lat: 26.142, lon: -81.7948 },
  { name: "West Palm Beach", size: 0, lat: 26.7153, lon: -80.0534 },
  { name: "Key West", size: 1, lat: 24.5551, lon: -81.78 },
  { name: "Sebring", size: 1, lat: 27.4956, lon: -81.4409 },
];

interface Still {
  file: string;
  /** The still's middle, and the picture's pixels to a map one tile (512) wide. */
  center: LatLon;
  zoom: number;
  /** How wide the map was when it was taken, in the window's pixels. */
  across: number;
}
const STILLS: Record<"storm" | "storm-tall" | "quiet", Still> = {
  storm: { file: "storm", center: { lat: 40.02, lon: -100.92 }, zoom: 9.05, across: 1280 },
  "storm-tall": { file: "storm-tall", center: { lat: 40.284, lon: -100.857 }, zoom: 8.86, across: 540 },
  quiet: { file: "quiet", center: { lat: 26.55, lon: -80.95 }, zoom: 7.35, across: 1280 },
};
/** The storm has an upright still too; the quiet day is only shown wide. */
const stillFor = (kind: SampleKind, tall: boolean) => STILLS[kind === "storm" && tall ? "storm-tall" : kind];
export const sampleMap = (kind: SampleKind, tall: boolean, dark: boolean) => `/broadcast/${stillFor(kind, tall).file}-${dark ? "dark" : "light"}.webp`;

const mercator = ({ lat, lon }: LatLon): Point => {
  const s = Math.sin((lat * Math.PI) / 180);
  return [(lon + 180) / 360, 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)];
};
/** Where a place is in the sample, in the picture's own pixels. */
export function sampleProject(kind: SampleKind, f: Pick<AirFormat, "W" | "H" | "tall">): (p: LatLon) => Point {
  const s = stillFor(kind, f.tall);
  const world = (512 * 2 ** s.zoom * f.W) / s.across;
  const [cx, cy] = mercator(s.center);
  return (p) => {
    const [x, y] = mercator(p);
    return [f.W / 2 + (x - cx) * world, f.H / 2 + (y - cy) * world];
  };
}

export interface SampleOptions {
  t: Translator;
  times?: AirInput["times"];
  dark: boolean;
  station: AirInput["station"];
  parts: AirInput["parts"];
  look: BroadcastLook;
  live: boolean;
  /** For the quiet day, which is today. */
  now: number;
}

/** What the sample says, in the station's own look. */
export function sampleInput(kind: SampleKind, { t, times, dark, station, parts, look, live, now }: SampleOptions): AirInput {
  const base = { t, times, dark, station, parts, look, turnText: null, credits: [] };
  if (kind === "quiet") {
    const frame = { time: now - 3 * 60_000, kind: "radar" as const };
    return { ...base, timeZone: "America/New_York", now, sign: live ? "live" : null, radar: { family: "reflectivity", tileUrl: null, frame, frames: [frame] }, warnings: [], state: "ready", lead: null, place: "Miami, Florida", nearby: { warnings: 0, other: null, all: true, covered: true }, turn: 0 };
  }
  const frame = { time: Date.parse(at("22:35")), kind: "radar" as const };
  return {
    ...base,
    timeZone: STORM_ZONE,
    now: STORM_NOW,
    sign: "replay",
    radar: { family: "reflectivity", tileUrl: null, frame, frames: [frame] },
    warnings: STORM_WARNINGS,
    state: "ready",
    lead: parts.lower ? SAMPLE_LEAD : null,
    leadText: SAMPLE_LEAD.description,
    place: "Culbertson, NE",
    nearby: { warnings: NEAR.length, other: null, all: false, covered: true },
    // The person's own message has the first turn.
    turn: look.tickerMessage.trim() ? 0 : 1,
  };
}

export interface SampleMarks {
  outlines: { alert: WeatherAlert; ring: Point[]; lead: boolean }[];
  /** The names with where their dots are. */
  names: (Marks["names"][number] & { at: Point })[];
  estimate: (EstimateMark & { texts: readonly [string, string] }) | null;
  rotations: (RotationMark & { at: Point })[];
}

/** The outlines and what stands on the sample's map, as air-marks-control.ts puts it on a real one. */
export function sampleMarks(kind: SampleKind, { t, layout, tall, lead, path, rotation, measure }: { t: Translator; layout: AirLayout; tall: boolean; /** The warning box is on. */ lead: boolean; /** The estimate is on. */ path: boolean; /** Radar-detected rotation is on. */ rotation: boolean; measure: Measure }): SampleMarks {
  const { W, H } = layout;
  const project = sampleProject(kind, { W, H, tall });
  const storm = kind === "storm";
  const outlines = storm
    ? NEAR.toReversed().map((alert) => ({ alert, ring: (alert.geometry!.coordinates[0] as number[][]).map(([lon, lat]) => project({ lat: lat!, lon: lon! })), lead: lead && alert === SAMPLE_LEAD }))
    : [];
  const leading = outlines.find((o) => o.lead);
  const motion = motionIn(SAMPLE_LEAD.description, SAMPLE_LEAD.sent);
  const town = STORM_TOWNS[0]!;
  const clock = (utc: string) => airTime(Date.parse(at(utc)), STORM_ZONE, t);
  const texts = [t("Storm near {place}", { place: town.name }), t("about {time}, our estimate", { time: timeWords(clock("22:48"), t) })] as const;
  const { names, estimate, rotations } = airMarks({
    W,
    H,
    taken: [...layout.taken, ...layout.parts.filter((p) => p.part === "credit").map((p) => p.box)],
    floor: H / W > 1.6 ? H * (1 - COVERED_BELOW) : H,
    area: leading ? SAMPLE_LEAD.geometry : null,
    outline: leading?.ring ?? [],
    others: outlines.filter((o) => !o.lead).map((o) => o.ring),
    place: storm ? { name: town.name, lat: town.lat, lon: town.lon } : { name: "Miami", lat: QUIET_TOWNS[0]!.lat, lon: QUIET_TOWNS[0]!.lon },
    towns: storm ? STORM_TOWNS : QUIET_TOWNS,
    named: leading ? warnedPlaces(SAMPLE_LEAD, SAMPLE_LEAD.description).towns : [],
    small: true,
    estimate: leading && path && motion ? { from: SAMPLE_ROTATION, to: town, texts, cell: SAMPLE_ROTATION.id } : null,
    rotations: storm && rotation ? [{ ...SAMPLE_ROTATION, scan: clock("22:32") }] : [],
    rotationWords: t("Radar-detected rotation"),
    scale: tall ? UPRIGHT : 1,
    project,
    measure,
  });
  return { outlines, names: names.map((n) => ({ ...n, at: project(n) })), estimate: estimate && { ...estimate, texts }, rotations: rotations.map((r) => ({ ...r, at: project(r) })) };
}
