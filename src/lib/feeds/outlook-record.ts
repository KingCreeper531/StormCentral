import { HttpError } from "../api/http";
import type { OutlookRecord } from "../auto-outlook/record-file";
import { cached } from "./cache";
import type { Feed } from "./types";
import { upstreamJson } from "./upstream";

/** Made once a day by .github/workflows/outlook-record.yml (outlook/RECORD.md). */
const RECORD_URL = "https://raw.githubusercontent.com/KingCreeper531/StormCentral/outlook-record-data/record.json";
const HOUR = 3_600_000;

const NOTHING: OutlookRecord = { v: 1, made: "", versions: [] };

export function readRecord(raw: unknown): OutlookRecord {
  const r = raw as OutlookRecord | null;
  const whole = r?.v === 1 && Array.isArray(r.versions) && r.versions.every((v) => v?.ours?.all && v.ours.tested && v.ours.between && v.simple?.all && v.days && v.gaps && Array.isArray(v.list) && (v.shares === null || (v.shares?.ours?.all && v.shares.simple)));
  if (!whole) throw new HttpError("The storm outlook's record can't be read.", 502);
  return r;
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
        return readRecord(raw);
      },
      { staleMs: 48 * HOUR, behindMs: 24 * HOUR },
    ),
};
