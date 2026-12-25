import { addProtocol, type Map as MlMap } from "maplibre-gl";
import { withTimeout } from "../api/http";
import { IS_STATIC_BUNDLE } from "../platform";
import { TILE } from "./draw";
import { add, draw } from "./draw-client";
import { MASK_ZOOM, type Look } from "./mask";
import { FLOOD_MIN_ZOOM } from "./basics";
import { squareAddress, Squares } from "./squares";
import { floodView, squaresIn } from "./squares-in-view";
import { setFloodView } from "./view";

const ID = "flood-zones";
const ATTRIBUTION = '<a href="https://www.fema.gov/flood-maps/national-flood-hazard-layer" target="_blank" rel="noopener">Flood zones: FEMA National Flood Hazard Layer</a>';
/** Closer than this the drawn tiles are enlarged. */
const MAX_TILE_ZOOM = 18;
/** The server may take this long: FEMA can be very slow, and it asks a few times. */
const PATIENCE_MS = 100_000;
const CHECK_MS = 5_000;

async function fetchSquare(x: number, y: number, signal: AbortSignal): Promise<Uint8Array> {
  if (IS_STATIC_BUNDLE) return (await import("../native/flood-native")).nativeFloodZones(x, y, signal);
  const res = await fetch(squareAddress(x, y), { signal: withTimeout(signal, PATIENCE_MS) });
  if (!res.ok) throw new Error(`Flood zones: ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

/** The map the zones are on now. The squares outlive it: a new look or a rebuilt map draws them again without loading. */
let shown: { changed: () => void; redraw: (tiles: { z: number; x: number; y: number }[]) => void } | null = null;
const squares = new Squares({ fetch: fetchSquare, add, changed: () => shown?.changed(), redraw: (tiles) => shown?.redraw(tiles) });

const nothing = () => createImageBitmap(new ImageData(1, 1));

/** flood://{look}/{pixels to a CSS pixel}/{z}/{x}/{y} */
async function tile({ url }: { url: string }, abort: AbortController): Promise<{ data: ImageBitmap }> {
  const [look, ratio, z, x, y] = url.slice("flood://".length).split("/") as [Look, string, string, string, string];
  const at = { z: +z, x: +x, y: +y };
  const parts = 2 ** (at.z - MASK_ZOOM);
  const key = `${Math.floor(at.x / parts)}/${Math.floor(at.y / parts)}`;
  for (let tries = 0; ; tries++) {
    const square = await squares.want(key, abort.signal);
    if (square.state === "failed") {
      square.blank.set(`${z}/${x}/${y}`, at);
      return { data: await nothing() };
    }
    try {
      return { data: (await draw(at.z, at.x, at.y, look, +ratio)) ?? (await nothing()) };
    } catch (err) {
      if (tries) throw err;
      squares.forget(key);
    }
  }
}

/** Puts the flood zones on the map and keeps the key's words right. Returns how to take them off. */
export function showFloodZones(map: MlMap, { look, before, alive }: { look: Look; before: string; alive: () => boolean }): () => void {
  // Asking again changes nothing: MapLibre keeps one loader per scheme.
  addProtocol("flood", tile);
  const ratio = window.devicePixelRatio > 1 ? 2 : 1;
  map.addSource(ID, { type: "raster", tiles: [`flood://${look}/${ratio}/{z}/{x}/{y}`], tileSize: TILE, minzoom: MASK_ZOOM, maxzoom: MAX_TILE_ZOOM, attribution: ATTRIBUTION });
  map.addLayer({ id: ID, type: "raster", source: ID, minzoom: FLOOD_MIN_ZOOM, paint: { "raster-fade-duration": 0 } }, map.getLayer(before) ? before : undefined);

  const bounds = () => {
    const b = map.getBounds();
    return { west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth() };
  };
  let queued = 0;
  const update = () => {
    queued ||= requestAnimationFrame(() => {
      queued = 0;
      if (alive()) setFloodView({ ...floodView(bounds(), map.getZoom(), map.getPitch() > 0, (key) => squares.get(key), look), moving: map.isMoving() });
    });
  };
  const retry = (now?: number) => {
    if (alive() && map.getZoom() >= FLOOD_MIN_ZOOM) squares.retry(squaresIn(bounds()).map((s) => s.key), now);
  };
  const back = () => retry();
  shown = {
    changed: update,
    redraw: (tiles) => {
      if (alive() && map.getSource(ID)) map.refreshTiles(ID, tiles);
    },
  };
  const mine = shown;
  const timer = setInterval(() => {
    if (!document.hidden && navigator.onLine !== false) retry(Date.now());
  }, CHECK_MS);
  map.on("movestart", update);
  map.on("moveend", update);
  // The tiles of a new view are asked for a moment after the move.
  map.on("idle", update);
  window.addEventListener("online", back);
  update();

  return () => {
    clearInterval(timer);
    cancelAnimationFrame(queued);
    window.removeEventListener("online", back);
    if (shown === mine) {
      shown = null;
      squares.stop();
    }
    if (!alive()) return;
    map.off("movestart", update);
    map.off("moveend", update);
    map.off("idle", update);
    if (map.getLayer(ID)) map.removeLayer(ID);
    if (map.getSource(ID)) map.removeSource(ID);
  };
}
