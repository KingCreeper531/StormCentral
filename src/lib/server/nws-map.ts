import "server-only";
import type { AlertsResponse } from "../api/types";
import { national } from "../feeds/alerts";
import { airportsNow } from "../feeds/aviation";
import { loadNws } from "../feeds/hazards";

/**
 * The US alerts with their outlines, as the server keeps them ready for the hazard map (ready.ts). Next.js makes a copy of
 * every module for each route, and a copy of `loadNws` starts with nothing: a route that called its own had a list with
 * holes in it for its first minutes. So the one that's kept ready is left with the process, and taken from there. The
 * country's storm warnings and the airports' reports too: a copy would ask for them a second time.
 */
const KEY = "stormcentral:nws-map";
const own = { map: loadNws, storms: (): Promise<AlertsResponse> => national(), airports: airportsNow };
const kept = globalThis as { [KEY]?: typeof own };
const shared = () => kept[KEY] ?? own;

export const shareNwsMap = () => void (kept[KEY] = own);
export const nwsMap: () => ReturnType<typeof loadNws> = () => shared().map();
/** Tornado, thunderstorm and flash flood warnings as everybody's radar gets them: newer than the map's, and from an archive while the weather service doesn't answer. */
export const stormList = () => shared().storms();
export const airports = () => shared().airports();
