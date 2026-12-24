import { HttpError } from "../api/http";
import { readRecord } from "../auto-outlook/record-check";
import type { OutlookRecord } from "../auto-outlook/record-file";
import { cached } from "./cache";
import type { Feed } from "./types";
import { upstreamJson } from "./upstream";

/** Made once a day by .github/workflows/outlook-record.yml (outlook/RECORD.md). */
const RECORD_URL = "https://raw.githubusercontent.com/KingCreeper531/StormCentral/outlook-record-data/record.json";
const HOUR = 3_600_000;

const NOTHING: OutlookRecord = { v: 1, made: "", uncounted: [], versions: [] };

/** The words of a record that can't be read: es/outlook-record.ts has them too. */
export const UNREADABLE = "The storm outlook's record can't be read.";

export function parseRecord(raw: unknown): OutlookRecord {
  try {
    return readRecord(raw);
  } catch {
    throw new HttpError(UNREADABLE, 502);
  }
}

/** GET /api/outlook-record — how the automatic storm outlook did against the severe weather that was reported. */
export const outlookRecordFeed: Feed<OutlookRecord> = {
  path: "/api/outlook-record",
  maxAge: 1800,
  load: () =>
    cached(
      "outlook-record",
      HOUR,
      async () => {
        const raw = await upstreamJson<unknown>(RECORD_URL).catch((err) => {
          // Before the job's first run there is no such file.
          if (err instanceof HttpError && err.status === 404) return NOTHING;
          throw err;
        });
        return raw === NOTHING ? NOTHING : parseRecord(raw);
      },
      { staleMs: 48 * HOUR, behindMs: 24 * HOUR },
    ),
};
