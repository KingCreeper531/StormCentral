import type { Map as MlMap } from "maplibre-gl";

/** The picture goes after this long at the latest: tiles that don't come would keep it. */
const LONGEST_MS = 2_500;

/**
 * What a map shows right now, to stand over the one that takes its place: a warning's outline mustn't go from the screen
 * while the land under it is changed. Null when there's nothing left to copy, or nobody looks: a hidden page draws no
 * frames, and an hour later the picture would still be there for a moment.
 */
export function stillOf(map: MlMap): HTMLCanvasElement | null {
  if (document.hidden) return null;
  try {
    const from = map.getCanvas();
    if (from.getContext("webgl2")?.isContextLost()) return null;
    const still = document.createElement("canvas");
    [still.width, still.height] = [from.width, from.height];
    // The browser empties a map's canvas after each frame: it can be copied right after it's drawn only.
    map.redraw();
    still.getContext("2d")!.drawImage(from, 0, 0);
    still.dataset.mapStill = "";
    still.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none";
    return still;
  } catch {
    return null;
  }
}

/** Lays it over the new map's own canvas, under its markers. It doesn't move along, so a hand on the map takes it away. */
export function layStill(map: MlMap, still: HTMLCanvasElement): void {
  map.getCanvas().after(still);
  for (const touch of ["mousedown", "touchstart", "wheel"] as const) map.once(touch, () => still.remove());
  // The page is left meanwhile.
  document.addEventListener("visibilitychange", () => still.remove(), { once: true });
}

/** Another place is shown: the picture is of the last one. */
export const dropStill = (map: MlMap): void => map.getContainer().querySelector("[data-map-still]")?.remove();

/** To be called once the new map has been given all its layers: the picture goes when those are drawn. */
export function endStill(map: MlMap, still: HTMLCanvasElement): void {
  const end = () => still.remove();
  map.once("idle", end);
  setTimeout(end, LONGEST_MS);
}
