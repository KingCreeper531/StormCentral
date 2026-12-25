import { inEffect } from "../alerts";
import type { WeatherAlert } from "../api/types";
import { cellSeverity, CELL_OLD_MS } from "../feeds/cell-track";
import type { StormCell } from "../feeds/storm-cells";
import { haversineKm, type LatLon } from "../geo";
import { placeNow } from "../rotation-rule";
import { slabLevel, toCover } from "../warning-advice";

/** 10 miles: lightning strikes this far from a storm. */
export const TOO_NEAR_KM = 16.1;
/** A storm that will be that near within this time counts as near already. */
const SOON_MS = 10 * 60_000;
/** Alerts older than this don't tell what holds now. */
export const ALERTS_OLD_MS = 5 * 60_000;

export type StayInside = "cover" | "warning" | "near" | "unknown";

/** Weaker echoes than this (dBZ) are rain without lightning, mostly. */
const isStorm = (c: StormCell) => (c.maxDbz ?? 99) >= 40 || cellSeverity(c) >= 1;
/** The storms worth asking about: seen by a recent scan. */
export const currentStorms = (cells: readonly StormCell[], now: number) => cells.filter((c) => isStorm(c) && now - Date.parse(c.time) <= CELL_OLD_MS);

/**
 * Why the camera must not start, or has to stop: it would call people out to look. Null only when the alerts and the
 * storms are both known and recent; that is no word on safety, and no text may make one of it.
 */
export function stayInside(q: { alerts: { list: readonly WeatherAlert[]; at: number } | null; storms: { cells: readonly StormCell[]; at: number } | null; place: LatLon; now: number }): StayInside | null {
  const { alerts, storms, place, now } = q;
  const here = alerts ? inEffect([...alerts.list], now) : [];
  if (here.some((a) => toCover(a))) return "cover";
  const cells = storms ? currentStorms(storms.cells, now) : [];
  // Its last known place too: a wrong motion must not carry it away.
  if (cells.some((c) => [c, placeNow(c, now), placeNow(c, now + SOON_MS)].some((p) => haversineKm(p, place) < TOO_NEAR_KM))) return "near";
  if (here.some((a) => slabLevel(a))) return "warning";
  if (!alerts || now - alerts.at > ALERTS_OLD_MS || !storms || now - storms.at > ALERTS_OLD_MS) return "unknown";
  return null;
}
