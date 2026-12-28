import type { PlaceZone } from "../clock";
import type { Translator } from "../i18n/core";
import type { SweepImageData } from "../pro/nexrad/sweep-layer";
import { clockIn } from "../weather/view";
import { nowcastLabel, type PictureCorners } from "./nowcast-view";

/**
 * Radar frame descriptors. A frame is one immutable raster tile pyramid for a
 * single volume-scan time. Timestamped IEM RIDGE tile URLs never change once
 * published, which is what makes cache-first service-worker caching safe.
 */

export const IEM_TILE_ROOT = "https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0";

export interface RadarFrame {
  /** Stable id: `${site}-${product}-${yyyymmddhhmm}`. */
  id: string;
  /** Epoch ms of the scan. */
  time: number;
  tileUrl: string;
  /** Source maxzoom — beyond it MapLibre over-zooms instead of fetching. */
  maxzoom: number;
  /** True if `time` is approximate (offset-based mosaic frames). */
  approximate?: boolean;
  /** From when on its pictures no longer change (epoch ms): then the map keeps them, however soon their server says to ask again. */
  fixedFrom?: number;
  /** Not an observed scan: HRRR model forecast, or future radar (`nowcast`). */
  forecast?: boolean;
  /** The model's run, when it's older than it should be: when it began (epoch ms). */
  run?: number;
  /** Future radar: the newest scan extrapolated `leadMinutes` ahead (lib/radar/nowcast). */
  nowcast?: boolean;
  leadMinutes?: number;
  /** The share of the map where future radar can't tell, because what gets there comes from beyond the radar: it's hatched. */
  unknown?: number;
  /** Source credit when it differs from the layer's default (IEM). */
  attribution?: string;
  /** Tile edge in px (default 256). WMS sources render 512 px tiles: a quarter of the requests. */
  tileSize?: 256 | 512;
  /** Coverage [w, s, e, n]: no tiles are requested outside it. */
  bounds?: [number, number, number, number];
  /** Below this zoom the source has no tiles. */
  minzoom?: number;
  /** A single georeferenced image instead of tiles: top-left, top-right, bottom-right, bottom-left. */
  image?: { url: string; coordinates: PictureCorners };
  /** Decoded radar, drawn from its gates on the GPU (lib/pro/nexrad/sweep-layer). */
  sweep?: SweepImageData;
  /** Whether the weather service's own winds are still awaited, or there are none (`DecodedFrame.windCheck`). */
  windCheck?: "running" | "none";
}

export const MOSAIC_SITE = "USCOMP";

/**
 * A frame's time as the timeline shows it, in `timeZone` and `t`'s language:
 * "4:12 PM" ("~4:12 PM" when the scan time is estimated), "Forecast 6:00 PM"
 * for the model, "+30 min · Future" for future radar.
 */
export function frameLabel(frame: RadarFrame, timeZone: PlaceZone, t: Translator): string {
  if (frame.nowcast) return nowcastLabel(frame.leadMinutes ?? 0, t);
  const time = clockIn(timeZone, frame.time, t.locale);
  return frame.forecast ? t("Forecast {time}", { time }) : `${frame.approximate ? "~" : ""}${time}`;
}

/** Whether so much of a future frame is striped that it takes words: `unknown`, beyond a sliver at the edge. */
export const isStriped = (f: Pick<RadarFrame, "unknown"> | undefined): boolean => (f?.unknown ?? 0) >= 0.01;

/** `2026-10-07T14:23:00Z` → `202610071423` (UTC). */
export function compactUtc(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}`;
}

/** WSR-88D ICAO (KLOT, PAHG, TJUA) → IEM's 3-letter id (LOT, AHG, JUA). */
export function iemSiteId(icao: string): string {
  const id = icao.toUpperCase();
  return id.length === 4 ? id.slice(1) : id;
}

export function ridgeTileUrl(site: string, product: string, time: Date): string {
  return `${IEM_TILE_ROOT}/ridge::${site}-${product}-${compactUtc(time)}/{z}/{x}/{y}.png`;
}

/** Frames stand a whole number of these apart: NOAA has a new national scan about every 2 minutes. */
const LOOP_STEP_MS = 2 * 60_000;

/**
 * Which scans a loop of `count` frames over `spanMs` shows, oldest first, from
 * `times` (oldest first): all of them when they fit, always ending on the newest.
 *
 * Otherwise the newest and, going back, the scan nearest each mark of a clock
 * that is the same for everybody (every 6 minutes for the usual loops). When a
 * new scan comes in, one or two frames change and the others stay. Counted back
 * from the newest instead, every frame would move on to the scan next to it each
 * time, one this device hasn't loaded yet and NOAA hasn't drawn for anybody.
 *
 * The scan nearest a mark never changes: marks stand between two scans, and
 * later ones are further away.
 */
export function loopTimes(times: readonly number[], count: number, spanMs: number): number[] {
  const newest = times.at(-1);
  if (newest === undefined) return [];
  const inSpan = times.filter((t) => t >= newest - spanMs);
  if (inSpan.length <= count) return inSpan;
  // NOAA lists 2 hours; a longer loop makes do with those.
  const span = Math.min(spanMs, newest - times[0]!);
  // Half a step more than there are steps between the frames: that's how far back they can reach.
  const step = Math.max(1, Math.round(span / (count - 0.5) / LOOP_STEP_MS)) * LOOP_STEP_MS;
  const picked = [newest];
  let close: number | undefined;
  for (let mark = Math.floor(newest / step) * step; picked.length < count && mark >= times[0]!; mark -= step) {
    const t = times.reduce((best, x) => (Math.abs(x - mark) < Math.abs(best - mark) ? x : best));
    if (t >= picked.at(-1)!) continue;
    // Hardly older than the newest: leave it out, or the loop's last step would be much shorter than the others.
    if (newest - t < step / 2) close = t;
    else picked.push(t);
  }
  // The list was too short for that: better a short step than a frame too few.
  if (close !== undefined && picked.length < count) picked.splice(1, 0, close);
  return picked.reverse();
}

/**
 * A loop's new list of frames, with the scan on screen (`before[index]`) kept
 * in it when it's no longer one of them, so that there's a picture until
 * another scan's is in. Not across loops: another radar, product or day has
 * none of the frames there were.
 */
export function withScanOnScreen(list: RadarFrame[], before: readonly RadarFrame[], index: number): RadarFrame[] {
  const shown = before[index];
  if (!shown || shown.forecast || list.some((f) => f.id === shown.id)) return list;
  const known = new Set(before.map((f) => f.id));
  const next = list.findIndex((f) => !f.forecast && f.time > shown.time);
  return next >= 0 && list.some((f) => known.has(f.id)) ? [...list.slice(0, next), shown, ...list.slice(next)] : list;
}

export function framesFromScans(
  scans: readonly string[],
  site: string,
  product: string,
  count: number,
  /** Spread the frames over this much history instead of taking the latest scans. */
  spanMs = 0,
): RadarFrame[] {
  const isMosaic = site === MOSAIC_SITE;
  const seen = new Set<string>();
  const frames: RadarFrame[] = [];
  for (const iso of scans) {
    const t = Date.parse(iso);
    if (!Number.isFinite(t)) continue;
    const d = new Date(t);
    const id = `${site}-${product}-${compactUtc(d)}`;
    if (seen.has(id)) continue;
    seen.add(id);
    frames.push({ id, time: t, tileUrl: ridgeTileUrl(site, product, d), maxzoom: isMosaic ? 8 : 10 });
  }
  frames.sort((a, b) => a.time - b.time);
  if (!spanMs || frames.length <= count) return frames.slice(-count);
  // A longer history in the same number of frames.
  const shown = new Set(loopTimes(frames.map((f) => f.time), count, spanMs));
  return frames.filter((f) => shown.has(f.time));
}

/**
 * Fallback when the scan index is unreachable: IEM's rolling national
 * composite layers (`-m05m` … `-m55m`). Times are approximate (5-min grid,
 * ~5 min latency).
 */
export function mosaicOffsetFrames(now: Date, count: number): RadarFrame[] {
  const n = Math.max(1, Math.min(12, count));
  const base = Math.floor(now.getTime() / 300_000) * 300_000 - 300_000;
  const frames: RadarFrame[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const layer = i === 0 ? "nexrad-n0q-900913" : `nexrad-n0q-900913-m${String(i * 5).padStart(2, "0")}m`;
    frames.push({
      id: `offset-${layer}-${base}`,
      time: base - i * 300_000,
      tileUrl: `${IEM_TILE_ROOT}/${layer}/{z}/{x}/{y}.png`,
      maxzoom: 8,
      approximate: true,
    });
  }
  return frames;
}

/**
 * Whether the loop's times may be shown: not for pictures that failed to
 * load, and with nothing loaded yet only when the radar's own list of scans
 * is recent, not when the times are the clock's (`approximate`) or the
 * device is offline.
 */
export const mayNameScans = ({ pictures, approximate, online }: { pictures: boolean | null; approximate: boolean; online: boolean }) => pictures ?? (online && !approximate);

/**
 * Frame budget scaled to device memory (Chrome exposes deviceMemory in GB).
 * Each frame holds a full viewport of 256² RGBA textures (~256 KB/tile).
 */
export function frameBudget(deviceMemoryGb: number | undefined): number {
  if (!deviceMemoryGb) return 15;
  if (deviceMemoryGb <= 2) return 8;
  if (deviceMemoryGb <= 4) return 12;
  return 20;
}

/** How many minutes of scans to ask for: a loop reaches back 6 minutes a frame (loopTimes), some to spare for scans that are further apart. */
export const listMinutes = (count: number, historyMinutes: number) => Math.min(240, historyMinutes > 0 ? historyMinutes + 10 : count * 6 + 15);

/** The most frames this device's loop holds. */
export const deviceFrameBudget = (): number => frameBudget(typeof navigator !== "undefined" ? (navigator as Navigator & { deviceMemory?: number }).deviceMemory : undefined);

/**
 * The loop lengths to choose from on a device that holds `budget` frames, and the one a saved length comes to there.
 * That one is always among them: it may have been picked on a device that offers others.
 */
export function frameChoices(saved: number, budget: number): { value: number; choices: number[] } {
  const value = Math.min(saved, budget);
  const usual = [6, 12, 18, 24].filter((n) => n < budget);
  return { value, choices: [...new Set([...usual, value, budget])].sort((a, b) => a - b) };
}
