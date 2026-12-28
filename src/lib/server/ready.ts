import "server-only";
import { alertsFeed } from "../feeds/alerts";
import { keepWarm } from "../feeds/cache";
import { hazardsFeed } from "../feeds/hazards";
import { stormCellsFeed } from "../feeds/storm-cells";
import type { Feed } from "../feeds/types";
import { hearCanada } from "./canada-feed";
import { recordStorms } from "./canada-storms-file";
import { keepPacks } from "./hazard-packs-file";
import { shareNwsMap } from "./nws-map";
import { keepZones } from "./zone-shapes";

/** What everybody's radar asks for. Loaded when the server starts, then kept ready (`aheadMs` in feeds/cache.ts, feeds/held-shapes.ts). */
const SHARED: readonly [Feed, string][] = [
  [alertsFeed, "scope=national"],
  [hazardsFeed, ""],
  [stormCellsFeed, ""],
];

/** Nobody waits for the weather service any more: not whoever comes first, and not whoever comes when a copy has run out. */
export function keepReady() {
  keepWarm();
  keepZones();
  keepPacks();
  shareNwsMap();
  recordStorms();
  hearCanada();
  for (const [feed, query] of SHARED) feed.load(new URLSearchParams(query)).catch(() => {}); // the first visitor asks again
}
