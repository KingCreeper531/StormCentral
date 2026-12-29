import type { Map as MlMap } from "maplibre-gl";

/**
 * A drag of the map ends where the mouse button is let go, also beside the map: over a list, a card or the timeline.
 * MapLibre hears that only over the map itself. Anywhere else the map stayed "moving" until the mouse was back on it, and
 * the radar, which gives up its loop while the map moves, stood on one old picture for minutes.
 */
export function endDragsAnywhere(map: MlMap): void {
  const el = map.getCanvasContainer();
  const up = (e: PointerEvent) => {
    if (e.pointerType === "mouse" && !el.contains(e.target as Node)) el.dispatchEvent(new MouseEvent("mouseup", { button: e.button, clientX: e.clientX, clientY: e.clientY }));
  };
  // "pointerup": over a button that's switched off no "mouseup" comes.
  el.addEventListener("mousedown", () => window.addEventListener("pointerup", up, { capture: true, once: true }));
}
