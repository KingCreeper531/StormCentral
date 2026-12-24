import type { PlaceZone } from "../clock";
import type { Translator } from "../i18n";
import { untilIn } from "../weather/view";

/**
 * What a clip of the radar map says about its rotation triangles: when the radar found them. They stand on every frame,
 * also on the ones from before that scan. `scans`: the time of the scan each triangle in the picture is from.
 */
export function tvsClipNote(scans: readonly string[], timeZone: PlaceZone, t: Translator): string | undefined {
  const at = scans.map((s) => Date.parse(s)).filter(Number.isFinite);
  if (!at.length) return undefined;
  const words = (time: number) => untilIn(timeZone, time, time, t);
  const [from, to] = [words(Math.min(...at)), words(Math.max(...at))];
  return from === to
    ? t("Triangle: rotation the radar detected at {time} (TVS). Not a warning", { time: to })
    : t("Triangles: rotation the radar detected from {from} to {to} (TVS). Not a warning", { from, to });
}
