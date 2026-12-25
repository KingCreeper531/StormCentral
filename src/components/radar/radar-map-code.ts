/** The radar's map with every layer, and the map library: half of the radar's code, and a slow phone takes half a second to start it. The page is there before it (./radar-stage). */
export const radarMap = () => import("./radar-map").then((m) => m.RadarMap);
