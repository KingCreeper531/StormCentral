import type { Map as MlMap } from "maplibre-gl";

/** A little longer than one scan takes to fade into the next (`crossfadeFor` in lib/radar/playback.ts). */
const SETTLE_MS = 300;

/**
 * Copies a map for a picture that's held. The words over it name the scan that
 * had just come, but the map is still fading into it: a copy of its next frame
 * would show the scan before, for as long as the picture is held. So it copies
 * until the fade is over. A map's canvas can only be read while it draws.
 */
export function copySettled(
  map: Pick<MlMap, "on" | "off" | "triggerRepaint">,
  copy: () => void,
  /** The loop is at another scan by now: one copy, the closest there is. */
  { moved }: { moved: boolean },
): /** Stops it, before the map draws the loop's next scan. */ () => void {
  let settled = moved;
  const onRender = () => {
    copy();
    if (settled) stop();
  };
  // A loop that's paused draws nothing by itself, and what is dragged later isn't part of the picture.
  const timer = setTimeout(() => {
    settled = true;
    map.triggerRepaint();
  }, SETTLE_MS);
  const stop = () => {
    clearTimeout(timer);
    map.off("render", onRender);
  };
  map.on("render", onRender);
  map.triggerRepaint();
  return stop;
}
