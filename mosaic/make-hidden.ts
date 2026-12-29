/**
 * Works out how far every radar sees before mountains hide its lowest beam, and writes hidden.json. Only needed again
 * when a radar is added or moves. The ground's height is the app's own (AWS's open terrain tiles, about 100 MB in all).
 *
 *   npx esbuild mosaic/make-hidden.ts --bundle --platform=node --format=esm --target=node22 --external:sharp --outfile=node_modules/.cache/make-hidden.mjs
 *   node node_modules/.cache/make-hidden.mjs mosaic/hidden.json [folder to keep the tiles in]
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { SITES_WITH_HEIGHT } from "@/lib/radar/site-heights";
import { SEES_KM } from "@/lib/radar/joined";
import { DIRECTIONS } from "./area";
import { seesUntil } from "./hidden";

const TILES = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium";
/** About 240 m a pixel at 38° north. Further out the beam is wider than a mountain top, and half of that will do. */
const ZOOM = 9;
const FAR_KM = 100;
const STEP_KM = 0.25;
/** The dish stands on a tower. */
const TOWER_M = 25;
const DEG = Math.PI / 180;
const [, , out, folder] = process.argv;
if (!out) throw new Error("Which file? node make-hidden.mjs mosaic/hidden.json");

const tiles = new Map<string, Promise<Buffer | null>>();
/** A tile's pixels, or null where there is none (the sea). */
function tile(z: number, x: number, y: number): Promise<Buffer | null> {
  const key = `${z}/${x}/${y}`;
  let t = tiles.get(key);
  if (!t) {
    t = (async () => {
      const file = folder && path.join(folder, `${key.replaceAll("/", "-")}.png`);
      let png = file ? await readFile(file).catch(() => null) : null;
      if (!png) {
        const res = await fetch(`${TILES}/${key}.png`);
        if (res.status === 404) return null;
        if (!res.ok) throw new Error(`${key} answered ${res.status}`);
        png = Buffer.from(await res.arrayBuffer());
        if (file) await writeFile(file, png);
      }
      return sharp(png).removeAlpha().raw().toBuffer();
    })();
    tiles.set(key, t);
  }
  return t;
}

/** World pixels of a place at a zoom. */
function pixel(lat: number, lon: number, z: number) {
  const n = 256 * 2 ** z;
  const s = Math.sin(lat);
  return { x: Math.floor((lon / (2 * Math.PI) + 0.5) * n), y: Math.floor((0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n) };
}

if (folder) await mkdir(folder, { recursive: true });
const names: string[] = [];
const km = new Uint8Array(SITES_WITH_HEIGHT.length * DIRECTIONS);
for (const [id, , , lat0, lon0, heightM] of SITES_WITH_HEIGHT.filter(([id]) => id.startsWith("K"))) {
  const lat = lat0 * DEG;
  const lon = lon0 * DEG;
  const steps = Math.round(SEES_KM / STEP_KM);
  const at = Array.from({ length: DIRECTIONS }, (_, d) => {
    const az = ((d + 0.5) * 360 * DEG) / DIRECTIONS;
    return Array.from({ length: steps + 1 }, (_, i) => {
      const a = (i * STEP_KM) / 6371;
      const la = Math.asin(Math.sin(lat) * Math.cos(a) + Math.cos(lat) * Math.sin(a) * Math.cos(az));
      const lo = lon + Math.atan2(Math.sin(az) * Math.sin(a) * Math.cos(lat), Math.cos(a) - Math.sin(lat) * Math.sin(la));
      const z = i * STEP_KM > FAR_KM ? ZOOM - 1 : ZOOM;
      return { z, ...pixel(la, lo, z) };
    });
  });
  const need = [...new Set(at.flat().map((p) => `${p.z}/${p.x >> 8}/${p.y >> 8}`))].map((k) => k.split("/").map(Number) as [number, number, number]);
  const got = new Map<string, Buffer | null>();
  for (let i = 0; i < need.length; i += 8) await Promise.all(need.slice(i, i + 8).map(async (k) => got.set(k.join("/"), await tile(...k))));
  let hidden = 0;
  at.forEach((line, d) => {
    const ground = line.map((p) => {
      const t = got.get(`${p.z}/${p.x >> 8}/${p.y >> 8}`);
      const i = ((p.y & 255) * 256 + (p.x & 255)) * 3;
      return t ? t[i]! * 256 + t[i + 1]! + t[i + 2]! / 256 - 32768 : 0;
    });
    const far = seesUntil(ground, STEP_KM, heightM + TOWER_M);
    if (far < SEES_KM) hidden++;
    km[names.length * DIRECTIONS + d] = Math.min(255, Math.floor(far));
  });
  names.push(id.slice(1));
  console.log(id, `${Math.round((100 * hidden) / DIRECTIONS)}% of the directions hidden`);
  // Tiles of the next radars are mostly others.
  if (tiles.size > 400) for (const k of [...tiles.keys()].slice(0, tiles.size - 400)) tiles.delete(k);
}
await writeFile(out, `${JSON.stringify({ sites: names.join(" "), km: Buffer.from(km.subarray(0, names.length * DIRECTIONS)).toString("base64") })}\n`);
