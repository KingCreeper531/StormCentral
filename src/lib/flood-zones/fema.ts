import { type Mask, MASK_SIZE } from "./mask";
import { femaMaps, latOf, lonOf, unmapped } from "./mask-pack";
import { type Zone, ZONE } from "./shown";

/**
 * FEMA's National Flood Hazard Layer asked for one square at a time, as a flat picture with one color for each zone.
 * FEMA's server cuts off about one request in five, and at times answers with an error or an empty picture and status
 * 200. What it left out must never read as "no risk here", so whatever has no color is checked against FEMA's own
 * list of the areas with a digital map.
 */
const SERVER = "https://hazards.fema.gov/arcgis/rest/services/public/NFHL/MapServer";
const ZONES_LAYER = 28;
const COVERAGE_LAYER = 0;
/** The coverage is only drawn zoomed out (1:72,225), so its picture is small. */
const COVERAGE_SIZE = 128;
const COVERAGE_DPI = 120;

/**
 * By the zone's letters, not by SFHA_TF: that is empty or wrong on some floodways and some areas of minimal hazard
 * (December 2026). Every feature falls under exactly one, so a layer that FEMA's server failed to draw leaves a hole.
 */
const HIGH = "FLD_ZONE IN ('A','AE','AH','AO','AR','A99','V','VE') OR FLD_ZONE LIKE 'A[1-9]%' OR FLD_ZONE LIKE 'V[1-9]%'";
const SETTLED = "FLD_ZONE IN ('X','B','C','OPEN WATER')";
const LEVEE = "FLD_ZONE='X' AND ZONE_SUBTY LIKE '%LEVEE%'";
const DRAWN: readonly { zone: Zone; where: string; color: readonly [number, number, number] }[] = [
  { zone: ZONE.other, where: `${SETTLED} AND (ZONE_SUBTY IS NULL OR FLD_ZONE<>'X' OR ZONE_SUBTY NOT LIKE '%LEVEE%')`, color: [0, 0, 0] },
  { zone: ZONE.high, where: HIGH, color: [255, 0, 0] },
  { zone: ZONE.levee, where: LEVEE, color: [0, 255, 0] },
  // Zone D, "area not included" and whatever else turns up.
  { zone: ZONE.unknown, where: `FLD_ZONE IS NULL OR NOT (${SETTLED} OR ${HIGH})`, color: [0, 0, 255] },
];

const R = 20037508.342789244;
/** The square in web mercator metres. */
function box(z: number, x: number, y: number) {
  const w = (2 * R) / 2 ** z;
  return [-R + x * w, R - (y + 1) * w, -R + (x + 1) * w, R - y * w].join();
}

const flat = (color: readonly number[]) => ({ renderer: { type: "simple", symbol: { type: "esriSFS", style: "esriSFSSolid", color: [...color, 255], outline: null } }, showLabels: false, transparency: 0 });

function picture(tile: Tile, size: number, dpi: number, layers: readonly { layer: number; where?: string; color: readonly number[] }[]) {
  const dynamicLayers = JSON.stringify(
    layers.map((l, i) => ({ id: i + 1, source: { type: "mapLayer", mapLayerId: l.layer }, ...(l.where && { definitionExpression: l.where }), drawingInfo: flat(l.color) })),
  );
  return `${SERVER}/export?${new URLSearchParams({ bbox: box(tile.z, tile.x, tile.y), bboxSR: "3857", imageSR: "3857", size: `${size},${size}`, dpi: `${dpi}`, format: "png32", transparent: "true", f: "image", dynamicLayers })}`;
}

export interface Tile {
  z: number;
  x: number;
  y: number;
}
export const zonesUrl = (tile: Tile) => picture(tile, MASK_SIZE, 96, DRAWN.map((d) => ({ layer: ZONES_LAYER, where: d.where, color: d.color })));
export const coverageUrl = (tile: Tile) => picture(tile, COVERAGE_SIZE, COVERAGE_DPI, [{ layer: COVERAGE_LAYER, color: [255, 255, 255] }]);
/** How many of FEMA's zones, or of its mapped areas, touch the square. */
export const countUrl = ({ z, x, y }: Tile, layer: 0 | 28 = ZONES_LAYER) =>
  `${SERVER}/${layer}/query?${new URLSearchParams({ geometry: [lonOf(x, z), latOf(y + 1, z), lonOf(x + 1, z), latOf(y, z)].join(), geometryType: "esriGeometryEnvelope", inSR: "4326", spatialRel: "esriSpatialRelIntersects", returnCountOnly: "true", f: "json" })}`;

export interface Pixels {
  width: number;
  height: number;
  rgba: Uint8Array | Uint8ClampedArray;
}

/** The colors as zones. Colors mix along a border: the stronger one has it, and high risk at a tie. Unpainted spots are `none`. */
export function readZones({ width, height, rgba }: Pixels): Uint8Array {
  if (width !== MASK_SIZE || height !== MASK_SIZE) throw new Error("FEMA's picture has the wrong size");
  const zones = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < zones.length; i++, p += 4) {
    // Nearly every spot is like the one before it.
    if (i && rgba[p] === rgba[p - 4] && rgba[p + 1] === rgba[p - 3] && rgba[p + 2] === rgba[p - 2] && rgba[p + 3] === rgba[p - 1]) {
      zones[i] = zones[i - 1]!;
      continue;
    }
    const alpha = rgba[p + 3]!;
    const red = rgba[p]!;
    const blue = rgba[p + 2]!;
    const most = Math.max(red, rgba[p + 1]!, blue);
    zones[i] = alpha < 128 ? ZONE.none : most * 2 < alpha ? ZONE.other : red === most ? ZONE.high : blue === most ? ZONE.unknown : ZONE.levee;
  }
  return zones;
}

/** The spots without a zone where FEMA does have a digital map. The coverage's own edge is coarser, so it isn't counted. */
export function gaps(zones: Uint8Array, coverage: Pixels): number {
  if (coverage.width !== COVERAGE_SIZE || coverage.height !== COVERAGE_SIZE) throw new Error("FEMA's picture has the wrong size");
  const side = MASK_SIZE / COVERAGE_SIZE;
  const covered = (x: number, y: number) => x < 0 || y < 0 || x >= COVERAGE_SIZE || y >= COVERAGE_SIZE || coverage.rgba[(y * COVERAGE_SIZE + x) * 4 + 3] === 255;
  let n = 0;
  for (let cy = 0; cy < COVERAGE_SIZE; cy++) {
    for (let cx = 0; cx < COVERAGE_SIZE; cx++) {
      if (!covered(cx, cy) || !covered(cx - 1, cy) || !covered(cx + 1, cy) || !covered(cx, cy - 1) || !covered(cx, cy + 1)) continue;
      for (let y = cy * side; y < (cy + 1) * side; y++) for (let x = cx * side; x < (cx + 1) * side; x++) if (zones[y * MASK_SIZE + x] === ZONE.none) n++;
    }
  }
  return n;
}

/** Slivers between two areas are normal; more than this many spots (1 in 1,000) without a zone is looked into. */
const FEW = (MASK_SIZE * MASK_SIZE) / 1000;
const WAITS_MS = [500, 1_500, 4_000];

export interface FemaServer {
  /** One of FEMA's pictures. Throws on anything else. */
  pixels: (url: string) => Promise<Pixels>;
  json: (url: string) => Promise<unknown>;
  wait?: (ms: number) => Promise<void>;
  /** No new try after this moment. */
  until?: number;
}

/**
 * One square of the flood map. Throws when FEMA gave no answer that adds up.
 *
 * Holes are real too: open water between two counties' maps, or a county that only has a paper map. A hole counts
 * when FEMA's list has no map there, or when a second picture has the very same hole.
 */
export async function askFema(tile: Tile, { pixels, json, wait = (ms) => new Promise((done) => setTimeout(done, ms)), until = Infinity }: FemaServer): Promise<Mask> {
  if (!femaMaps(tile.x, tile.y)) return unmapped();
  let coverage: Pixels | undefined;
  let before = -1;
  let failure: unknown;
  for (let tries = 0; tries <= WAITS_MS.length; tries++) {
    if (tries) {
      if (Date.now() >= until) break;
      await wait(WAITS_MS[tries - 1]!);
    }
    try {
      const zones = readZones(await pixels(zonesUrl(tile)));
      let holes = 0;
      for (const z of zones) if (z === ZONE.none) holes++;
      if (holes <= FEW) return { zones };
      coverage ??= await pixels(coverageUrl(tile));
      if (!coverage.rgba.some((v, i) => i % 4 === 3 && v)) {
        // An empty list is worth no more than an empty picture: "no digital map here" needs FEMA's own count too.
        coverage = undefined;
        const { count } = (await json(countUrl(tile, COVERAGE_LAYER))) as { count?: unknown };
        if (count === 0) return { zones };
        throw new Error("FEMA's list of mapped areas came back empty");
      }
      const missing = gaps(zones, coverage);
      if (missing <= FEW) return { zones };
      if (holes < zones.length) {
        if (missing === before) return { zones, unsure: true };
        before = missing;
      } else {
        // An empty picture where there should be a map: only if FEMA's data has nothing there either.
        const { count } = (await json(countUrl(tile))) as { count?: unknown };
        if (count === 0) return { zones, unsure: true };
      }
      failure = new Error("FEMA's picture has holes");
    } catch (err) {
      failure = err;
    }
  }
  throw failure instanceof Error ? failure : new Error("FEMA didn't answer");
}
