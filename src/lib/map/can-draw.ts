import { create } from "zustand";

/**
 * MapLibre needs WebGL 2. Some machines don't have it (blocklisted GPU drivers,
 * VMs, remote desktop sessions) and the map constructor throws there, so probe
 * first and show a notice instead of taking the whole page down.
 *
 * Undefined until it's known. A "yes" stays; a "no" is asked again before it counts (./ask-again).
 */
const useAnswer = create<{ has?: boolean }>(() => ({}));

function probe() {
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    gl?.getExtension("WEBGL_lose_context")?.loseContext(); // release the probe's context
    return !!gl;
  } catch {
    return false;
  }
}
const tell = (has: boolean) => useAnswer.setState({ has });

let asked = false;
/** Asks, once. It takes a slow phone 40 ms: for when what the page has to say, a warning first of all, is on the screen (hooks/use-drawn). */
export function askGraphics() {
  if (asked) return;
  asked = true;
  if (probe()) tell(true);
  else void import("./ask-again").then((m) => m.askAgain(probe, tell), () => tell(false));
}

/** Whether there are graphics for a map; undefined until that's known. */
export const useGraphics = () => useAnswer((s) => s.has);
/** Whether this device can draw a map at all. What only works on one is switched off where it can't; no warning ever waits for it. */
export const useCanDraw = () => useGraphics() !== false;

/** Somebody at the keyboard was on a map that's gone, or was sent to one that isn't there: the next one, or the box in its place, takes them. */
let due = false;
/** From the keyboard on to the map, or to the box that stands in its place. */
export function focusMap(within: ParentNode = document) {
  const to = within.querySelector<HTMLElement>(".maplibregl-canvas, [data-no-map]");
  due = !to;
  to?.focus({ preventScroll: true });
}
/** Before a map goes. */
export const leaveFocus = (canvas: Element) => void (due ||= document.activeElement === canvas);
/** Once there's a map again, or the box. Whoever has gone on meanwhile isn't called back. */
export function takeFocus(within?: ParentNode) {
  if (due && document.activeElement === document.body) focusMap(within);
  due = false;
}
