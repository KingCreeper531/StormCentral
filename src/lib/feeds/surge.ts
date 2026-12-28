import { outlineUrl, parseOutline, SLOTS, type SurgeStatus } from "../surge/model";
import { cached } from "./cache";
import { trueNow } from "./true-time";
import type { Feed } from "./types";
import { upstreamJson } from "./upstream";

/** Which storms the National Hurricane Center has a surge map for right now, from when, and how far it reaches. One that can't be read fails them all: a storm left out would read as "none". */
export const surgeFeed: Feed<SurgeStatus> = {
  path: "/api/surge",
  maxAge: 300,
  load: () =>
    cached("surge", 5 * 60_000, async () => {
      const found = await Promise.all(SLOTS.map(async (s) => parseOutline(await upstreamJson(outlineUrl(s.outline)), s.picture, trueNow())));
      return { storms: found.filter((s) => s !== null) };
    }),
};
