import type { AutoOutlook } from "../auto-outlook/types";
import { HttpError } from "../api/http";
import { cached } from "./cache";
import type { Feed } from "./types";
import { upstreamJson } from "./upstream";

/** Written every hour by .github/workflows/auto-outlook.yml (outlook/). GitHub serves it with CORS, for the phone too. */
const PUBLISHED = "https://raw.githubusercontent.com/KingCreeper531/StormCentral/outlook-data/outlook.json";

const isTime = (v: unknown) => typeof v === "string" && Number.isFinite(Date.parse(v));

/** The file as the app can use it. Throws when it's anything else: half an outlook is none. */
export function parseAutoOutlook(raw: unknown): AutoOutlook {
  const o = raw as AutoOutlook | null;
  const whole =
    o?.v === 1 &&
    [o.run, o.made, o.radar, o.from, o.to].every(isTime) &&
    Array.isArray(o.areas) &&
    o.areas.every((a) => typeof a?.id === "string" && Array.isArray(a.ring) && a.ring.length >= 4 && Array.isArray(a.states) && a.states.length > 0 && a.chance && a.place && a.air && a.model && a.radar);
  if (!whole) throw new HttpError("The automatic outlook can't be read", 502);
  return o;
}

/** The automatic storm outlook (an experiment, not an official product). How old it may be is for whoever shows it: `currentAreas`. */
export const autoOutlookFeed: Feed<AutoOutlook> = {
  path: "/api/auto-outlook",
  maxAge: 120,
  load: () => cached("auto-outlook", 2 * 60_000, async () => parseAutoOutlook(await upstreamJson(PUBLISHED))),
};
