import "server-only";
import { GET as alerts } from "@/app/api/alerts/route";
import { GET as hazards } from "@/app/api/hazards/route";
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

const ask = (path: string, packing = "") => new Request(`http://localhost${path}`, { headers: { "Accept-Encoding": packing } });

/** What everybody's radar asks for. Loaded when the server starts, then kept ready (`aheadMs` in feeds/cache.ts, feeds/held-shapes.ts). */
const SHARED: readonly [Feed, string][] = [
  [alertsFeed, "scope=national"],
  [hazardsFeed, ""],
  [stormCellsFeed, ""],
];

/** The door doesn't stay shut for longer than this: a weather service that doesn't answer mustn't keep everybody out. */
const DOOR_MS = 1_500;

/**
 * Nobody waits for the weather service any more: not whoever comes first, and not whoever comes when a copy has run out.
 * What it gives is done once the country's warnings are there, written and packed as they're asked for, or after
 * `DOOR_MS`. Until then only those who ask for warnings are let in (door.ts): with a crowd at the door the warnings had to be loaded, read
 * and packed between thousands of other answers, and whoever came first waited seven seconds for them.
 */
export function keepReady(): Promise<void> {
  keepWarm();
  keepZones();
  keepPacks();
  shareNwsMap();
  recordStorms();
  hearCanada();
  for (const [feed, query] of SHARED) feed.load(new URLSearchParams(query)).catch(() => {}); // the first visitor asks again
  // The map's packs take a second more, too long to keep everybody out for: whoever asks for them goes ahead (door.ts).
  void hazards(ask("/api/hazards?sources=nws&as=packs")).catch(() => {});
  const asked = ["br", "zstd", "gzip"].map((packing) => alerts(ask("/api/alerts?scope=national", packing)));
  let timer: ReturnType<typeof setTimeout>;
  const enough = new Promise<void>((done) => (timer = setTimeout(done, DOOR_MS)));
  return Promise.race([Promise.allSettled(asked).then(() => {}), enough]).finally(() => clearTimeout(timer));
}
