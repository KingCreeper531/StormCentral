import { inCanada, inIslands } from "./abroad";
import { ELSEWHERE_US } from "./abroad-words";
import type { LatLon } from "./geo";
import { inUsWater } from "./us-lakes";
import { in48 } from "./us-outline";

/** Whether a place is surely outside the area the NWS warns for, in Canada or anywhere else. False while that isn't sure, and on the sea and the islands along the coast. */
export const outsideUs = (p: LatLon): boolean => in48(p.lat, p.lon) === false && !inUsWater(p) && (inCanada(p) || inIslands(p) || !ELSEWHERE_US.some(([s, w, n, e]) => p.lat >= s && p.lat <= n && p.lon >= w && p.lon <= e));
