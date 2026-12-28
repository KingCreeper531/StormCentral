import type { LatLon } from "../geo";
import { SQUARE, SURGE, SURGE_MAX_ZOOM as Z, type Surge, type Tile } from "./model";

/** The map is for a town or a part of a city, not for one house (NOAA's own words), so the highest water this near counts. */
export const NEAR_M = 500;

const EARTH_M = 40_075_016.686;

export interface Near {
  /** The highest within NEAR_M. */
  highest: Surge;
  /** Behind a levee, where no height is worked out: the spot itself, or some ground within NEAR_M. */
  levee: "here" | "beside" | null;
}

/** `square`: its heights, or null where no map reaches. Only for places a map is of (reachOf): that it then doesn't reach them is an error, never "no water". */
export async function surgeNear({ lat, lon }: LatLon, square: (tile: Tile) => Promise<Uint8Array | null>): Promise<Near> {
  const side = 2 ** Z * SQUARE;
  const cx = Math.floor(((lon + 180) / 360) * side);
  const cy = Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * side);
  const reach = Math.ceil(NEAR_M / ((EARTH_M * Math.cos((lat * Math.PI) / 180)) / side));
  const tiles: Tile[] = [];
  for (let x = Math.floor((cx - reach) / SQUARE); x <= Math.floor((cx + reach) / SQUARE); x++) for (let y = Math.floor((cy - reach) / SQUARE); y <= Math.floor((cy + reach) / SQUARE); y++) tiles.push({ z: Z, x, y });
  let highest: Surge = SURGE.none;
  let levee: Near["levee"] = null;
  await Promise.all(
    tiles.map(async (t) => {
      const cells = await square(t);
      if (!cells) {
        // The squares beside it may lie outside of the map.
        if (t.x === Math.floor(cx / SQUARE) && t.y === Math.floor(cy / SQUARE)) throw new Error("The surge map doesn't reach a place it is of");
        return;
      }
      for (let y = Math.max(cy - reach, t.y * SQUARE); y <= Math.min(cy + reach, (t.y + 1) * SQUARE - 1); y++) {
        for (let x = Math.max(cx - reach, t.x * SQUARE); x <= Math.min(cx + reach, (t.x + 1) * SQUARE - 1); x++) {
          if ((x - cx) ** 2 + (y - cy) ** 2 > reach ** 2) continue;
          const is = cells[(y - t.y * SQUARE) * SQUARE + x - t.x * SQUARE] as Surge;
          if (is === SURGE.levee) levee = levee === "here" || (x === cx && y === cy) ? "here" : "beside";
          else if (is > highest) highest = is;
        }
      }
    }),
  );
  return { highest, levee };
}
