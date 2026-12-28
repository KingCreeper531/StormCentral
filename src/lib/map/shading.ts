/**
 * Terrain shading: MapLibre's hillshade, set up so that flat ground keeps the map's own colour and hills show in
 * proportion to how steep they are.
 *
 * Zoomed out, MapLibre counts slopes as steeper than they are (about 6 times at zoom 6, twice at zoom 12) so that
 * mountains still show. Its usual methods shade every slope they get, so a plain that rises a few metres a mile came
 * out as wrinkled as hills. The method here ("multidirectional") lets each light stand at its own height, and a light
 * only shades what it can't reach: at the right height that is nothing at all until the ground is steeper than FLAT.
 * Three lights, the main one from the upper left, so that ridges show whichever way they run.
 *
 * Pure; the map side is components/map/basemap-style.tsx.
 */

/** What the shading lies on: a light map gets shadows, a dark one lit slopes, imagery and the ground of a dark map in 3D (./relief) a little of both. */
export type Ground = "light" | "dark" | "photo" | "relief";

/** Slopes up to this (rise over run, as MapLibre counts it) are flat ground. Really 1.5% at zoom 6 and 4% at zoom 11 and closer. */
const FLAT = 0.1;

/** Compass direction and strength of each light. */
const LIGHTS = [
  { from: 335, weight: 1 },
  { from: 275, weight: 0.6 },
  { from: 35, weight: 0.6 },
] as const;

/**
 * More where there would be too little: far out, where the elevation is so coarse that mountains lose their steep
 * sides, and close in, where MapLibre stops helping.
 */
const BY_ZOOM = [
  [5, 2.4],
  [7, 1.4],
  [9, 1],
  [10, 1.1],
  [11, 1.4],
] as const;

/** On the relief a gray: slopes get no lighter than that, or they'd look like weak rain (relief.test). */
const COLORS: Record<Ground, { shadow?: string; lit?: string }> = {
  light: { shadow: "28, 36, 48" },
  dark: { lit: "214, 224, 238" },
  photo: { shadow: "0, 0, 0", lit: "255, 255, 255" },
  relief: { shadow: "5, 5, 5", lit: "115, 115, 115" },
};
const NONE = "rgba(0, 0, 0, 0)";

/**
 * The height (degrees) of a light that leaves slopes up to `slope` alone. MapLibre's middle, neither shade nor light,
 * is half brightness, and ground tilted by `slope` gets sin(height) ∓ slope × cos(height) of it.
 */
function heightFor(slope: number): number {
  let lo = 0;
  let hi = 89;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    const r = (mid * Math.PI) / 180;
    if ((Math.sin(r) - 0.5) / Math.cos(r) < slope) lo = mid;
    else hi = mid;
  }
  return Math.round(lo * 100) / 100;
}

const round = (n: number) => Math.round(n * 1000) / 1000;

/** Hillshade paint for a strength (0 to 1) and the ground it lies on. */
export function hillshadePaint(strength: number, ground: Ground): Record<string, unknown> {
  // Weak settings still show the mountains: the strength bends towards the middle.
  // The relief's own colors are close to those of its slopes: there it takes more to see them.
  const gain = { light: 0.4, photo: 0.4, dark: 0.55, relief: 0.95 }[ground] * Math.min(1, Math.max(0, strength)) ** 0.8;
  const flat = 2 * gain * FLAT;
  const lights = Object.entries(COLORS[ground]).flatMap(([kind, color]) => LIGHTS.map(({ from, weight }) => ({ from, lit: kind === "lit", color: `rgba(${color}, ${ground === "relief" ? 1 : weight})` })));
  return {
    "hillshade-method": "multidirectional",
    "hillshade-exaggeration": ["interpolate", ["linear"], ["zoom"], ...BY_ZOOM.flatMap(([z, k]) => [z, round(Math.min(1, gain * k))])],
    "hillshade-illumination-direction": lights.map((l) => l.from),
    "hillshade-illumination-altitude": lights.map((l) => heightFor(l.lit ? -flat : flat)),
    "hillshade-shadow-color": lights.map((l) => (l.lit ? NONE : l.color)),
    "hillshade-highlight-color": lights.map((l) => (l.lit ? l.color : NONE)),
  };
}

/** What the shading lies on: the imagery, the land colour the person picked, or the basemap's own. */
export function groundOf({ satellite, land, dark }: { satellite: boolean; land: string | null; dark: boolean }): Ground {
  if (satellite) return "photo";
  if (!land) return dark ? "dark" : "light";
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(land.slice(i, i + 2), 16));
  return 0.299 * r! + 0.587 * g! + 0.114 * b! > 110 ? "light" : "dark";
}
