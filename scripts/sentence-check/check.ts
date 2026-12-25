/** What main.ts goes by: the airports' reports, NOAA's picture as the app reads it, and whether a sentence told what falls. */
import { cellAt, type Grid as Mosaic } from "../../mosaic/noaa";
import { reportsNear, type AirportNow } from "../../src/lib/aviation/now";
import { parseAirportsNow } from "../../src/lib/feeds/aviation";
import type { LatLon } from "../../src/lib/geo";
import type { Translator } from "../../src/lib/i18n/core";
import { NOAA_REFLECTIVITY } from "../../src/lib/pro/scales";
import { farFromRadar } from "../../src/lib/radar/areas";
import { echoIntensity, motionField, type Motion } from "../../src/lib/radar/nowcast";
import { xToLon, yToLat } from "../../src/lib/radar/nowcast-view";
import { kmPerPixel, motionFactor } from "../../src/lib/radar/nowcast-tiles";
import { readingGrid, readPicture } from "../../src/lib/radar/reading";
import { readingWords, type ReadingSaid } from "../../src/lib/radar/reading-words";

export interface Airport extends AirportNow {
  /** °C, null when it wasn't measured. */
  temp: number | null;
}

/** Iowa State University's table (station,valid,lon,lat,tmpf,metar): the newest report until a moment of each airport whose sensor tells rain from snow. Read by the app's own reader. */
export function airportsOf(csv: string, until: number): Airport[] {
  const [head, ...lines] = csv.trim().split(/\r?\n/);
  const names = head!.split(",");
  const [id, valid, lon, lat, tmpf, metar] = ["station", "valid", "lon", "lat", "tmpf", "metar"].map((n) => names.indexOf(n));
  if ([id, valid, lon, lat, tmpf, metar].includes(-1)) throw new Error("The airports' reports have another format");
  const temps = new Map<string, number>();
  const rows = lines.flatMap((line) => {
    const v = line.split(",");
    // Three letters are the United States'.
    if (v[id!]?.length !== 3 || v.length < names.length) return [];
    const at = Date.parse(`${v[valid!]!.replace(" ", "T")}Z`);
    if (!(at <= until)) return [];
    if (v[tmpf!] !== "" && Number.isFinite(Number(v[tmpf!]))) temps.set(`${v[id!]} ${at}`, ((Number(v[tmpf!]) - 32) * 5) / 9);
    return [{ icaoId: v[id!], lat: Number(v[lat!]), lon: Number(v[lon!]), obsTime: at / 1000, rawOb: v.slice(metar!).join(",") }];
  });
  return parseAirportsNow(rows, until).map((a) => ({ ...a, temp: temps.get(`${a.id} ${a.at}`) ?? null }));
}

/** When the reports were made, of US airports whose sensor tells rain from snow. */
export const reportTimes = (csv: string) => [...csv.matchAll(/^\w{3},(\d{4}-\d\d-\d\d) (\d\d:\d\d),.* AO2\b/gm)].map(([, day, time]) => Date.parse(`${day}T${time}Z`));

/** The newest of some moments that at least `enough` reports were made shortly before (`within` ms), else the one with the most: the archive gets many of them late. */
export function momentOf(moments: readonly number[], reports: readonly number[], within: number, enough: number): number | null {
  let best: { at: number; n: number } | null = null;
  for (const at of [...moments].sort((a, b) => b - a)) {
    const n = reports.filter((r) => r <= at && at - r < within).length;
    if (n >= enough) return at;
    if (n > (best?.n ?? 0)) best = { at, n };
  }
  return best?.at ?? null;
}

/** What each of the mosaic's levels is: its dBZ, and how strong the motion's measuring takes its color on NOAA's map for. Nothing under 5 dBZ, like there. */
const LEVELS = Array.from({ length: 256 }, (_, level) => {
  const dbz = level / 2 - 33;
  if (!level || dbz < 5) return { dbz: NaN, echo: 0 };
  const stops = NOAA_REFLECTIVITY.stops;
  const hex = parseInt((stops.findLast((s) => s.value <= dbz) ?? stops[0]!).color.slice(1), 16);
  return { dbz, echo: echoIntensity([hex >> 16, (hex >> 8) & 255, hex & 255, 255], 1, 1)[0]! };
});

/** The square around a place that the app reads, cut out of the mosaic. */
function pictureOf(mosaic: Mosaic, { lat, lon }: LatLon) {
  const g = readingGrid(lat, lon);
  const [dbz, echoes] = [new Float32Array(g.width * g.height), new Float32Array(g.width * g.height)];
  for (let y = 0, i = 0; y < g.height; y++) {
    const la = yToLat(g.north - ((y + 0.5) / g.height) * (g.north - g.south));
    for (let x = 0; x < g.width; x++, i++) {
      const cell = cellAt(la, xToLon(g.west + ((x + 0.5) / g.width) * (g.east - g.west)));
      const level = LEVELS[cell < 0 ? 0 : mosaic[cell]!]!;
      [dbz[i], echoes[i]] = [level.dbz, level.echo];
    }
  }
  return { g, dbz, echoes };
}

export interface Scans {
  newer: Mosaic;
  /** To see how the rain moves; without it the sentence says where it is, not which way it goes. */
  older?: Mosaic;
  gapMin: number;
  ageMin: number;
}

/** The app's sentence for a place. What Daily's forecast says isn't in it, nor whether the nearest radar is silent. */
export function sentenceAt(p: LatLon & { temp: number | null }, scans: Scans, airports: readonly AirportNow[], now: number, t: Translator): ReadingSaid {
  const { g, dbz, echoes } = pictureOf(scans.newer, p);
  let perMin: Motion | null = null;
  if (scans.older) {
    const m = motionField(pictureOf(scans.older, p).echoes, echoes, g.width, g.height, motionFactor(g), { pixelKm: kmPerPixel(g) });
    perMin = m && { ...m, u: m.u.map((x) => x / scans.gapMin), v: m.v.map((x) => x / scans.gapMin) };
  }
  const km = (d: number) => `${Math.max(1, Math.round(d / 1.609344))} mi`;
  return readingWords(readPicture(dbz, g.width, perMin), { ageMin: scans.ageMin, temp: p.temp, airports: reportsNear(airports, p, now), far: farFromRadar(p), km, clock: (minutes) => `${new Date(now + minutes * 60_000).toISOString().slice(11, 16)} UTC`, t });
}

export const TOLD = ["here", "probably", "maybe", "airport", "nothing"] as const;
export type Told = (typeof TOLD)[number];
/** What a sentence says about the place itself, whatever comes first in it. "airport": only that something falls at the nearest one. */
export function toldBy({ meaning }: Pick<ReadingSaid, "meaning">): Told {
  if (/(^|-)here-\d|ice-here|light-here/.test(meaning)) return "here";
  if (/light-probably/.test(meaning)) return "probably";
  if (/light-maybe|ice-maybe/.test(meaning)) return "maybe";
  return /(^|-)airport-/.test(meaning) ? "airport" : "nothing";
}
