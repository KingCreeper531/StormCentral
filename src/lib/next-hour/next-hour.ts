export type { NextHourMap } from "./fresh";

/**
 * The chance of rain and of storms within the next hour (Experiment): the file that research/next-hour/country.py leaves,
 * and what the app makes of it. A chance and never a picture of the radar to come: it's one map for the whole hour.
 * What it was tested on, and how well it did: research/next-hour/results/proof-2026.md.
 */

/** A byte for each cell, row by row from the northwest: rain in the low half, storms in the high half. */
export const GRID = { cols: 3500, rows: 1750, west: -130, north: 55, cell: 0.02 } as const;
/** 0 to 10: the chance, in tenths. This: there already when the radar looked. Above it: no radar looks there. */
export const THERE = 11;
export const UNKNOWN_FROM = 12;

export type NextHourKind = "rain" | "storms";
export interface NextHourList {
  v: 1;
  /** The newest scan it was made from (ms). It's about the hour after that. */
  time: number;
  file: string;
}
export const NEXT_HOUR_FILE = /^\d{13}\.bin$/;
export const HOUR_MS = 3_600_000;
export function readNextHourList(x: unknown): NextHourList {
  const l = x as NextHourList | null;
  if (l?.v !== 1 || !Number.isFinite(l.time) || !NEXT_HOUR_FILE.test(l.file)) throw new Error("Not a list of the next hour");
  return l;
}

export function readCells(bytes: Uint8Array): Uint8Array {
  if (bytes.length !== GRID.cols * GRID.rows) throw new Error("Not a map of the next hour");
  return bytes;
}

export type Told = { state: "outside" | "unknown" | "there" } | { state: "chance"; /** Out of ten. */ tenths: number };

export const half = (cell: number, kind: NextHourKind) => (kind === "rain" ? cell & 15 : cell >> 4);

/** What it says about a place. */
export function toldAt(cells: Uint8Array, kind: NextHourKind, lat: number, lon: number): Told {
  const x = Math.floor((lon - GRID.west) / GRID.cell);
  const y = Math.floor((GRID.north - lat) / GRID.cell);
  if (!(x >= 0 && x < GRID.cols && y >= 0 && y < GRID.rows)) return { state: "outside" };
  const v = half(cells[y * GRID.cols + x]!, kind);
  if (v === THERE) return { state: "there" };
  return v > THERE ? { state: "unknown" } : { state: "chance", tenths: v };
}

/** What the numbers are called. Likely and very likely have their lines on the map (edges.ts); under 3 in 10 it's "unlikely". */
export const STEPS = [
  { from: 3, word: "Maybe" },
  { from: 5, word: "Likely" },
  { from: 8, word: "Very likely" },
] as const;
export const stepOf = (tenths: number) => STEPS.findLast((s) => tenths >= s.from) ?? null;
