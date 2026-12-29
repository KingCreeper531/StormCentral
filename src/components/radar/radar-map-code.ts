import { came } from "./radar-map-came";

/**
 * Fetches the radar's map with every layer, and the map library, half of the radar's code, without starting it. It
 * comes right behind the page's own code (shell/mode-parts): later it would share the line with the warnings of the
 * whole country, and the map would be there a second later.
 *
 * Only the page's own code may import this file, never the app's shell: asked for from there, the bundler can't know that
 * the page is there already, and puts what both need into the map's files once more.
 */
export const radarMapFile = () => import("./radar-map-file");

/** The same, and starts it: that holds a slow phone up for a third of a second. The page is there before it (./map-stage). */
export const radarMap = () =>
  radarMapFile().then((m) => {
    const Map = m.start();
    came();
    return Map;
  });
