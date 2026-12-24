import { MAX_BYTES, readAutoOutlook } from "../auto-outlook/check";
import type { AutoOutlook } from "../auto-outlook/types";
import { HttpError } from "../api/http";
import { cached } from "./cache";
import { trueNow } from "./true-time";
import type { Feed } from "./types";
import { upstreamText } from "./upstream";

/** Written every hour by .github/workflows/auto-outlook.yml (outlook/). GitHub serves it with CORS, for the phone too. */
const PUBLISHED = "https://raw.githubusercontent.com/KingCreeper531/StormCentral/outlook-data/outlook.json";
const MIN = 60_000;

/** Outlooks more than two model runs behind aren't shown (runs come every hour, each a good hour after its time). */
export const MAX_AGE_MS = 210 * MIN;
/** A run's time can't be ahead: a file from the future is broken. A clock may be a little off. */
const AHEAD_MS = 10 * MIN;

/**
 * `leftMs`: how much longer it may be shown, by the right time (true-time.ts). A device counts it down from when the answer came:
 * its own clock can be hours off.
 */
export type AutoOutlookResponse = AutoOutlook & { leftMs: number };

/** The file's text as an outlook. Throws when it's anything else. */
export function parseAutoOutlook(text: string): AutoOutlook {
  if (text.length > MAX_BYTES) throw new HttpError("The automatic outlook's file is too large", 502);
  try {
    return readAutoOutlook(JSON.parse(text));
  } catch {
    throw new HttpError("The automatic outlook can't be read", 502);
  }
}

/** With the time it has left. Throws for one that's too old, over, or from the future. */
export function timeLeft(o: AutoOutlook, now: number): AutoOutlookResponse {
  const run = Date.parse(o.run);
  const leftMs = Math.min(run + MAX_AGE_MS, Date.parse(o.to)) - now;
  if (leftMs <= 0 || run > now + AHEAD_MS) throw new HttpError("The automatic outlook is out of date", 503);
  return { ...o, leftMs };
}

/** While nothing is published yet, GitHub is asked again only this often. */
const NONE_MS = 15 * MIN;
let noneUntil = 0;

/** The automatic storm outlook (an experiment, not an official product). Every failure means "not available", never "no storms". */
export const autoOutlookFeed: Feed<AutoOutlookResponse> = {
  path: "/api/auto-outlook",
  maxAge: (_, data) => Math.max(0, Math.min(120, Math.floor((data as AutoOutlookResponse).leftMs / 1000))),
  async load() {
    if (Date.now() < noneUntil) throw new HttpError("There's no automatic outlook yet", 503);
    const o = await cached("auto-outlook", 2 * MIN, async () => {
      let text: string;
      try {
        text = await upstreamText(PUBLISHED);
      } catch (err) {
        if (err instanceof HttpError && err.status === 404) {
          noneUntil = Date.now() + NONE_MS;
          throw new HttpError("There's no automatic outlook yet", 503);
        }
        throw new HttpError("GitHub, where the automatic outlook is kept, can't be reached", 502);
      }
      return parseAutoOutlook(text);
    });
    return timeLeft(o, trueNow());
  },
};
