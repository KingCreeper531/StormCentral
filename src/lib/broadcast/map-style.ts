/**
 * The basemap on air: quiet enough for the radar and the words, with names of
 * our own (lib/broadcast/marks.ts) in place of its small ones. Whatever
 * someone chose for their map themselves stays.
 */
import { DEFAULT_MAP_STYLE, type MapStyle } from "../map/style";

const LINES = {
  light: { roads: "#b7bec9", counties: "#b9bfc8", states: "#6d7683" },
  dark: { roads: "#5b6779", counties: "#3d4756", states: "#8390a3" },
} as const;

export function airMapStyle(s: MapStyle, dark: boolean): MapStyle {
  const c = LINES[dark ? "dark" : "light"];
  const d = DEFAULT_MAP_STYLE;
  return {
    ...s,
    placeLabels: false,
    roadLabels: false,
    waterLabels: false,
    poiLabels: false,
    buildings: false,
    roads: s.roads === d.roads ? "major" : s.roads,
    roadColor: s.roadColor ?? c.roads,
    states: { ...s.states, color: s.states.color ?? c.states, width: s.states.width === d.states.width ? 1.4 : s.states.width },
    counties: { ...s.counties, color: s.counties.color ?? c.counties, show: s.counties.show === d.counties.show ? "always" : s.counties.show },
  };
}
