import { HttpError } from "../api/http";
import { hasNormals, type AcisStation, type ClimateTable } from "../climate";
import { buildClimate, rankStations } from "../climate-normals";
import { cached } from "./cache";
import type { Feed } from "./types";
import { badParams, parseLatLon, upstreamJson } from "./upstream";
import { trueNow } from "./true-time";

const ACIS = "https://data.rcc-acis.org";

export type ClimateResponse = ClimateTable;

interface AcisReply {
  error?: string;
  meta?: { name?: string; valid_daterange?: [string, string][] };
  smry?: unknown;
  data?: unknown;
}

async function acis<T extends AcisReply>(endpoint: "StnMeta" | "StnData", params: object): Promise<T> {
  const r = await upstreamJson<T>(`${ACIS}/${endpoint}?params=${encodeURIComponent(JSON.stringify(params))}`, { timeoutMs: 20_000 });
  // ACIS reports bad ids and empty results in a 200 response.
  if (r?.error) throw new HttpError(`ACIS: ${r.error}`, 404);
  return r;
}

const dly = { interval: "dly", duration: "dly", groupby: ["year", "01-01", "12-31"], smry_only: 1 };
const RECORD_ELEMS = [
  { name: "maxt", ...dly, smry: { reduce: "max", add: "date" } },
  { name: "mint", ...dly, smry: { reduce: "min", add: "date" } },
  { name: "pcpn", ...dly, smry: { reduce: "max", add: "date" } },
];

/** Stations with a 30-year record that report now, within ~90 km (then ~180 km). */
async function findStations(lat: number, lon: number): Promise<AcisStation[]> {
  for (const d of [0.8, 1.6]) {
    const dLon = d / Math.max(0.3, Math.cos((lat * Math.PI) / 180));
    const bbox = [lon - dLon, lat - d, lon + dLon, lat + d].map((v) => v.toFixed(2)).join(",");
    const raw = await acis("StnMeta", { bbox, elems: "maxt", meta: "name,sids,ll,valid_daterange", sdate: "1991-01-01", edate: "2020-12-31" }).catch((err) => {
      if (err instanceof HttpError && err.status === 404) return { meta: [] };
      throw err;
    });
    const ranked = rankStations(raw, { lat, lon }, trueNow());
    if (ranked.length) return ranked;
  }
  throw new HttpError("No long-record weather station near this location (US only)", 404);
}

const DAY = 86_400_000;

/**
 * One station's records, or null when ACIS has no such station; and its
 * normals. Each kept a day, so the places around one city ask for them once,
 * and apart, so a failed request for normals isn't kept with the records.
 */
const recordsOf = (sid: string) =>
  cached(`climate-records:${sid}`, DAY, () => {
    // Asked for at the same time: nearly every station with a record has them.
    normalsOf(sid).catch(() => {});
    return acis("StnData", { sid, sdate: "por", edate: "por", elems: RECORD_ELEMS, meta: "name,valid_daterange" }).catch((err) => {
      if (err instanceof HttpError && err.status === 404) return null;
      throw err;
    });
  });
const normalsOf = (sid: string) =>
  cached(`climate-normals:${sid}`, DAY, () =>
    acis("StnData", {
      sid,
      // Normals for a leap year give all 366 days.
      sdate: "2024-01-01",
      edate: "2024-12-31",
      elems: [
        { name: "maxt", normal: "1" },
        { name: "mint", normal: "1" },
        { name: "pcpn", normal: "1" },
      ],
    }),
  );

/** The records alone, because ACIS didn't send the normals: shown, but not kept. */
class WithoutNormals extends Error {
  constructor(readonly table: ClimateTable) {
    super("ACIS sent no normals");
  }
}

/**
 * `lat` & `lon`: daily normals and records from the best nearby station (US).
 * The stations near a grid cell are cached for a month, the table for a week.
 */
export const climateFeed: Feed<ClimateResponse> = {
  path: "/api/climate",
  maxAge: (_sp, data) => (data && !hasNormals(data as ClimateResponse) ? 300 : 21_600),
  async load(sp) {
    const p = parseLatLon(sp);
    if (!p) throw badParams("lat/lon required");
    const lat = Math.round(p.lat * 4) / 4;
    const lon = Math.round(p.lon * 4) / 4;
    const stations = await cached(`climate-stations:${lat}:${lon}`, 30 * DAY, () => findStations(lat, lon), { persist: true });
    const best = stations[0]!;
    return cached(
      `climate:${lat}:${lon}`,
      7 * DAY,
      async () => {
        // A threaded record ("PITthr") joins a city's old downtown and newer airport stations: records back to the 1800s.
        // Only some airports carry one (PIT does, nearby AGC doesn't): the nearest is tried first, then the next two together.
        const thread = async (station: AcisStation) => {
          const sid = `${station.faa}thr`;
          const records = await recordsOf(sid).catch(() => null);
          return records && { station, sid, records, name: records.meta?.name };
        };
        const [nearest, ...others] = stations.filter((x) => x.faa && x.distanceKm < 60).slice(0, 3);
        let found = nearest ? await thread(nearest) : null;
        // The nearer of the two counts, without waiting for the other.
        if (!found) for (const next of others.map(thread)) found ??= await next;
        if (!found) {
          const records = await recordsOf(best.sid);
          if (!records) throw new HttpError(`ACIS has no record for ${best.name}`, 404);
          found = { station: best, sid: best.sid, records, name: undefined };
        }
        const normals = await normalsOf(found.sid).catch(() => null);
        const table = buildClimate(found.records, normals, found.station, found.name, found.records.meta?.valid_daterange?.[0]);
        if (!normals) throw new WithoutNormals(table);
        return table;
      },
      { persist: true },
    ).catch((err: unknown) => {
      if (err instanceof WithoutNormals) return err.table;
      throw err;
    });
  },
};
