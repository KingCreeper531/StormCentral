import { outlineUrl, parseOutline, SLOTS, type SurgeStatus } from "../surge/model";
import { cached } from "./cache";
import { STORMS_URL } from "./tropical";
import { parseCurrentStorms } from "./tropical-parse";
import { trueNow } from "./true-time";
import type { Feed } from "./types";
import { featuresOf, upstreamJson } from "./upstream";

const AT_ONCE = 4;
/** So long a failure counts for everybody: NOAA's server isn't asked again while it refuses. */
const REFUSED_MS = 60_000;
let refused: { err: unknown; at: number } | null = null;

/** The outlines as sent, a few at a time after the first: the first place that's refused ends the round, for the others are on the same server. */
async function askOutlines(): Promise<unknown[]> {
  const raw: unknown[] = [];
  let next = 0;
  let failed = false;
  const one = async () => {
    const i = next++;
    try {
      raw[i] = await upstreamJson(outlineUrl(SLOTS[i]!.outline));
      featuresOf(raw[i] as { features?: unknown[] });
    } catch (err) {
      failed = true;
      throw err;
    }
  };
  await one();
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    while (!failed && next < SLOTS.length) await one();
  }));
  return raw;
}

async function load(): Promise<SurgeStatus> {
  const outlines = await askOutlines();
  // Without their names a map still says how high the water may get, only not where there is none (surge/words.ts).
  const names = await upstreamJson(STORMS_URL).then(parseCurrentStorms, () => null);
  const storms = names?.map((s) => ({ name: s.name, bin: s.bin ?? null })) ?? null;
  return { storms: SLOTS.map((s, i) => parseOutline(outlines[i], s, trueNow(), storms)).filter((s) => s !== null) };
}

/** Which storms the National Hurricane Center has a surge map for right now, from when, and how far it reaches. One that can't be read fails them all: a storm left out would read as "none". */
export const surgeFeed: Feed<SurgeStatus> = {
  path: "/api/surge",
  maxAge: 300,
  load: () =>
    cached("surge", 5 * 60_000, async () => {
      // Told as the failure it was, never as "none". (A clock set back doesn't keep it.)
      const since = refused ? Date.now() - refused.at : -1;
      if (since >= 0 && since < REFUSED_MS) throw refused!.err;
      return load().catch((err: unknown) => {
        refused = { err, at: Date.now() };
        throw err;
      });
    }),
};
