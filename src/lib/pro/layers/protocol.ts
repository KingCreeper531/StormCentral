/** Messages between the page and the layer worker. The page loads this file, so nothing here may bring in the compiler. */
import type { CutParts } from "../nexrad/protocol";
import type { SrvMotion } from "../nexrad/srv";
import type { LayerInfo, LayerPicture, Mistake } from "./model";

export interface PaintRequest {
  id: number;
  kind: "paint";
  code: string;
  /** The names of kept scans: the one to paint, and the one before it. */
  scan: string;
  before: string | null;
  place: { lat: number; lon: number } | null;
  motion: SrvMotion | null;
}

export type LayerRequest =
  | { id: number; kind: "read"; code: string }
  | PaintRequest
  /** Keeps a scan's parts under a name, next to those already there. */
  | { id: number; kind: "keep"; scan: string; cut: CutParts }
  | { id: number; kind: "drop"; scans: string[] };

/** Why there's no picture: the code has mistakes, took too long, needed too much memory, its scan isn't here, or something of ours broke. */
export type NoPicture = "mistakes" | "slow" | "memory" | "gone" | "failed";

export type LayerResponse =
  | { id: number; kind: "read"; info: LayerInfo | null; mistakes: Mistake[] }
  | { id: number; kind: "paint"; picture: LayerPicture }
  | { id: number; kind: "done" }
  | { id: number; kind: "no"; why: NoPicture; error?: string };
