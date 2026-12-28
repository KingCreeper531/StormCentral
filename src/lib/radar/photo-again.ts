/**
 * A picture of the ground that didn't come stays a hole in the satellite map for as long as it's in view: MapLibre asks
 * for each only once. So the failed ones, and only they, are asked for again a little later, three times. One that isn't
 * there at all (404, off the coast) is no failure and MapLibre says nothing about it.
 */
import type { Map as MlMap } from "maplibre-gl";

export const AGAIN_MS = [2_000, 6_000, 20_000] as const;

interface Square {
  x: number;
  y: number;
  z: number;
}
interface TileEvent {
  sourceId?: string;
  tile?: { state?: string; tileID?: { canonical: Square } };
}

export function askAgain(map: Pick<MlMap, "on" | "off" | "getSource" | "refreshTiles">, sources: readonly string[]): () => void {
  /** How often each was asked for again. */
  const tries = new Map<string, number>();
  const waiting = new Map<string, { timer: ReturnType<typeof setTimeout>; tile: NonNullable<TileEvent["tile"]> }>();
  const about = (e: unknown) => {
    const { sourceId, tile } = e as TileEvent;
    const at = tile?.tileID?.canonical;
    return sourceId && sources.includes(sourceId) && at ? { sourceId, at, tile, key: `${sourceId}/${at.z}/${at.x}/${at.y}` } : null;
  };
  const failed = (e: unknown) => {
    const t = about(e);
    if (!t) return;
    const already = waiting.get(t.key);
    if (already) return void (already.tile = t.tile); // Out of view and back: MapLibre has made it anew.
    const tried = tries.get(t.key) ?? 0;
    const wait = AGAIN_MS[tried];
    if (wait === undefined) return;
    tries.set(t.key, tried + 1);
    const timer = setTimeout(() => {
      const { tile } = waiting.get(t.key)!;
      waiting.delete(t.key);
      // One that has come since is left alone. Out of view by now, this does nothing, and coming back into view asks anyway.
      if (tile.state !== "errored" || !map.getSource(t.sourceId)) return;
      map.refreshTiles(t.sourceId, [t.at]);
      // MapLibre takes it for one that is only out of date and has a picture to draw meanwhile. It has none, and drawing it fails.
      if ((tile.state as string) === "expired") tile.state = "loading";
    }, wait);
    waiting.set(t.key, { timer, tile: t.tile });
  };
  const came = (e: unknown) => {
    const t = about(e);
    if (t && t.tile.state === "loaded") tries.delete(t.key);
  };
  map.on("error", failed);
  map.on("sourcedata", came);
  return () => {
    map.off("error", failed);
    map.off("sourcedata", came);
    for (const { timer } of waiting.values()) clearTimeout(timer);
  };
}
