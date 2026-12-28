import { HttpError, retryOnce, withTimeout } from "../api/http";
import type { AirportRow } from "../aviation";
import type { AirportNow } from "../aviation/now";
import { gunzipIfNeeded } from "../pro/nexrad/gzip";
import { cached } from "./cache";
import { inTurn, unkept, USER_AGENT } from "./upstream";

/**
 * Every airport's newest report at once, for our server: the two files aviationweather.gov makes for those who ask often.
 * Its Data API thins a box out ("metar?bbox=40,-80,50,-70" gives 92 airports of New York and New England, without
 * LaGuardia, Central Park or Mount Pocono), so the nearest airport's freezing rain could go unheard. The files leave
 * nobody out: some 5,300 reports in 280 kB, new every minute, and the airports' names in 360 kB, new every day.
 */
const FILES = "https://aviationweather.gov/data/cache";
const MIN = 60_000;
/** Fewer than this is a file cut off or half made, not a quiet hour. */
const LEAST = 3_000;

async function file(name: string, most: number): Promise<string> {
  const url = `${FILES}/${name}`;
  return retryOnce(() =>
    inTurn(url, async () => {
      const res = await fetch(url, { ...unkept(url), headers: { "User-Agent": USER_AGENT }, signal: withTimeout(undefined, 20_000) });
      if (!res.ok) throw new HttpError(`Upstream ${res.status} for aviationweather.gov`, res.status, url);
      return new TextDecoder().decode(await gunzipIfNeeded(new Uint8Array(await res.arrayBuffer()), most));
    }),
  );
}

/** One report as the Data API's JSON has it, as far as our readers look. */
interface Report {
  icaoId: string;
  obsTime: string;
  lat: string;
  lon: string;
  rawOb: string;
  name: string | undefined;
}

/** The report in quotes, the airport, the time, latitude and longitude; what follows is read from the report itself. */
const ROW = /^"((?:[^"]|"")*)",([^,]*),([^,]*),([^,]*),([^,]*),/;

export function readReports(csv: string, names?: ReadonlyMap<string, string>): Report[] {
  const out: Report[] = [];
  for (const line of csv.split("\n")) {
    const [, rawOb, icaoId, obsTime, lat, lon] = ROW.exec(line) ?? [];
    if (rawOb && icaoId && obsTime) out.push({ icaoId, obsTime, lat: lat!, lon: lon!, rawOb: rawOb.replaceAll('""', '"'), name: names?.get(icaoId) });
  }
  if (out.length < LEAST) throw new Error(`Only ${out.length} airports in the file of all`);
  return out;
}

/** "Mount Pocono Muni, PA, US", as the Data API writes it. */
export function readNames(json: string): Map<string, string> {
  const rows = JSON.parse(json) as { icaoId?: string; site?: string; state?: string; country?: string }[];
  return new Map(rows.flatMap((r) => (r.icaoId && r.site ? [[r.icaoId, [r.site, r.state, r.country].filter(Boolean).join(", ")] as const] : [])));
}

/** Without the names a report still counts: it's only told without its town. */
const names = () => cached("aviation:names", 24 * 60 * MIN, async () => readNames(await file("stations.cache.json.gz", 2e7)), { staleMs: 14 * 24 * 60 * MIN }).catch(() => undefined);

export interface EveryAirport {
  now: AirportNow[];
  /** For the map, worked out when somebody first looks at it. */
  rows: () => AirportRow[];
}

/** Asked for once by everybody. The readers come from feeds/aviation, which loads this file on the server alone. */
export const everyAirport = (read: { now: (raw: unknown) => AirportNow[]; rows: (raw: unknown) => AirportRow[] }) =>
  cached("aviation:everyone", 3 * MIN, async (): Promise<EveryAirport> => {
    const [csv, known] = await Promise.all([file("metars.cache.csv.gz", 2e7), names()]);
    const raw = readReports(csv, known);
    let rows: AirportRow[] | undefined;
    return { now: read.now(raw), rows: () => (rows ??= read.rows(raw)) };
  });
