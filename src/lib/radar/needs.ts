import type { Need } from "@/lib/needs";
import type { RadarSettings } from "@/store/app-store";

/** The radar settings that show nothing without another one (lib/needs.ts). What they turn on stays on. */
export const RADAR_NEEDS: readonly Need<RadarSettings>[] = [
  // The paths belong to the warned storms, and are drawn with their warnings.
  { id: "showTracks", isOn: (r) => r.showTracks, isMet: (r) => r.showWarnings, turnOn: { showWarnings: true }, stays: true },
  // An hour ahead is where the rain moves: wind and debris can't be moved along.
  { id: "nowcast", isOn: (r) => r.nowcast, isMet: (r) => r.source === "mosaic" || r.family === "reflectivity", turnOn: { family: "reflectivity" }, stays: true },
  // The forecast model draws the whole country, not one radar's view.
  { id: "future", isOn: (r) => r.future, isMet: (r) => r.source === "mosaic", turnOn: { source: "mosaic", family: "reflectivity" }, stays: true },
];

/** The same in Broadcast mode, which draws the leading warning's path whether or not the other warnings are on the map. */
export const AIR_NEEDS = RADAR_NEEDS.filter((n) => n.id !== "showTracks");
