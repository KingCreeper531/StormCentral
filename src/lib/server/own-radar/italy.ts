import "server-only";
import { IT_COLS, IT_HEIGHT, IT_ROWS, IT_TILE, IT_WIDTH, IT_ZOOM, toItaly } from "@/lib/radar/own/italy";
import { CLEAR, levelOf, UNSEEN } from "@/lib/radar/own/levels";
import { OWN_BOXES } from "@/lib/radar/own/tiles";
import { decodePng, type Pixels } from "../png";
import { turn } from "./hdf5";
import type { Get, OwnSource } from "./source";

/** Italy's radar from the civil protection department's map tiles (radar/own/italy.ts has whose they are and the terms). */

const SERVICE = "https://radar-geowebcache.protezionecivile.it/service/wms";
const HALF = 20037508.342789244;
const SIDE = (2 * HALF) / 2 ** IT_ZOOM;
const AT_ONCE = 4;
const TILE_MS = 8_000;
const STEP_MS = 5 * 60_000;
/** No picture was ever there sooner after its time. */
const SOONEST_MS = 10 * 60_000;
/** So many are tried for the newest: a service that has stood still for longer has nothing to show. */
const TRIES = 9;
/** Over the middle of Italy, where some radar always looks. */
const PROBE = { x: 68, y: 47 };

const url = (time: number, x: number, y: number) =>
  `${SERVICE}?service=WMS&request=GetMap&layers=radar:vmi&styles=&format=image/png&transparent=true&version=1.1.1&tiled=true&width=${IT_TILE}&height=${IT_TILE}&srs=EPSG:900913&bbox=${[x * SIDE - HALF, HALF - (y + 1) * SIDE, (x + 1) * SIDE - HALF, HALF - y * SIDE].join(",")}&time=${new Date(time).toISOString()}`;

/** What a pixel says. See-through black: no radar looked. Gray: nothing there. The colors go in even steps of half a dBZ: cyan that gets solid, green, yellow, orange, red. */
export function levelOfColor(r: number, g: number, b: number, a: number): number {
  if (r === 130 && g === 130 && b === 130) return CLEAR;
  const step =
    r === 0 && g === 250 && b === 250 ? a / 5.1 : r === 0 && g === 250 ? 20 + (250 - b) / 12.5 : g === 250 && b === 0 ? 40 + r / 12.5 : r === 250 && b === 0 && g >= 100 ? 60 + (250 - g) / 7.5 : r === 250 && b === 0 ? 80 + (100 - g) / 5 : -1;
  return step < 0 ? UNSEEN : levelOf(10 + Math.round(step) / 2);
}

/** Whether a radar looked anywhere on a tile. A time that isn't ready yet is answered with an empty one, not with an error. */
const looked = ({ rgba }: Pixels) => {
  for (let i = 0; i < rgba.length; i += 4) if (rgba[i] === 130 && rgba[i + 3]) return true;
  return false;
};

export const ITALY: OwnSource = {
  id: "italy",
  width: IT_WIDTH,
  height: IT_HEIGHT,
  toPicture: toItaly,
  box: OWN_BOXES.italy,
  side: "italy",
  loopMs: 10 * 60_000,
  // Nothing lists them: the newest is the first that isn't empty.
  async list(now, from, get) {
    let newest = Math.floor((now - SOONEST_MS) / STEP_MS) * STEP_MS;
    for (let i = 0; ; i++, newest -= STEP_MS) {
      if (i === TRIES) throw new Error("Italy's radar has nothing new");
      if (looked(decodePng(await get(url(newest, PROBE.x, PROBE.y), TILE_MS)))) break;
    }
    return Array.from({ length: Math.max(0, Math.floor((newest - from) / STEP_MS) + 1) }, (_, i) => newest - i * STEP_MS);
  },
  async read(time, px, get: Get) {
    const tiles: [x: number, y: number][] = [];
    for (let y = IT_ROWS[0]; y <= IT_ROWS[1]; y++) for (let x = IT_COLS[0]; x <= IT_COLS[1]; x++) tiles.push([x, y]);
    let any = false;
    const next = async () => {
      for (let one = tiles.shift(); one; one = tiles.shift()) {
        const [x, y] = one;
        // One that's missing would leave a hole for good: then rather no picture for now.
        const tile = decodePng(
          await get(url(time, x, y), TILE_MS).catch((err: unknown) => {
            tiles.length = 0;
            throw err;
          }),
        );
        if (tile.width !== IT_TILE || tile.height !== IT_TILE) throw new Error("another tile than we know");
        any ||= looked(tile);
        const to = (y - IT_ROWS[0]) * IT_TILE * IT_WIDTH + (x - IT_COLS[0]) * IT_TILE;
        for (let i = 0; i < IT_TILE * IT_TILE; i++) {
          const at = i * 4;
          const { rgba } = tile;
          px[to + Math.floor(i / IT_TILE) * IT_WIDTH + (i % IT_TILE)] = levelOfColor(rgba[at]!, rgba[at + 1]!, rgba[at + 2]!, rgba[at + 3]!);
        }
        await turn();
      }
    };
    const all = await Promise.allSettled(Array.from({ length: AT_ONCE }, next));
    const bad = all.find((x) => x.status === "rejected");
    if (bad) throw bad.reason;
    if (!any) throw new Error("Italy's radar has no picture of that time");
    // Nobody says which radars it's made from.
    return null;
  },
};
