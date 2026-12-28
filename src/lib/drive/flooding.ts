/**
 * The roads on the way that go under water, where a flash flood warning is out: the crossings Radar marks on its map
 * (lib/water-marks/crossings.ts). Beside a highway lie the creeks of side streets too, and a wrong name would send
 * somebody off the safe road. So one is only named when it lies on our line and its road has our road's number: of
 * 12,831 crossings in the 48 states some 570 are on the roads we have by that. The page says that any road can flood.
 */
import type { WeatherAlert } from "../api/types";
import { distanceToSegmentKm, geometryContains } from "../geo";
import type { Crossing } from "../water-marks/crossings";
import type { DrivePoint } from "./alerts-along";

export interface FloodRoad extends Pick<Crossing, "road" | "creek" | "rate"> {
  /** From the start. */
  km: number;
}
export interface Flooding {
  /** In the order of the way; empty when none is known, which doesn't mean that there's none. */
  roads: FloodRoad[];
  /** Some were left out. */
  more: boolean;
}

/** The inventory's places and our line are each right to some 20 m. */
const ON_KM = 0.06;
/** Two of one road and creek this near are its two carriageways, or a bridge and its relief. */
const SAME_KM = 0.5;
const MOST = 6;

export const isFlashFlood = (a: Pick<WeatherAlert, "event">) => /^Flash Flood (?:Warning|Emergency)$/.test(a.event);

/** County, town and former highways have numbers of their own, and the frontage road beside a freeway ("IH 10 Wfr") is what floods first. */
const LESSER = /\b(?:county|co|cnty|rd|cr|csah|old|former|twp|township|town|tr|bia|irr|nfa|nf|fas|fau|fap|spur|sp|loop|lp|bus|business|ramp|exit|off-rp|rp|[nsew]?frs?|efr|frtg|frontage|service|bl)\b|\bcr\d/i;
/** What stands before a state highway's number in any state, and what some states write for themselves besides their two letters. */
const STATE_ROAD = /^(?:sr|sh|sth)$/i;
const OWN: Record<string, RegExp> = { TX: /^(?:fm|rm)$/i, KS: /^k$/i, MI: /^m$/i, IL: /^ill$/i, WY: /^wyo$/i };
/** New York and its neighbors write "RTE 6" for US 6 and for their own. */
const EITHER = /^(?:rte|route|rt)$/i;

/** Whether an inventory's road ("FM 485", "SH 17", "US-54") is ours ("TX 485", "TX 17", "US 54"). */
export function sameRoad(theirs: string, ours: string): boolean {
  const mine = /^(\S+) (?:.* )?(\d+)[A-Z]*$/.exec(ours);
  if (!mine || LESSER.test(theirs)) return false;
  const got = /^([a-z]+)[^\da-z]*0*(\d+)(?![\d/])/i.exec(
    theirs
      .replace(/^u\.s\./i, "US")
      .replace(/^us (?:rt|rte|route|highway|hwy)\b\.?/i, "US")
      .replace(/^(?:rte|rt) i(?=-?\d)/i, "I")
      .replace(/^(?:state|west virginia|wv|ill|nd) (?:highway|route|rt|rte)?(?=\s*\d)/i, "SR "),
  );
  if (!got || got[2] !== mine[2]) return false;
  const [word, system] = [got[1]!, mine[1]!];
  if (system === "I") return /^(?:i|ih|interstate)$/i.test(word);
  if (EITHER.test(word) || word.toUpperCase() === system) return true;
  return system !== "US" && (STATE_ROAD.test(word) || !!OWN[system]?.test(word));
}

/** `roads`: the way's own, by number, with how far on each. `first`: how far the first begins from the start (km). */
export function floodingAlong(line: readonly DrivePoint[], roads: readonly (readonly [ref: string, km: number])[], first: number, floods: readonly Pick<WeatherAlert, "geometry">[], crossings: readonly Crossing[]): Flooding {
  const [lats, lons] = [line.map((p) => p[0]), line.map((p) => p[1])];
  const pad = 0.01;
  const [s, n, w, e] = [lats.reduce((a, b) => Math.min(a, b)) - pad, lats.reduce((a, b) => Math.max(a, b)) + pad, lons.reduce((a, b) => Math.min(a, b)) - pad, lons.reduce((a, b) => Math.max(a, b)) + pad];
  const refAt = (km: number) => {
    let end = first;
    return roads.filter(([ref, length]) => {
      const from = end;
      end += length;
      return ref && km >= from - 0.1 && km <= end + 0.1;
    });
  };
  const found: FloodRoad[] = [];
  for (const c of crossings) {
    if (c.lat < s || c.lat > n || c.lon < w || c.lon > e || !floods.some((a) => geometryContains(a.geometry, c))) continue;
    let best = ON_KM;
    let km = -1;
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1]!, line[i]!];
      if (c.lat < Math.min(a[0], b[0]) - pad || c.lat > Math.max(a[0], b[0]) + pad || c.lon < Math.min(a[1], b[1]) - pad || c.lon > Math.max(a[1], b[1]) + pad) continue;
      const away = distanceToSegmentKm(c, { lat: a[0], lon: a[1] }, { lat: b[0], lon: b[1] });
      if (away <= best) [best, km] = [away, (a[3] + b[3]) / 2];
    }
    if (km < 0 || !refAt(km).some(([ref]) => sameRoad(c.road, ref))) continue;
    const same = found.find((f) => f.creek === c.creek && Math.abs(f.km - km) < SAME_KM);
    if (same) same.rate = Math.min(same.rate, c.rate);
    else found.push({ road: c.road, creek: c.creek, rate: c.rate, km });
  }
  found.sort((a, b) => a.rate - b.rate || a.km - b.km);
  return { roads: found.slice(0, MOST).sort((a, b) => a.km - b.km), more: found.length > MOST };
}
