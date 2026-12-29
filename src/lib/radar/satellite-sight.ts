/** What of the Earth the two satellites see. */
import type { GoesSat } from "./satellite";

/** Degrees of longitude the satellites stand over. */
const OVER: Record<GoesSat, number> = { east: -75.2, west: -137.2 };
/** Past this angle from the point under it a satellite sees nothing of use, and GIBS's picture ends. */
const SEES_DEG = 81;

/** Whether the satellite sees a place at all: Europe and most of Asia are behind the Earth for both. */
export function satelliteSees(sat: GoesSat, lon: number, lat: number): boolean {
  const r = Math.PI / 180;
  return Math.cos(lat * r) * Math.cos((lon - OVER[sat]) * r) >= Math.cos(SEES_DEG * r);
}

/** Whether it sees any of a view: zoomed out to the world, the clouds over the US stay while the middle is Africa. */
export function satelliteSeesAny(sat: GoesSat, v: { west: number; east: number; south: number; north: number }): boolean {
  const steps = [0, 0.25, 0.5, 0.75, 1];
  return steps.some((x) => steps.some((y) => satelliteSees(sat, v.west + (v.east - v.west) * x, v.south + (v.north - v.south) * y)));
}
