/**
 * What the page needs to know about the 3D view's surfaces: the box they're
 * in and their colours. Apart from isosurface.ts, so the program that builds
 * them is only downloaded by the worker.
 */
import { scaleColor, type ValueScale } from "./scales";

export const MS_TO_KT = 1.943844;

/** The box the surfaces are built in around the spot. */
export interface SurfaceBox {
  /** Half its width (km). */
  half: number;
  /** Node spacing across and up (km). */
  step: number;
  dz: number;
  /** Top (km above sea level). */
  top: number;
}

/** The box isn't wider than this (km): about 120 nodes across at most. */
export const MAX_BOX_KM = 120;
export const BOX_TOP_KM = 18;

/** The surfaces' box for the view's radius: as wide as the view up to MAX_BOX_KM, every 0.5 km up to 60 km wide, every 1 km past that. */
export function surfaceBox(radiusKm: number): SurfaceBox {
  const width = Math.min(2 * radiusKm, MAX_BOX_KM);
  return { half: width / 2, step: width <= 60 ? 0.5 : 1, dz: 0.5, top: BOX_TOP_KM };
}

export type Rgb = [number, number, number];

/** A reflectivity shell's colour (0–1): the palette's at its threshold. */
export function shellColor(scale: ValueScale & { clearBelow?: boolean }, dbz: number): Rgb {
  const c = scaleColor(scale, dbz) ?? [160, 160, 160];
  return [c[0] / 255, c[1] / 255, c[2] / 255];
}

/** Velocity shells: towards the radar green, away red, as velocity is drawn. */
export const INBOUND: Rgb = [0.12, 0.86, 0.32];
export const OUTBOUND: Rgb = [0.96, 0.18, 0.2];
