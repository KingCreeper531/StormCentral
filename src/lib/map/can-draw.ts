import { useSyncExternalStore } from "react";

/**
 * MapLibre needs WebGL 2. Some machines don't have it (blocklisted GPU drivers,
 * VMs, remote desktop sessions) and the map constructor throws there, so probe
 * once and show a notice instead of taking the whole page down.
 */
let webgl2: boolean | undefined;
function hasWebGL2() {
  if (webgl2 === undefined) {
    try {
      const gl = document.createElement("canvas").getContext("webgl2");
      webgl2 = !!gl;
      gl?.getExtension("WEBGL_lose_context")?.loseContext(); // release the probe's context
    } catch {
      webgl2 = false;
    }
  }
  return webgl2;
}
const noSubscribe = () => () => {};

/** Whether this device can draw a map at all. What only works on one is switched off where it can't; no warning ever waits for it. */
export const useCanDraw = () => useSyncExternalStore(noSubscribe, hasWebGL2, () => true);

/** From the keyboard on to the map, or to the box that stands in its place. */
export const focusMap = () => document.querySelector<HTMLElement>(".maplibregl-canvas, [data-no-map]")?.focus({ preventScroll: true });
