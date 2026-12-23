import { addProtocol } from "maplibre-gl";

const FEMA = "https://hazards.fema.gov/arcgis/rest/services/public/NFHL/MapServer/export";
const LOOK = { dark: [255, 255, 255], light: [16, 42, 110], photo: [255, 255, 255] } as const;
export type FloodLook = keyof typeof LOOK;

/**
 * FEMA's flood zones drawn by its own server the way we need them: outlines and hatching without a fill, so they can sit
 * above the radar and leave its color alone. High risk strong, behind a levee hatched the other way (never blank, which
 * would read as safe).
 */
function drawing(look: FloodLook) {
  const c = LOOK[look];
  const sym = (style: string, a: number, line: number, width: number) => ({ type: "simple", symbol: { type: "esriSFS", style, color: [...c, a], outline: { type: "esriSLS", style: "esriSLSSolid", color: [...c, line], width } } });
  const layer = (id: number, where: string, renderer: unknown) => ({ id, source: { type: "mapLayer", mapLayerId: 28 }, definitionExpression: where, drawingInfo: { renderer, showLabels: false } });
  return JSON.stringify([layer(1, "SFHA_TF='T'", sym("esriSFSForwardDiagonal", 150, 245, 1.8)), layer(2, "ZONE_SUBTY LIKE '%LEVEE%'", sym("esriSFSBackwardDiagonal", 90, 160, 1))]);
}

let on = false;
export function floodSource(look: FloodLook) {
  if (!on) {
    on = true;
    addProtocol("flood", async ({ url }, abort) => {
      const [l, z, x, y] = url.slice("flood://".length).split("/") as [FloodLook, string, string, string];
      const w = 40075016.685578 / 2 ** +z;
      const X = -20037508.342789 + +x * w, Y = 20037508.342789 - +y * w;
      const q = new URLSearchParams({ bbox: `${X},${Y - w},${X + w},${Y}`, bboxSR: "3857", imageSR: "3857", size: "512,512", dpi: "96", format: "png32", transparent: "true", f: "image", dynamicLayers: drawing(l) });
      for (let tries = 0; ; tries++) {
        try {
          const r = await fetch(`${FEMA}?${q}`, { signal: abort.signal });
          if (!r.ok || !r.headers.get("content-type")?.startsWith("image")) throw new Error(`Flood zones: ${r.status}`);
          return { data: await r.arrayBuffer() };
        } catch (e) {
          if (abort.signal.aborted || tries >= 3) throw e;
          await new Promise((done) => setTimeout(done, 400 * 2 ** tries));
        }
      }
    });
  }
  return { type: "raster" as const, tiles: [`flood://${look}/{z}/{x}/{y}`], tileSize: 512, minzoom: 13, maxzoom: 16, attribution: "Flood zones: FEMA National Flood Hazard Layer" };
}
