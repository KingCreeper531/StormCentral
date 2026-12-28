/**
 * Lit windows on the walls at night, on the dark map (a photo was taken by day): a pattern on the walls of all that is TALL. Which
 * ones are lit is made up, and the same every time. A pattern would cover the roofs too, so each gets a thin plate over it.
 * Pure; components/map/layers/buildings-3d-layer.tsx draws them, only while no warning is in the picture.
 */
import { BUILDINGS_3D_ID, buildingFoot, buildingTop, TALL } from "./buildings-3d";

type Json = unknown;
export const LIT_WALLS = `${BUILDINGS_3D_ID}-walls`;
export const LIT_ROOFS = `${BUILDINGS_3D_ID}-roofs`;
/** The sun's light left (MapSun.day) from which on lights are on. */
export const LIT_FROM = 0.35;

const SIDE = 64;
/** A window and the wall around it, pixels: two floors in one from afar, or it would be a gray noise. */
const CELLS = [4, 8] as const;
const CLOSER = 17;
/** How many are lit: an office at night, and a house of flats. */
const SHARES = [0.16, 0.3] as const;
const WALL = [44, 53, 68] as const;
/** Warm, but too pale for any of the key's yellows. */
const LAMP = [232, 216, 182] as const;

export interface WindowPicture {
  id: string;
  width: number;
  height: number;
  data: Uint8ClampedArray;
}
const nameOf = (cell: number, share: number) => `lit-${cell}-${share}`;

export function windowPictures(): WindowPicture[] {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return CELLS.flatMap((cell) =>
    SHARES.map((share) => {
      const across = SIDE / cell;
      const lamps = Array.from({ length: across * across }, () => (random() < share ? 0.55 + random() * 0.45 : 0));
      const data = new Uint8ClampedArray(SIDE * SIDE * 4);
      for (let y = 0; y < SIDE; y++)
        for (let x = 0; x < SIDE; x++) {
          const glass = x % cell < cell * 0.6 && y % cell >= cell * 0.35;
          const light = glass ? lamps[Math.floor(y / cell) * across + Math.floor(x / cell)]! : 0;
          data.set([...WALL.map((v, i) => v * (1 - light) + LAMP[i]! * light), 255], (y * SIDE + x) * 4);
        }
      return { id: nameOf(cell, share), width: SIDE, height: SIDE, data };
    }),
  );
}

/** The two layers in the place of `buildings` where it is tall, from the ground up. `buildings` itself is left with the rest (buildings3dFilter's `lit`). */
export function litLayers(buildings: { filter: Json; paint: Record<string, Json> }): Record<string, Json>[] {
  const which = (cell: number): Json => ["case", ["==", ["%", ["round", ["*", buildingTop, 10]], 3], 0], nameOf(cell, SHARES[1]), nameOf(cell, SHARES[0])];
  const filter = ["all", buildings.filter, [">=", buildingTop, TALL]];
  return [
    { ...buildings, id: LIT_WALLS, filter, paint: { "fill-extrusion-pattern": ["step", ["zoom"], which(CELLS[0]), CLOSER, which(CELLS[1])], "fill-extrusion-height": buildings.paint["fill-extrusion-height"], "fill-extrusion-base": buildings.paint["fill-extrusion-base"] ?? buildingFoot } },
    { ...buildings, id: LIT_ROOFS, filter, paint: { ...buildings.paint, "fill-extrusion-base": buildings.paint["fill-extrusion-height"], "fill-extrusion-height": plate(buildings.paint["fill-extrusion-height"]) } },
  ];
}
/** So thick, in meters. The height is a curve over the zoom, and only what comes out of that may be added to. */
const PLATE = 0.3;
const plate = (height: Json): Json => (height as Json[]).map((v, i) => (i > 3 && i % 2 === 0 ? ["+", v, PLATE] : v));
