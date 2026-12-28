/**
 * Runs ./ground from the command line. A file of its own, because only this needs sharp:
 *   node ground.mjs --share 3/40 | finish  [--folder ground-1] [--cells 238-401,…] [--out DIR] [--trial]
 * With --cells only those squares of zoom 10, for a trial; --out writes to a folder instead of the storage.
 */
import { createRequire } from "node:module";
import { parseArgs } from "node:util";
import type { Cell } from "../../src/lib/own-map/cells";
import { buildGround, finishGround, freeTile, type Pictures } from "./ground";
import { usSquares } from "./squares";
import { folderStore, inFolder, r2Store } from "./store";

const sharp = createRequire(import.meta.url)("sharp") as typeof import("sharp").default;
const SIZE = 256;

const pictures: Pictures = {
  read: async (png) => {
    const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    if (info.width !== SIZE || info.height !== SIZE || info.channels !== 4) throw new Error(`Not a tile of heights: ${info.width} x ${info.height} x ${info.channels}`);
    return new Uint8ClampedArray(data);
  },
  write: async (px) => {
    const rgb = Buffer.alloc((px.length / 4) * 3);
    for (let i = 0, k = 0; i < px.length; i += 4) for (let c = 0; c < 3; c++) rgb[k++] = px[i + c]!;
    return new Uint8Array(await sharp(rgb, { raw: { width: SIZE, height: SIZE, channels: 3 } }).webp({ lossless: true, quality: 60, effort: 4 }).toBuffer());
  },
};

const { values } = parseArgs({ options: { share: { type: "string" }, folder: { type: "string", default: "ground-1" }, cells: { type: "string" }, out: { type: "string" }, trial: { type: "boolean" } } });
const { OWN_MAP_ACCOUNT: account, OWN_MAP_BUCKET: bucket, OWN_MAP_KEY_ID: id, OWN_MAP_KEY_SECRET: secret } = process.env;
if (!values.out && !(account && bucket && id && secret)) throw new Error("No keys to the storage");
const store = values.out ? folderStore(values.out) : inFolder(r2Store(account!, bucket!, { id: id!, secret: secret! }), "map");
const log = (line: string) => console.log(`${new Date().toISOString().slice(11, 19)} ${line}`);
const cells = values.cells ? values.cells.split(",").map((c) => c.split("-").map(Number) as unknown as Cell) : usSquares();
if (values.cells && !values.out && !values.trial) throw new Error("A part of the country is a trial: --trial or --out");
const [i, n] = (values.share ?? "0/1").split("/").map(Number) as [number, number];
const ok =
  values.share === "finish"
    ? await finishGround(values.folder, cells, { store, log }, values.trial)
    : await buildGround(values.folder, cells, i, n, Date.now() + 5.4 * 3_600_000, { store, pictures, get: freeTile, log, now: Date.now });
process.exitCode = ok ? 0 : 1;
