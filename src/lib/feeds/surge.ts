import { outlineUrl, parseOutline, SLOTS, type SurgeStatus } from "../surge/model";
import { cached } from "./cache";
import { STORMS_URL } from "./tropical";
import { parseCurrentStorms } from "./tropical-parse";
import { trueNow } from "./true-time";
import type { Feed } from "./types";
import { upstreamJson } from "./upstream";

/** Which storms the National Hurricane Center has a surge map for right now, from when, and how far it reaches. One that can't be read fails them all: a storm left out would read as "none". */
export const surgeFeed: Feed<SurgeStatus> = {
  path: "/api/surge",
  maxAge: 300,
  load: () =>
    cached("surge", 5 * 60_000, async () => {
      // Without their names a map still says how high the water may get, only not where there is none (surge/words.ts).
      const names = upstreamJson(STORMS_URL).then(parseCurrentStorms, () => null);
      const outlines = await Promise.all(SLOTS.map(async (s) => [s, await upstreamJson(outlineUrl(s.outline))] as const));
      const storms = (await names)?.map((s) => ({ name: s.name, bin: s.bin ?? null })) ?? null;
      const found = outlines.map(([s, raw]) => parseOutline(raw, s, trueNow(), storms));
      return { storms: found.filter((s) => s !== null) };
    }),
};
