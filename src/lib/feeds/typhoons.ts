import { HttpError } from "../api/http";
import { cached } from "./cache";
import { trueNow } from "./true-time";
import type { TropicalResponse } from "./tropical";
import { parseAdvisories } from "./typhoons-parse";
import type { Feed } from "./types";
import { upstreamText } from "./upstream";

const IEM_TEXTS = "https://mesonet.agron.iastate.edu/cgi-bin/afos/retrieve.py";
/** Guam numbers the storms it writes about at the same time from 1. */
const PRODUCTS = [1, 2, 3, 4, 5].map((n) => `TCPPQ${n}`).join(",");
const MINUTE = 60_000;

/**
 * The storms the National Weather Service in Guam is writing about (the National Hurricane Center's list ends at 180°).
 * Not all typhoons there are: an empty list only means that Guam has written about none in the last hours.
 */
export const typhoonsFeed: Feed<TropicalResponse> = {
  path: "/api/typhoons",
  maxAge: 300,
  load: () =>
    cached("typhoons", 5 * MINUTE, async (): Promise<TropicalResponse> => {
      const now = trueNow();
      const minute = (ms: number) => `${new Date(ms).toISOString().slice(0, 16)}Z`;
      const url = `${IEM_TEXTS}?pil=${PRODUCTS}&fmt=text&limit=60&sdate=${minute(now - 24 * 60 * MINUTE)}&edate=${minute(now + 60 * MINUTE)}`;
      const storms = parseAdvisories(await upstreamText(url, { noCors: true }), now);
      if (!storms) throw new HttpError("Unrecognised typhoon advisories", 502, url);
      return { storms, updated: new Date(now).toISOString() };
    }),
};
