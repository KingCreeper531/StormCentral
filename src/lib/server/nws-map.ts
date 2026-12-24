import "server-only";
import { loadNws } from "../feeds/hazards";

/**
 * The US alerts with their outlines, as the server keeps them ready for the hazard map (ready.ts). Next.js makes a copy of
 * every module for each route, and a copy of `loadNws` starts with nothing: a route that called its own had a list with
 * holes in it for its first minutes. So the one that's kept ready is left with the process, and taken from there.
 */
const KEY = "stormcentral:nws-map";
const kept = globalThis as { [KEY]?: typeof loadNws };

export const shareNwsMap = () => void (kept[KEY] = loadNws);
export const nwsMap: () => ReturnType<typeof loadNws> = () => (kept[KEY] ?? loadNws)();
