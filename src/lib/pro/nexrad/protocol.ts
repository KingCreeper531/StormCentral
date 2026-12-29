/**
 * Messages between the main thread and the NEXRAD decode worker. The page
 * loads this file, so nothing here may bring in the Stormy programs, which
 * only run in the worker.
 */
import type { Toward } from "./sector";
import type { DecodedScaleId, ValueScale } from "../scales";
import type { TdsMark } from "./derive";
import type { Moment } from "./level2";
import type { SrvMotion } from "./srv";
import type { Sweep } from "./sweep";

export type DeriveSpec = ({ kind: "srv" } & SrvMotion) | { kind: "nrot" } | { kind: "tds" };

/** Part of a frame's cache key: motions are rounded to what changes the picture (1°, 1 kt). */
export const deriveKey = (d: DeriveSpec) => (d.kind === "srv" ? `srv${Math.round(d.towardDeg) % 360}/${Math.round(d.speedKt)}` : d.kind);

/** What a radar layer can ask of one cut (layers/): a moment, velocity unfolded, or `ROT`, the rotation of that velocity. */
export type CutPart = "REF" | "VEL" | "ROT" | "RHO" | "ZDR";

/** Several parts of one cut. Reflectivity is always there; the others when the volume has them. */
export interface CutParts {
  REF: Sweep;
  /** Unfolded. */
  VEL?: Sweep;
  /** NROT (nrot.ts) at every gate of `VEL`, not rounded to levels. */
  ROT?: Float32Array;
  RHO?: Sweep;
  ZDR?: Sweep;
}

export type DecodeRequest =
  | { id: number; kind: "l3"; url: string; scale: DecodedScaleId }
  /**
   * `dealias`: unfold folded velocities (dealias.ts). `derive`: a product worked out from the volume instead (derive.ts).
   * `patient`: nobody looks at this picture yet, so it may wait a moment for the weather service's folds.
   */
  | { id: number; kind: "l2"; url: string; moment: Moment; angle: number; scale: DecodedScaleId; site?: { lat: number; lon: number }; dealias?: boolean; derive?: DeriveSpec; patient?: boolean }
  /** A volume still being scanned: its real-time chunks, concatenated in order. */
  | { id: number; kind: "l2chunks"; urls: string[]; moment: Moment; angle: number; scale: DecodedScaleId; dealias?: boolean; derive?: DeriveSpec; patient?: boolean }
  /** Several parts of one cut, of a finished volume (one address) or one still being scanned (its chunks). */
  | { id: number; kind: "l2parts"; urls: string[]; live: boolean; angle: number; parts: CutPart[]; site?: { lat: number; lon: number }; patient?: boolean }
  /** Every cut of one moment in a finished volume (the 3D view): one address, or `live`, its chunks. */
  | { id: number; kind: "l2volume"; urls: string[]; live: boolean; moment: Moment; site?: { lat: number; lon: number; heightM?: number }; /** Only what looks this way is needed (sector.ts), and it can wait for other downloads. */ toward?: Toward; /** A moment that's asked for next: it's read along, which takes hardly longer. */ also?: Moment }
  /** How a volume is scanned, from its first record alone. */
  | { id: number; kind: "l2pattern"; urls: string[]; live: boolean }
  /** Max value trails over a loop's sweeps, oldest first (trail.ts), coloured on `scale`. */
  | { id: number; kind: "trail"; sweeps: Sweep[]; signed: boolean; scale: ValueScale & { clearBelow?: boolean } };

export type DecodeResponse =
  | {
      id: number;
      ok: true;
      sweep: Sweep;
      /** RGBA per raw level in the scale's colours (alpha 0 = clear), for the GPU layer. */
      colors: Uint8Array;
      /** Level II: the volume's cut angles. */
      cuts: number[];
      /** The sweep ran to its end (a volume still arriving can hold part of one). */
      complete: boolean;
      /** Debris signatures (derived "tds" products). */
      marks?: TdsMark[];
      /** The weather service's folds aren't there yet: one more answer comes, `later`. */
      more?: boolean;
      later?: boolean;
      /** It has a wind, and there are none of those for it. */
      unchecked?: boolean;
    }
  /** With `later`: they don't change anything, or never came (`unchecked`). */
  | { id: number; ok: false; error: string; empty?: boolean; cuts?: number[]; later?: boolean; unchecked?: boolean };

/** The answer to an "l2parts" request; `cut` is null when the volume doesn't have that tilt. `more`, `later` and `unchecked` as with a picture. */
export type PartsResponse = { id: number; ok: true; cut: CutParts | null; cuts: number[]; complete: boolean; more?: boolean; later?: boolean; unchecked?: boolean } | { id: number; ok: false; error: string; later?: boolean; unchecked?: boolean };

/** The answer to an "l2volume" request: one sweep per elevation angle, lowest first. */
export type VolumeResponse = { id: number; ok: true; sweeps: Sweep[]; complete: boolean } | { id: number; ok: false; error: string };

/** The answer to an "l2pattern" request: the scan pattern's number, null when the volume doesn't say. */
export type PatternResponse = { id: number; ok: true; vcp: number | null } | { id: number; ok: false; error: string };

/** The answer to a "trail" request: each volume's trail so far, and its colours. */
export type TrailResponse = { id: number; ok: true; sweeps: Sweep[]; colors: Uint8Array[] } | { id: number; ok: false; error: string };
