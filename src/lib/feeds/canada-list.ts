import { HttpError } from "../api/http";
import type { PolygonalGeometry } from "../geo";
import { cached } from "./cache";
import { trueNow } from "./true-time";
import { upstreamJson } from "./upstream";

/**
 * Environment Canada's list of everything it has out, one entry for each alert and region. Some 500 on a winter
 * evening, 3.7 MB. Loaded once for everybody: for the map (feeds/hazards.ts) and for the warnings at one place
 * (feeds/canada-alerts.ts).
 */
export interface EcccProps {
  alert_code?: string;
  /** "warning", "watch", "advisory" or "statement": what Canada itself calls it. */
  alert_type?: string;
  alert_name_en?: string;
  alert_name_fr?: string;
  alert_text_en?: string;
  alert_text_fr?: string;
  feature_name_en?: string;
  feature_name_fr?: string;
  province?: string;
  publication_datetime?: string;
  expiration_datetime?: string;
  /** When what it warns of begins. */
  validity_datetime?: string | null;
  event_end_datetime?: string | null;
  risk_colour_en?: string | null;
  risk_colour_fr?: string | null;
  /** "issued", "continued", "changed_from" (in effect, in place of another: "remplace" in French), or "ended": over, though its times may say it goes on. */
  status_en?: string | null;
  impact_en?: string | null;
  confidence_en?: string | null;
}

export interface EcccFeature {
  /** Stays the same while the alert is out in the region, however often it's published anew (132 of 517 were within three hours). */
  id?: string;
  geometry: { type: string; coordinates: unknown } | null;
  properties: EcccProps;
}

export interface CanadaList {
  features: EcccFeature[];
  /** When Canada's server put it together (ISO). */
  asOf: string;
  /** It may lack some: cut short, empty, or half as long as the one before. By it, nothing is taken for over. */
  partial: boolean;
}

// All of it: "no warnings" is said of a place that isn't in the list.
const URL = "https://api.weather.gc.ca/collections/weather-alerts/items?f=json&limit=10000&lang=en";
/** Under a minute: the map's own server asks once a minute (feeds/hazards.ts), and should get a new one each time. */
const LIST_MS = 55_000;

let before = { count: 0, at: 0 };
/** How long a much shorter list is doubted: a storm's end doesn't halve it within minutes, a fault at their end does. */
const DOUBT_MS = 15 * 60_000;

interface Raw {
  features?: EcccFeature[];
  numberMatched?: number;
  timeStamp?: string;
}

export function readCanadaList(raw: Raw, last: { count: number; at: number }, now: number): CanadaList {
  if (!Array.isArray(raw.features)) throw new HttpError("Unrecognised list of Canada's alerts", 502, URL);
  const count = raw.features.length;
  const shrunk = count * 2 < last.count && now - last.at < DOUBT_MS;
  const said = Date.parse(raw.timeStamp ?? "");
  return {
    features: raw.features,
    asOf: new Date(Number.isFinite(said) ? said : now).toISOString(),
    partial: count === 0 || (raw.numberMatched ?? count) > count || shrunk,
  };
}

let heard: ((list: CanadaList) => void) | undefined;
/** Who hears of each new list: our server's record of storm warnings (server/canada-storms-file.ts). */
export const onCanadaList = (tell: (list: CanadaList) => void) => void (heard = tell);

let latest: { list: CanadaList; at: number } | null = null;

/** Canada's list, a minute old at most, or a failure: the map has a rule of its own for what stands in then. */
export const canadaList = (): Promise<CanadaList> =>
  cached(
    "canada-list",
    LIST_MS,
    async () => {
      // They ask not to be sent "no-cache", which a request that isn't to be stored says by itself.
      const raw = await upstreamJson<Raw>(URL, { timeoutMs: 15_000, headers: typeof window === "undefined" ? { "Cache-Control": "max-age=60" } : {} });
      const now = trueNow();
      const list = readCanadaList(raw, before, now);
      // A doubted one isn't what the next is measured by.
      if (!list.partial) before = { count: list.features.length, at: now };
      latest = { list, at: Date.now() };
      heard?.(list);
      return list;
    },
    { staleMs: 0 },
  );

/** How long the last list stands in for the notifications while Canada doesn't answer. It says how old it is (`asOf`). */
const STAND_IN_MS = 8 * 60_000;

export const canadaListOrLast = (): Promise<CanadaList> =>
  canadaList().catch((err: unknown) => {
    if (typeof window === "undefined" && latest && Date.now() - latest.at < STAND_IN_MS) return latest.list;
    throw err;
  });

/** Whether a region's area holds a place, by Canada's own line (the map's is simplified). */
export const holds = (f: EcccFeature, contains: (g: PolygonalGeometry | null) => boolean): boolean => contains(f.geometry as PolygonalGeometry | null);
