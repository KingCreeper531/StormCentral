/**
 * Makes the four pictures of the living map that stay the same (public/living), once:
 *  - lights: how brightly each place shines at night, from NASA's Black Marble (VIIRS, 2016, public domain). The land's
 *    own moonlit blue is taken out, so what is left is only what people light.
 *  - depth: how deep the sea is, from the same tiles.
 *  - home: the 48 states, softly ending at the borders with Canada and Mexico. The snow analysis goes on for a few
 *    hundred miles there and then stops, and a map that has snow up to a line says that there's none behind it.
 *  - relief: hills and mountains lit from the north-west, from the same elevation tiles the map's shading uses.
 *
 * npx esbuild scripts/living/make-still.ts --bundle --platform=node --format=esm --packages=external --outfile=make-still.mjs && node make-still.mjs
 */
import { mkdir } from "node:fs/promises";
import sharp from "sharp";
import { unpack } from "../../src/lib/us-outline-exact";
import { US_OUTLINE } from "../../src/lib/us-outline-data";
import { BBOX_3857, BOTTOM, COLUMNS, FAR_WIDTHS, heightFor, LEFT, mercatorX, mercatorY, PAD, RIGHT, ROWS, TOP } from "../../src/lib/living/area";

const OUT = "public/living";
const GIBS = "https://gibs.earthdata.nasa.gov/wms/epsg3857/best/wms.cgi";
const DEM = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium";
const DEM_ZOOM = 7;
/** Of the whole area, as the pieces are cut from it: about half a mile to a pixel. */
const W = 8192;
const H = heightFor(W);

async function get(url: string): Promise<Buffer> {
  for (let tried = 0; ; tried++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`${res.status} for ${url}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (err) {
      if (tried === 3) throw err;
      await new Promise((r) => setTimeout(r, 1000 * 2 ** tried));
    }
  }
}

async function lights(): Promise<Uint8Array> {
  const out = new Uint8Array(W * H);
  const [west, south, east, north] = BBOX_3857.split(",").map(Number) as [number, number, number, number];
  const strips = [0, 1].flatMap((c) => [0, 1].map((r) => [c, r] as const));
  await Promise.all(
    strips.map(async ([c, r]) => {
      const [w, h] = [W / 2, H / 2];
      const box = [west + ((east - west) * c) / 2, north - ((north - south) * (r + 1)) / 2, west + ((east - west) * (c + 1)) / 2, north - ((north - south) * r) / 2];
      const q = `SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&LAYERS=VIIRS_Black_Marble&CRS=EPSG:3857&BBOX=${box}&WIDTH=${w}&HEIGHT=${h}&FORMAT=image/png&TIME=2016-01-01`;
      const data = await sharp(await get(`${GIBS}?${q}`)).removeAlpha().raw().toBuffer();
      // Lamps are yellow and white; bare ground in moonlight is blue. Red is what only lamps have much of.
      for (let j = 0; j < h; j++)
        for (let i = 0; i < w; i++) {
          const lit = Math.max(0, data[(j * w + i) * 3]! - 42) / 213;
          out[(j + r * h) * W + i + c * w] = Math.round(255 * lit ** 0.8);
        }
    }),
  );
  return out;
}

/** Elevation in meters over the area, and how to find a pixel of ours in it. */
async function elevation() {
  const n = 2 ** DEM_ZOOM;
  const [x0, x1, y0, y1] = [Math.floor(LEFT * n), Math.floor(RIGHT * n), Math.floor(TOP * n), Math.floor(BOTTOM * n)];
  const w = (x1 - x0 + 1) * 256;
  const h = (y1 - y0 + 1) * 256;
  const meters = new Float32Array(w * h);
  const tiles = Array.from({ length: (x1 - x0 + 1) * (y1 - y0 + 1) }, (_, i) => [x0 + (i % (x1 - x0 + 1)), y0 + Math.floor(i / (x1 - x0 + 1))] as const);
  const work = async () => {
    for (let t = tiles.pop(); t; t = tiles.pop()) {
      const [x, y] = t;
      const px = await sharp(await get(`${DEM}/${DEM_ZOOM}/${x}/${y}.png`)).removeAlpha().raw().toBuffer();
      for (let j = 0; j < 256; j++)
        for (let i = 0; i < 256; i++) {
          const o = (j * 256 + i) * 3;
          meters[((y - y0) * 256 + j) * w + (x - x0) * 256 + i] = px[o]! * 256 + px[o + 1]! + px[o + 2]! / 256 - 32768;
        }
    }
  };
  await Promise.all(Array.from({ length: 8 }, work));

  const at = (x: number, y: number) => {
    const [fx, fy] = [Math.min(w - 1.001, Math.max(0, x)), Math.min(h - 1.001, Math.max(0, y))];
    const [i, j] = [Math.floor(fx), Math.floor(fy)];
    const [u, v] = [fx - i, fy - j];
    const o = j * w + i;
    return (meters[o]! * (1 - u) + meters[o + 1]! * u) * (1 - v) + (meters[o + w]! * (1 - u) + meters[o + w + 1]! * u) * v;
  };
  const step = ((RIGHT - LEFT) / W) * n * 256;
  /** At the middle of a pixel of ours. */
  return (i: number, j: number) => at((LEFT * n - x0) * 256 + (i + 0.5) * step - 0.5, (TOP * n - y0) * 256 + (j + 0.5) * step - 0.5);
}
let meters: ReturnType<typeof elevation> | undefined;

async function relief(): Promise<Uint8Array> {
  const at = await (meters ??= elevation());
  // The sea is flat.
  const land = (i: number, j: number) => Math.max(0, at(i, j));
  const out = new Uint8Array(W * H);
  for (let j = 0; j < H; j++) {
    const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (TOP + ((j + 0.5) / H) * (BOTTOM - TOP)))));
    const ground = ((RIGHT - LEFT) / W) * 40_075_016 * Math.cos(lat);
    for (let i = 0; i < W; i++) {
      const east = (land(i + 1, j) - land(i - 1, j)) / (2 * ground);
      const south = (land(i, j + 1) - land(i, j - 1)) / (2 * ground);
      // A slope that rises towards the south-east faces the light. Bent, so that hills show and the Rockies don't burn out.
      const facing = (east + south) * 0.7071 * 9;
      out[j * W + i] = Math.round(128 + 127 * Math.tanh(facing));
    }
  }
  return out;
}

/** How deep the sea is: the shelf along the coast, and where it falls away. From far away only: it changes slowly. */
async function depth(): Promise<Uint8Array> {
  const at = await (meters ??= elevation());
  const out = new Uint8Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) out[j * W + i] = Math.round(255 * Math.min(1, Math.max(0, -at(i, j)) / 4500) ** 0.45);
  return out;
}

await mkdir(`${OUT}/near`, { recursive: true });
const side = W / COLUMNS;
/** Drawn a few miles larger than the states, so that they are whole; past the coast the map's own water covers it. */
{
  const [w, h] = [FAR_WIDTHS[1], heightFor(FAR_WIDTHS[1])];
  const path = US_OUTLINE.map(unpack).map(({ x, y }) => `M${x.map((lon, i) => `${(((mercatorX(lon) - LEFT) / (RIGHT - LEFT)) * w).toFixed(1)} ${(((mercatorY(y[i]!) - TOP) / (BOTTOM - TOP)) * h).toFixed(1)}`).join("L")}Z`);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%"/><path d="${path.join("")}" fill="#fff" stroke="#fff" stroke-width="5"/></svg>`;
  const info = await sharp(Buffer.from(svg)).grayscale().blur(2.2).resize(FAR_WIDTHS[0]).webp({ quality: 45, effort: 6 }).toFile(`${OUT}/home-${FAR_WIDTHS[0]}.webp`);
  console.log("home", `${Math.round(info.size / 1024)} KB`);
}

// One after the other, each held once: together they take more memory than a small computer has.
for (const [name, make, far, near] of [["lights", lights, 40, 42], ["relief", relief, 22, 34], ["depth", depth, 30, 0]] as const) {
  const data = await make();
  const whole = { raw: { width: W, height: H, channels: 1 } } as const;
  for (const width of FAR_WIDTHS) {
    const info = await sharp(data, whole).resize(width, heightFor(width)).webp({ quality: far, effort: 6 }).toFile(`${OUT}/${name}-${width}.webp`);
    console.log(name, width, `${Math.round(info.size / 1024)} KB`);
  }
  if (!near) continue;
  const sizes: number[] = [];
  const n = side + 2 * PAD;
  for (let i = 0; i < COLUMNS * ROWS; i++) {
    const [c, r] = [i % COLUMNS, Math.floor(i / COLUMNS)];
    const piece = new Uint8Array(n * n);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) piece[y * n + x] = data[Math.min(H - 1, Math.max(0, r * side + y - PAD)) * W + Math.min(W - 1, Math.max(0, c * side + x - PAD))]!;
    sizes.push((await sharp(piece, { raw: { width: n, height: n, channels: 1 } }).webp({ quality: near, effort: 4 }).toFile(`${OUT}/near/${name}-${c}-${r}.webp`)).size);
  }
  console.log(name, "pieces", `${Math.round(sizes.reduce((a, b) => a + b, 0) / 1024)} KB, the largest ${Math.round(Math.max(...sizes) / 1024)} KB`);
}
