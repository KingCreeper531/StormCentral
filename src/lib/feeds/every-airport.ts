import { HttpError, withTimeout } from "../api/http";
import type { AirportRow } from "../aviation";
import { AHEAD_MS, type AirportNow } from "../aviation/now";
import { gunzipIfNeeded } from "../pro/nexrad/gzip";
import { cached } from "./cache";
import { trueNow } from "./true-time";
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
/** A file whose newest report is older than this has stopped being renewed. */
const STOPPED_MS = 20 * MIN;
/** The page gives up after 8 seconds (hooks/use-airports-now), and the way without the file takes some of them. */
const FILE_MS = 5_000;
/** Nobody waits longer than this for the names: they come behind, for the next ones. */
const NAMES_MS = 1_000;

/**
 * The service blocks who asks more than 100 times a minute, and the file and the API are one host. So whatever failed
 * rests a minute, and ten after a refusal; and without the file only so many places are asked for.
 */
const REST_MS = MIN;
const REFUSED_MS = 10 * MIN;
const BOXES_A_MINUTE = 30;
const resting = { reports: 0, names: 0, boxes: 0 };
let boxes: number[] = [];
const leftAlone = () => new HttpError("aviationweather.gov is left alone for a while", 503, FILES);

/** Asks unless that has just failed, and remembers when it does. */
async function gently<T>(what: keyof typeof resting, ask: () => Promise<T>): Promise<T> {
  if (Date.now() < resting[what]) throw leftAlone();
  try {
    return await ask();
  } catch (err) {
    const refused = err instanceof HttpError && (err.status === 403 || err.status === 429);
    // One place that fails says nothing about the next one.
    if (refused || what !== "boxes") resting[what] = Date.now() + (refused ? REFUSED_MS : REST_MS);
    throw err;
  }
}

/** The airports around one place from the API, when the file can't be had. */
export const askForBox = <T>(ask: () => Promise<T>): Promise<T> =>
  gently("boxes", () => {
    const now = Date.now();
    boxes = boxes.filter((t) => now - t < MIN);
    if (boxes.length >= BOXES_A_MINUTE) throw leftAlone();
    boxes.push(now);
    return ask();
  });

const file = (name: string, timeoutMs: number): Promise<string> => {
  const url = `${FILES}/${name}`;
  return inTurn(url, async () => {
    const res = await fetch(url, { ...unkept(url), headers: { "User-Agent": USER_AGENT }, signal: withTimeout(undefined, timeoutMs) });
    if (!res.ok) throw new HttpError(`Upstream ${res.status} for aviationweather.gov`, res.status, url);
    return new TextDecoder().decode(await gunzipIfNeeded(new Uint8Array(await res.arrayBuffer()), 2e7));
  });
};

/** One report as the Data API's JSON has it, as far as our readers look. */
interface Report {
  icaoId: string;
  obsTime: string;
  lat: string;
  lon: string;
  elev: string;
  rawOb: string;
  name: string | undefined;
}

/** What each row begins and ends with; what's between is read from the report itself. */
const HEAD = /^raw_text,station_id,observation_time,latitude,longitude,.*,elevation_m\s*$/m;
const ROW = /^"((?:[^"]|"")*)",([^,]*),([^,]*),([^,]*),([^,]*),(?:.*,)?([^,]*)$/;

export function readReports(csv: string, names: ReadonlyMap<string, string> | undefined, nowMs: number): Report[] {
  if (!HEAD.test(csv)) throw new Error("The file of all airports has other columns");
  const out: Report[] = [];
  let newest = -Infinity;
  for (const line of csv.split("\n")) {
    const [, rawOb, icaoId, obsTime, lat, lon, elev] = ROW.exec(line.trimEnd()) ?? [];
    if (!rawOb || !icaoId || !obsTime) continue;
    out.push({ icaoId, obsTime, lat: lat!, lon: lon!, elev: elev!, rawOb: rawOb.replaceAll('""', '"'), name: names?.get(icaoId) });
    const at = Date.parse(obsTime);
    // One airport's clock may run ahead.
    if (at > newest && at <= nowMs + AHEAD_MS) newest = at;
  }
  if (out.length < LEAST) throw new Error(`Only ${out.length} airports in the file of all`);
  if (nowMs - newest > STOPPED_MS) throw new Error("The file of all airports isn't renewed any more");
  return out;
}

/** "Mount Pocono Muni, PA, US", as the Data API writes it. */
export function readNames(json: string): Map<string, string> {
  const rows = JSON.parse(json) as { icaoId?: string; site?: string; state?: string; country?: string }[];
  return new Map(rows.flatMap((r) => (r.icaoId && r.site ? [[r.icaoId, [r.site, r.state, r.country].filter(Boolean).join(", ")] as const] : [])));
}

let known: ReadonlyMap<string, string> | undefined;
/** Without the names a report still counts: it's only told without its town. */
function names(): Promise<ReadonlyMap<string, string> | undefined> {
  const load = () => gently("names", async () => readNames(await file("stations.cache.json.gz", 20_000)));
  const asking = cached("aviation:names", 24 * 60 * MIN, load, { staleMs: 14 * 24 * 60 * MIN }).then(
    (m) => (known = m),
    () => known,
  );
  return Promise.race([asking, new Promise<typeof known>((r) => setTimeout(() => r(known), NAMES_MS))]);
}

export interface EveryAirport {
  now: AirportNow[];
  /** For the map, worked out when somebody first looks at it. */
  rows: () => AirportRow[];
}

/** Asked for once by everybody. The readers come from feeds/aviation, which loads this file on the server alone. */
export const everyAirport = (read: { now: (raw: unknown) => AirportNow[]; rows: (raw: unknown) => AirportRow[] }) =>
  cached("aviation:everyone", 3 * MIN, (): Promise<EveryAirport> =>
    gently("reports", async () => {
      const [csv, towns] = await Promise.all([file("metars.cache.csv.gz", FILE_MS), names()]);
      const raw = readReports(csv, towns, trueNow());
      let rows: AirportRow[] | undefined;
      return { now: read.now(raw), rows: () => (rows ??= read.rows(raw)) };
    }),
  );
