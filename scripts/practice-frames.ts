/**
 * Makes the radar pictures of the practice warning (public/practice): every scan of the lowest tilt the radar at Wichita
 * made around the Andover tornado of April 29, 2022, cut out around one point on its track. Nothing in them is drawn or
 * changed: they are the radar's own values in the app's colors, without the specks. Only needed when the storm, the size or the colors change.
 *
 *   npx esbuild scripts/practice-frames.ts --bundle --platform=node --format=esm --external:sharp --alias:@=./src --outfile=/tmp/frames.mjs
 *   NODE_PATH=node_modules node /tmp/frames.mjs <folder with the Level II volumes named in VOLUMES>
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { parseLevel2Rescans } from "../src/lib/pro/nexrad/level2";
import { azimuthIndex, type Sweep } from "../src/lib/pro/nexrad/sweep";
import { levelAt } from "../src/lib/pro/nexrad/sweep-read";
import { DECODED_SCALES, scaleColor } from "../src/lib/pro/scales";
import { fromOffset } from "../src/lib/practice/move";
import { ANCHOR, END_MS, FRAMES, PIXELS, RADIUS_KM, WARNED_AT } from "../src/lib/practice/storm";
import { safeColor } from "../src/lib/radar/safe-colors";

/** s3://unidata-nexrad-level2/2022/04/30/KICT/ */
const VOLUMES = ["010346", "011040", "011735", "012428", "013122"].map((t) => `KICT20220430_${t}_V06`);
/** Weaker echoes are left out, and so are specks: insects and ground, which belong to that place and not to anyone's town. */
const LOWEST_DBZ = 20;
/** A speck: this few pixels that touch, with nothing strong among them. The tornado's own debris is small too, but strong. */
const SPECK = { pixels: 60, below: 45 };

function withoutSpecks(dbz: Float32Array) {
  const seen = new Uint8Array(dbz.length);
  for (let i = 0; i < dbz.length; i++) {
    if (seen[i] || !(dbz[i]! >= LOWEST_DBZ)) continue;
    const group = [i];
    let most = 0;
    seen[i] = 1;
    for (let n = 0; n < group.length; n++) {
      const at = group[n]!;
      most = Math.max(most, dbz[at]!);
      const [x, y] = [at % PIXELS, Math.floor(at / PIXELS)];
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const next = (y + dy) * PIXELS + x + dx;
          if (x + dx < 0 || x + dx >= PIXELS || y + dy < 0 || y + dy >= PIXELS || seen[next] || !(dbz[next]! >= LOWEST_DBZ)) continue;
          seen[next] = 1;
          group.push(next);
        }
    }
    if (group.length < SPECK.pixels && most < SPECK.below) for (const at of group) dbz[at] = NaN;
  }
  return dbz;
}

const from = process.argv[2]!;
const out = path.resolve("public/practice");
mkdirSync(out, { recursive: true });

/** When the scan passed the storm, epoch ms. */
function scannedAt(s: Sweep) {
  const mid = s.seconds!.slice().sort()[s.seconds!.length >> 1]!;
  return Math.round(s.time + mid * 1000);
}

function values(s: Sweep): Float32Array {
  const out = new Float32Array(PIXELS * PIXELS);
  const lut = azimuthIndex(s);
  const step = (2 * RADIUS_KM) / PIXELS;
  for (let y = 0; y < PIXELS; y++)
    for (let x = 0; x < PIXELS; x++) {
      const { lat, lon } = fromOffset(ANCHOR, { east: (x + 0.5) * step - RADIUS_KM, north: RADIUS_KM - (y + 0.5) * step });
      const level = levelAt(s, lat, lon, lut);
      out[y * PIXELS + x] = level < 0 ? NaN : s.table[level]!;
    }
  return withoutSpecks(out);
}

async function draw(dbz: Float32Array, color: (dbz: number) => [number, number, number] | null, file: string) {
  const px = Buffer.alloc(PIXELS * PIXELS * 4);
  dbz.forEach((v, i) => {
    const c = v >= LOWEST_DBZ ? color(v) : null;
    if (c) px.set([...c, 255], i * 4);
  });
  const packed = await sharp(px, { raw: { width: PIXELS, height: PIXELS, channels: 4 } }).webp({ lossless: true, effort: 6 }).toBuffer();
  writeFileSync(path.join(out, file), packed);
  return packed.length;
}

const scans = [];
let last = 0;
for (const name of VOLUMES)
  for (const s of parseLevel2Rescans(new Uint8Array(readFileSync(path.join(from, name))), "REF", 0.5)) {
    const at = scannedAt(s);
    // The same tilt is scanned twice in a row, for reflectivity and for velocity: the first is the one to show.
    if (at - last < 40_000) continue;
    last = at;
    scans.push({ at, s });
  }

// From the one that was on screens when the warning came, to the end.
const first = scans.findLastIndex(({ at }) => at <= WARNED_AT);
for (const { at, s } of scans.slice(first).filter(({ at }) => at <= WARNED_AT + END_MS)) {
  const id = new Date(at).toISOString().slice(11, 19).replaceAll(":", "");
  const dbz = values(s);
  const bytes = await draw(dbz, (v) => scaleColor(DECODED_SCALES.ref, v), `${id}.webp`);
  await draw(dbz, safeColor, `${id}-safe.webp`);
  console.log(id, s.elevation, s.nRadials, s.nGates, `${Math.round(bytes / 1024)} KB`);
  if (!FRAMES.some((f) => f.id === id && f.at === at - WARNED_AT)) console.log(`  not in FRAMES: { id: "${id}", at: ${at - WARNED_AT} }`);
}
