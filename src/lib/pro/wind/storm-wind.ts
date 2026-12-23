/**
 * The wind inside one storm, ready to be drawn: solved from two radars'
 * volumes (solve.ts), kept only where both saw, with shells of rising and
 * sinking air and of rotation, and what the panel says about it. Pure; runs
 * in wind.worker.ts.
 */
import type { LatLon } from "@/lib/geo";
import { surfaces } from "@/lib/stormy/kernels/surfaces";
import { holdGrid, meshBuffers, shellOf, type Mesh } from "../isosurface";
import type { KeepingReply, KeptVolume } from "../keeping-worker";
import type { Sweep } from "../nexrad/sweep";
import { ACROSS, HALF_KM, LEVELS, measuredWinds, NODES, RISE_KM, seenBy, seenByBoth, solveWind, STEP_KM, together, type WindFrame } from "./solve";

export interface WindRequest {
  frame: WindFrame;
  radars: [WindVolume, WindVolume];
  /** A radar is too far for rising and sinking air: only the wind across the ground and its rotation. */
  coarse: boolean;
}

export interface WindVolume extends LatLon {
  km: number;
  /** The volumes' keys. */
  vel: string;
  ref: string;
}

/** The strongest rising or sinking air: how fast (m/s) and how high (km above sea level). */
export interface Strongest {
  ms: number;
  km: number;
}

export interface StormWind {
  /** Kilometers above sea level of the lowest nodes. */
  groundKm: number;
  /** m/s at every node (solve.ts), NaN where not both radars saw. */
  east: Float32Array;
  north: Float32Array;
  /** Null when a radar is too far for it. */
  up: Float32Array | null;
  rising: Strongest | null;
  sinking: Strongest | null;
  /** From this height on (km above sea level) both radars see the storm's middle. */
  fromKm: number;
}

export interface WindShells {
  rising: Mesh | null;
  sinking: Mesh | null;
  rotation: Mesh;
}

/** Rotation is shown from this on (1/s): what's called a mesocyclone. */
export const ROTATION = 0.01;
/** The storm is what's within this many km of the grid's middle. */
const STORM_KM = 10;
/** At least so much of it, from 1 to 8 km up, has to be seen by both radars. */
const ENOUGH_SEEN = 0.1;

const LEVEL = ACROSS * ACROSS;
/** Each column's distance from the middle (km). */
const FAR = Float32Array.from({ length: LEVEL }, (_, c) => Math.hypot((c % ACROSS) * STEP_KM - HALF_KM, Math.floor(c / ACROSS) * STEP_KM - HALF_KM));

/** The wind, or null when there's too little echo that both radars see. */
export function stormWind(request: WindRequest, volume: (key: string) => readonly Sweep[]): StormWind | null {
  const { frame, coarse } = request;
  const [a, b] = request.radars.map((r) => {
    const winds = measuredWinds(volume(r.vel), volume(r.ref), frame);
    return { winds, seen: seenBy(winds, r.km), radar: r };
  }) as [Seen, Seen];
  const seen = seenByBoth(a, b, frame.center);

  let storm = 0, both = 0;
  const lowest: number[] = [];
  for (let c = 0; c < LEVEL; c++) {
    if (FAR[c]! > STORM_KM) continue;
    for (let k = Math.round(1 / RISE_KM); k <= Math.round(8 / RISE_KM); k++) {
      storm++;
      both += seen[c + LEVEL * k]!;
    }
    if (FAR[c]! > STORM_KM / 2) continue;
    for (let k = 0; k < LEVELS; k++)
      if (seen[c + LEVEL * k]) {
        lowest.push(k * RISE_KM);
        break;
      }
  }
  if (both < ENOUGH_SEEN * storm || !lowest.length) return null;
  lowest.sort((p, q) => p - q);

  const wind = solveWind(together(a.winds, b.winds), coarse);
  const only = (v: Float64Array) => Float32Array.from(v, (x, n) => (seen[n] ? x : NaN));
  const up = coarse ? null : only(wind.up);
  let rising: Strongest | null = null;
  let sinking: Strongest | null = null;
  if (up)
    for (let n = 0; n < NODES; n++) {
      const w = up[n]!;
      if (Number.isNaN(w) || FAR[n % LEVEL]! > STORM_KM) continue;
      const km = frame.groundKm + Math.floor(n / LEVEL) * RISE_KM;
      if (w > (rising?.ms ?? 0)) rising = { ms: w, km };
      if (-w > (sinking?.ms ?? 0)) sinking = { ms: -w, km };
    }
  return { groundKm: frame.groundKm, east: only(wind.east), north: only(wind.north), up, rising, sinking, fromKm: frame.groundKm + lowest[lowest.length >> 1]! };
}

interface Seen {
  winds: ReturnType<typeof measuredWinds>;
  seen: Uint8Array;
  radar: WindVolume;
}

/** How much the wind turns around each node, 1/s (against the clock is positive); 0 where that can't be told. */
export function rotationOf(w: Pick<StormWind, "east" | "north">): Float32Array {
  const out = new Float32Array(NODES);
  const across = 2000 * STEP_KM;
  for (let k = 0; k < LEVELS; k++)
    for (let j = 1; j < ACROSS - 1; j++)
      for (let i = 1; i < ACROSS - 1; i++) {
        const n = i + ACROSS * (j + ACROSS * k);
        const turn = (w.north[n + 1]! - w.north[n - 1]! - w.east[n + ACROSS]! + w.east[n - ACROSS]!) / across;
        out[n] = Number.isNaN(turn) ? 0 : turn;
      }
  return out;
}

/** The shells: air rising and sinking at `ms` m/s or more, and rotation. Where nothing is known there's no shell. */
export function windShells(w: StormWind, ms: number): WindShells {
  return surfaces.run((stormy) => {
    const shell = (values: Float32Array, from: number, sign: 1 | -1) => {
      // The outermost nodes stay empty, so that every shell closes.
      const inner = values.map((v, n) => {
        const [i, j, k] = [n % ACROSS, Math.floor(n / ACROSS) % ACROSS, Math.floor(n / LEVEL)];
        return Number.isNaN(v) || !i || !j || !k || i === ACROSS - 1 || j === ACROSS - 1 || k === LEVELS - 1 ? 0 : v;
      });
      const grid = { nx: ACROSS, ny: ACROSS, nz: LEVELS, x0: -HALF_KM, y0: -HALF_KM, z0: w.groundKm, step: STEP_KM, dz: RISE_KM };
      return shellOf(stormy, holdGrid(stormy, grid, stormy.hold(inner)), from, sign);
    };
    return { rising: w.up && shell(w.up, ms, 1), sinking: w.up && shell(w.up, ms, -1), rotation: shell(rotationOf(w), ROTATION, 1) };
  });
}

// ── Worker messages ─────────────────────────────────────────────────────────

/** Work out a wind, or the shells of one for a speed (m/s). */
export type WindJob = { solve: WindRequest } | { wind: StormWind; ms: number };
export interface WindMessage {
  id: number;
  volumes: KeptVolume[];
  job: WindJob;
}
export type WindMade = { wind: StormWind | null } | { shells: WindShells };
export type WindReply = KeepingReply<WindMade>;

export const shellBuffers = (s: WindShells) => meshBuffers([s.rising, s.sinking, s.rotation].filter((m) => !!m));
