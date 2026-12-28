/** The radar's map with every layer, and the map library: half of the radar's code, and a slow phone takes half a second to start it. The page is there before it (./map-stage). */
export const radarMap = () =>
  import("./radar-map").then((m) => {
    came();
    return m.RadarMap;
  });

let came = () => {};
/** Once it's here. Asks for nothing: the page itself says when that code may start. */
export const radarMapCame = new Promise<void>((ok) => (came = ok));
