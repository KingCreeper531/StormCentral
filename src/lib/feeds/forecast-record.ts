import { HttpError } from "../api/http";
import { recordNear, type ForecastRecord, type RecordFile } from "../forecast-record";
import { cached } from "./cache";
import type { Feed } from "./types";
import { badParams, parseLatLon, upstreamJson } from "./upstream";

/** Made once a day by the forecast-record job (record/README.md), about 70 KB. */
export const RECORD_URL = "https://raw.githubusercontent.com/KingCreeper531/StormCentral/forecast-record-data/record.json";
const HOUR = 3_600_000;

const NOTHING: RecordFile = { updated: "", since: null, last: null, days: 0, gaps: [], country: [], about30: { n: 0, rained: 0 }, airports: [] };

const file = () =>
  cached(
    "forecast-record",
    HOUR,
    async () => {
      const raw = await upstreamJson<RecordFile>(RECORD_URL).catch((err) => {
        // Before the job's first run there is no such file.
        if (err instanceof HttpError && err.status === 404) return NOTHING;
        throw err;
      });
      if (!Array.isArray(raw?.airports) || !Array.isArray(raw.country) || !Array.isArray(raw.gaps)) throw new HttpError("The forecast record can't be read.", 502);
      return raw;
    },
    { staleMs: 48 * HOUR, behindMs: 24 * HOUR },
  );

/** GET /api/forecast-record?lat&lon — how close the forecast was in the country and at the three nearest airports. */
export const forecastRecordFeed: Feed<ForecastRecord> = {
  path: "/api/forecast-record",
  maxAge: 1800,
  async load(params) {
    const place = parseLatLon(params);
    if (!place) throw badParams("lat and lon are required");
    return recordNear(await file(), place);
  },
};
