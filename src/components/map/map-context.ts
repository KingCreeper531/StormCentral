"use client";

import type { Map as MlMap } from "maplibre-gl";
import { createContext, useContext } from "react";
import { SLOTS } from "@/lib/map/dress";
import type { BaseLayer } from "@/lib/map/style";

export { SLOTS };

/**
 * The map a part of the page is on (map-view provides it). Without a line of the map library itself: the page around
 * the radar's map is there before that library is (radar/first-picture), and mustn't bring it along.
 */
export interface MapCtx {
  map: MlMap | null;
  /** A text-font stack that exists on the basemap's glyph server. */
  font: string[];
  /** The basemap style's own layers (everything that was there before ours). */
  basemap: ReadonlySet<string>;
  /** Those layers as the style was loaded, before any restyling (lib/map/style). */
  baseLayers: readonly BaseLayer[];
  /** The dark basemap is on screen. */
  dark: boolean;
  /** The satellite map stands in for the basemap's area fills (set by SatelliteMapLayer). */
  satellite: boolean;
  setSatellite: (on: boolean) => void;
  /** The county lines are drawn over the radar in place of the basemap's (set by StreetLinesLayer). */
  countiesOver: boolean;
  setCountiesOver: (on: boolean) => void;
}
export type LoadedMap = Pick<MapCtx, "map" | "font" | "basemap" | "baseLayers" | "dark">;
export const UNLOADED: LoadedMap = { map: null, font: [], basemap: new Set(), baseLayers: [], dark: true };
export const MapContext = createContext<MapCtx>({ ...UNLOADED, satellite: false, setSatellite: () => {}, countiesOver: false, setCountiesOver: () => {} });

/**
 * True while the map still has a style. React may run the MapView's cleanup
 * (map.remove()) before its children's, so layer cleanups must check this.
 */
export const mapAlive = (map: MlMap | null): map is MlMap => !!map && !!(map as unknown as { style?: unknown }).style;
export const useMapContext = () => useContext(MapContext);
