import { addProtocol } from "maplibre-gl";
import type { loadOwnMap } from "./own-map-code";

/**
 * Our own map for a map of the library's: its tiles are got ready, and the library is told who has them. Never the first
 * alone: such a map stays empty without a word. (Radar's picture before the map does without the library: radar/map-stage.)
 * `houses`: whether 3D buildings are on.
 */
export function startOwn(m: Pick<Awaited<ReturnType<typeof loadOwnMap>>, "startOwnMap" | "SCHEME" | "ownProtocol">, houses: () => boolean) {
  m.startOwnMap(houses);
  addProtocol(m.SCHEME, m.ownProtocol);
}
