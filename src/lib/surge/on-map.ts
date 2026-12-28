import { addProtocol, type Map as MlMap } from "maplibre-gl";
import { surgeCells } from "./load";
import { PAINT, SQUARE, SURGE_MAX_ZOOM, SURGE_MIN_ZOOM, type Surge, type SurgeSource, type Tile } from "./model";
import { setSurgeFailed } from "./shown";

const ID = "storm-surge";
const ATTRIBUTION = '<a href="https://www.nhc.noaa.gov/surge/" target="_blank" rel="noopener">Storm surge: NOAA National Hurricane Center</a>';
const AGAIN_MS = 15_000;
/** The streets and names below still show through. */
const OPACITY = 0.72;

/** The map on screen now: MapLibre has one loader for each scheme, and it outlives the layer. */
let shown: { source: SurgeSource; failed: Map<string, Tile> } | null = null;

async function draw(cells: Uint8Array | null): Promise<ImageBitmap> {
  if (!cells) return createImageBitmap(new ImageData(1, 1));
  const image = new ImageData(SQUARE, SQUARE);
  for (let i = 0, p = 0; i < cells.length; i++, p += 4) {
    const is = cells[i] as Surge;
    if (is) image.data.set([...PAINT[is], 255], p);
  }
  return createImageBitmap(image);
}

/** surge://{map}/{z}/{x}/{y} */
async function tile({ url }: { url: string }, abort: AbortController): Promise<{ data: ImageBitmap }> {
  const [id, z, x, y] = url.slice("surge://".length).split("/") as [string, string, string, string];
  const at = { z: +z, x: +x, y: +y };
  const mine = shown;
  if (mine?.source.id !== id) return { data: await draw(null) };
  const key = `${z}/${x}/${y}`;
  try {
    const cells = await surgeCells(mine.source, at);
    mine.failed.delete(key);
    return { data: await draw(cells) };
  } catch {
    abort.signal.throwIfAborted();
    mine.failed.set(key, at);
    return { data: await draw(null) };
  } finally {
    if (shown === mine) setSurgeFailed(mine.failed.size);
  }
}

/** Puts a surge map on the map. Returns how to take it off. */
export function showSurge(map: MlMap, source: SurgeSource, { before, alive }: { before: string; alive: () => boolean }): () => void {
  addProtocol("surge", tile);
  const mine = (shown = { source, failed: new Map<string, Tile>() });
  map.addSource(ID, { type: "raster", tiles: [`surge://${source.id}/{z}/{x}/{y}`], tileSize: SQUARE, minzoom: SURGE_MIN_ZOOM, maxzoom: SURGE_MAX_ZOOM, attribution: ATTRIBUTION });
  map.addLayer({ id: ID, type: "raster", source: ID, minzoom: SURGE_MIN_ZOOM, paint: { "raster-opacity": OPACITY, "raster-fade-duration": 0, "raster-resampling": "nearest" } }, map.getLayer(before) ? before : undefined);
  const retry = () => {
    if (!alive() || !mine.failed.size || document.hidden || navigator.onLine === false) return;
    const tiles = [...mine.failed.values()];
    mine.failed.clear();
    map.refreshTiles(ID, tiles);
  };
  const timer = setInterval(retry, AGAIN_MS);
  window.addEventListener("online", retry);
  return () => {
    clearInterval(timer);
    window.removeEventListener("online", retry);
    if (shown === mine) {
      shown = null;
      setSurgeFailed(0);
    }
    if (!alive()) return;
    if (map.getLayer(ID)) map.removeLayer(ID);
    if (map.getSource(ID)) map.removeSource(ID);
  };
}
