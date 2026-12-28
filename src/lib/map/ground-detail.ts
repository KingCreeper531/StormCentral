/**
 * How finely the ground of a map in 3D is painted. MapLibre lays the map onto it as one picture per tile; how many
 * pixels a side that picture has for each on the screen is the most expensive thing about it, in time and in memory:
 * 2 (MapLibre's own) costs four times what 1 does. Names and signs aren't in it, they stay sharp.
 * Pure; components/map/layers/terrain-3d-layer.tsx applies it.
 */
export type GroundQuality = 2 | 1.5 | 1;

const QUALITIES: readonly GroundQuality[] = [2, 1.5, 1];
/** Squares a side the ground of one tile is bent in: MapLibre's own, and a quarter as many. */
const MESH = { fine: 128, coarse: 64 } as const;

export interface Device {
  /** Moved with a finger: a phone or a tablet. */
  touch: boolean;
  /** The screen's pixels for one of the page's. */
  pixels: number;
  slow: boolean;
}

/** On a map at rest. */
export function groundQuality({ touch, pixels, slow }: Device): GroundQuality {
  if (slow) return 1;
  if (touch) return 1.5;
  return pixels > 1.25 ? 2 : 1;
}

export interface GroundDetail {
  quality: GroundQuality;
  mesh: number;
}
/** How many steps the ground can give when the map jerks (./frame-budget): each coarser picture, then the coarser mesh. */
export const groundSteps = (atRest: GroundQuality): number => QUALITIES.length - QUALITIES.indexOf(atRest);
/** What's left after `given` of them. Each scan of a loop that's `playing` paints the ground anew: at the least there. */
export function groundDetail(atRest: GroundQuality, given: number, playing: boolean): GroundDetail {
  const quality = playing ? 1 : QUALITIES[Math.min(QUALITIES.indexOf(atRest) + given, QUALITIES.length - 1)]!;
  return { quality, mesh: given >= groundSteps(atRest) ? MESH.coarse : MESH.fine };
}

/** Few or weak parts. Browsers that don't say (Safari, Firefox) aren't taken for slow: the frame budget finds out. */
export const slowDevice = ({ deviceMemory = 8, hardwareConcurrency = 8 }: { deviceMemory?: number; hardwareConcurrency?: number }): boolean => deviceMemory <= 4 || hardwareConcurrency <= 2;

export const thisDevice = (): Device => ({ touch: window.matchMedia("(pointer: coarse)").matches, pixels: window.devicePixelRatio, slow: slowDevice(navigator) });

/**
 * How much higher than it is the ground stands at a zoom: as chosen for the look over the country, and as it is among
 * the houses, where a hillside one and a half times as steep swallowed them and had roads climb in steps.
 */
export const HEIGHT_FALLS = [14, 16] as const;
export function groundHeight(chosen: number, zoom: number): number {
  const [from, to] = HEIGHT_FALLS;
  const k = Math.min(1, Math.max(0, (zoom - from) / (to - from)));
  return chosen + (1 - chosen) * k * k * (3 - 2 * k);
}
