import { leaveEmpty } from "./empty-tiles";
import type { RadarLayerManager } from "./layer-manager";
import { watchFar } from "./near-tiles";

/** As the loop names its sources. Its own isn't taken from there: that would tie this file to the first load. */
const SOURCE_PREFIX = "radar-src-";
const watched = new WeakSet<RadarLayerManager>();

/** The radar loop holds less: a frame that has just been added takes nothing for tiles without rain, and the loop lets go of those left behind. */
export function lighter(loop: RadarLayerManager, source: string): void {
  if (loop.destroyed) return;
  leaveEmpty(loop.map.getSource(source));
  if (watched.has(loop)) return;
  watched.add(loop);
  watchFar(loop.map, () => (loop.destroyed ? null : loop.frameList.map((f) => ({ id: SOURCE_PREFIX + f.id, forecast: f.forecast, shown: f.id === loop.visibleId }))));
}
