/**
 * What the light on the 3D map is like at a place and a minute: MapLibre's light and sky, how the ground is tinted, how
 * long and dark shadows are, and how much the windows glow. Numbers only, no drawing.
 */
import { sunPosition } from "../../src/lib/astro/sun";

type Rgb = [number, number, number];
export type Rgba = [number, number, number, number];

export interface Sunlight {
  altitude: number;
  azimuth: number;
  light: { anchor: "map"; position: [number, number, number]; intensity: number; color: string };
  sky: Record<string, string | number>;
  /** Laid over the ground: where the sun reaches it, and in the shadows. Colors 0 to 1, not multiplied by their alpha. */
  lit: Rgba;
  shade: Rgba;
  /** Meters east and south that a shadow goes for each meter of height. Null: no shadows. */
  shadow: [number, number] | null;
  /** 0 by day, 1 from the end of civil twilight on. */
  night: number;
  /** Whether windows may be lit. */
  windows: boolean;
}

/** The sun stands lower than this: its shadows are kilometers long and already too faint to see. */
export const LEAST_ALTITUDE = 2;
/** Everything's in twilight by then. */
const DARK = -6;

const hex = (s: string): Rgb => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)) as Rgb;
const css = (c: Rgb) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const blend = (a: Rgb, b: Rgb, t: number) => a.map((v, i) => mix(v, b[i]!, t)) as Rgb;
export const smooth = (from: number, to: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** By how high the sun is: the sky above and at the horizon, the light's color, how much stronger it is from its side than from all others, and what twilight lays over a light map. */
const STEPS: [altitude: number, sky: Rgb, horizon: Rgb, light: Rgb, intensity: number, over: Rgb, much: number][] = [
  [-12, hex("#0a1020"), hex("#141d33"), hex("#5f6a80"), 0.2, hex("#0c1226"), 0.5],
  [-6, hex("#16233f"), hex("#3b3f5e"), hex("#6f7a92"), 0.2, hex("#161d38"), 0.42],
  [-1, hex("#3c5079"), hex("#d98a63"), hex("#c2aab4"), 0.3, hex("#43385a"), 0.28],
  [3, hex("#6d8db8"), hex("#f0b27d"), hex("#ffd0aa"), 0.45, hex("#a86a4a"), 0.12],
  [10, hex("#86abd6"), hex("#e8dcc8"), hex("#ffe9cc"), 0.5, hex("#ffdcae"), 0.06],
  [25, hex("#7fb0e6"), hex("#dbe8f5"), hex("#ffffff"), 0.5, hex("#ffffff"), 0],
];

/**
 * `clouds`: 0 to 1, how much of the sky they cover. Under a closed cover there are no shadows; without a word it's clear.
 * `dark`: the map's own ground is nearly black, where a shadow can't be seen: there the sun brightens the rest instead.
 * `warning`: one is on the map. The ground then stays as it is without any of this, so the warning's line stands out as
 * much as ever (contrast.ts: in twilight a red line would drop to 2:1 on the light map), and no window is lit.
 */
export function sunlight(at: Date, lat: number, lon: number, { dark, clouds = 0, warning = false }: { dark: boolean; clouds?: number; warning?: boolean }): Sunlight {
  const { altitude, azimuth } = sunPosition(at, lat, lon);
  const i = Math.min(STEPS.length - 1, Math.max(1, STEPS.findIndex((s) => s[0] > altitude) < 0 ? STEPS.length - 1 : STEPS.findIndex((s) => s[0] > altitude)));
  const [a, b] = [STEPS[i - 1]!, STEPS[i]!];
  const t = Math.min(1, Math.max(0, (altitude - a[0]) / (b[0] - a[0])));
  const grey = clouds * 0.75;
  const dull = (c: Rgb) => blend(c, Array(3).fill((c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) * mix(1, 0.92, clouds)) as Rgb, grey);
  const night = 1 - smooth(DARK, -1, altitude);
  const ground = warning ? 0 : 1;
  const direct = warning ? 0 : smooth(LEAST_ALTITUDE, 7, altitude) * (1 - clouds) ** 1.5;
  // Under clouds everything's darker, not only without shadows. At night MapLibre adds the opposite of the light's color to what's dark, so a warm light makes a dark map's houses blue.
  const dimmed = dull(blend(blend(a[3], b[3], t), hex("#8a8078"), dark ? night : 0)).map((v) => v * mix(1, 0.74, clouds * (1 - night))) as Rgb;
  const deep: Rgb = hex("#0b1220");
  const sky = (c: Rgb) => css(dark ? blend(dull(c), deep, 0.6) : dull(c));
  const [above, horizon] = [blend(a[1], b[1], t), blend(a[2], b[2], t)];
  const over = blend(a[5], b[5], t).map((v) => v / 255) as Rgb;
  const much = mix(a[6], b[6], t) * ground;
  const up = altitude > 0;
  const length = 1 / Math.tan((Math.max(altitude, LEAST_ALTITUDE) * Math.PI) / 180);
  const rad = (azimuth * Math.PI) / 180;
  return {
    altitude,
    azimuth,
    // Never lower than 25 degrees for the walls and roofs (the shadows go by the true height): flat along the ground, MapLibre would leave every roof black. After sunset the sky lights from above.
    light: { anchor: "map", position: up ? [1.2, azimuth, 90 - Math.max(altitude, 25)] : [1.2, azimuth, 45], intensity: mix(mix(a[4], b[4], t), 0.18, clouds), color: css(dimmed) },
    sky: { "sky-color": sky(above), "horizon-color": sky(horizon), "fog-color": sky(horizon), "sky-horizon-blend": 0.6, "horizon-fog-blend": 0.6, "fog-ground-blend": 0.75 },
    lit: dark ? [1, 0.93, 0.8, 0.13 * smooth(-1, 10, altitude) * (1 - clouds * 0.7) * ground] : [...over, much],
    shade: dark ? [0, 0, 0.02, 0.3 * direct] : shadeOver(over, much, 0.36 * direct),
    shadow: direct > 0.01 ? [-Math.sin(rad) * length, Math.cos(rad) * length] : null,
    night,
    windows: !warning,
  };
}

/** The twilight's tint with a shadow's cold dark over it, as one color. */
function shadeOver(over: Rgb, much: number, shadow: number): Rgba {
  const cold: Rgb = [0.07, 0.1, 0.22];
  const alpha = shadow + much * (1 - shadow);
  if (!alpha) return [...cold, 0];
  return [...(over.map((v, i) => (cold[i]! * shadow + v * much * (1 - shadow)) / alpha) as Rgb), alpha];
}
