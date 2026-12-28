import type { Early } from "./canada-early";
import { HttpError } from "../api/http";
import { fields, outline, text, zoned } from "../alerts";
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
  /** Its own time of publication, "" without one: `publication_datetime` is the list's then, another each minute. */
  published?: string;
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
  /**
   * What one of Canada's files says of it before the list does (canada-early.ts): "new" here, goes "on" in newer words, is
   * "worse", or is "over" here, which the list doesn't have yet. It's only for the alert's id on the map (feeds/hazards.ts).
   */
  file?: "new" | "on" | "worse" | "over";
}

export interface CanadaList {
  features: EcccFeature[];
  /** When Canada's server put it together (ISO). */
  asOf: string;
  /** It may lack some: cut short, empty, or half as long as the one before. By it, nothing is taken for over. */
  partial: boolean;
  /** How many of its entries say nowhere they are for, or are none: with any, it never says that there are no warnings somewhere. */
  unread: number;
}

// All of it: "no warnings" is said of a place that isn't in the list.
const URL = "https://api.weather.gc.ca/collections/weather-alerts/items?f=json&limit=10000&lang=en";
/** Under a minute: the map's own server asks once a minute (feeds/hazards.ts), and should get a new one each time. */
const LIST_MS = 55_000;

/** What an entry says, without its outline. */
export type EcccWords = Pick<EcccFeature, "id" | "properties">;
interface State {
  before: { count: number; at: number };
  latest?: { list: CanadaList; at: number };
  /** The words of the one before, for whoever still has that on the screen. */
  older?: EcccWords[];
  loading?: Promise<CanadaList>;
  heard?: (list: CanadaList) => void;
  /** What Canada's files have before its list (canada-early.ts): only on our own server, which is told of them (server/canada-feed.ts). */
  early?: Early;
  /** The list with that, one object for as long as nothing changes. */
  joined?: { from: CanadaList; out: CanadaList; at: number };
}
// One for the whole server: each of its addresses has a copy of this file of its own, and each would load the list again
// and know another one than the map's.
const g = globalThis as typeof globalThis & { __stormcentralCanada?: State };
const state = (): State => (g.__stormcentralCanada ??= { before: { count: 0, at: 0 } });
/** How long a much shorter list is doubted: a storm's end doesn't halve it within minutes, a fault at their end does. */
const DOUBT_MS = 15 * 60_000;

interface Raw {
  features?: unknown[];
  numberMatched?: number;
  timeStamp?: string;
}

/**
 * An entry with every field as the rest expects it. Not by the reader of the US's messages (`readable` in lib/alerts.ts):
 * Canada has fields, names and kinds of its own, and an American name must never be put on one of its warnings. The rule
 * is the same: what's missing comes from what else says it, in French if need be, and an end that isn't there means that
 * it goes on. Null when nothing says where it is.
 */
function careful(f: unknown, asOf: string): EcccFeature | null {
  const geometry = outline(fields(f).geometry);
  if (!geometry) return null;
  const p = fields(fields(f).properties);
  const words = Object.fromEntries(Object.entries(p).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : []))) as Record<string, string | undefined>;
  // Without its type the name says it, or a red tornado warning would be a quiet row.
  const type = words.alert_type?.trim().toLowerCase() || /(?:warning|watch|advisory|statement)$/i.exec(words.alert_name_en?.trim() ?? "")?.[0].toLowerCase() || "alert";
  const name = [words.alert_name_en, words.alert_name_fr, words.alert_short_name_en && `${words.alert_short_name_en} ${type}`].find((n) => n?.trim()) ?? `weather ${type}`;
  const [sent, end] = [zoned(p.publication_datetime) ?? asOf, zoned(p.event_end_datetime)];
  const color = words.risk_colour_en?.trim() || words.risk_colour_fr?.trim();
  const area = words.feature_name_en || words.feature_name_fr;
  return {
    // (Not by the list's own time: that's another each minute, and it would be news each time.)
    id: text(fields(f).id) || `${words.alert_code ?? name}-${area ?? words.province ?? ""}-${zoned(p.publication_datetime) ?? ""}`,
    geometry,
    properties: {
      ...words,
      alert_type: type === "alert" ? undefined : type,
      alert_name_en: name,
      feature_name_en: area,
      publication_datetime: sent,
      published: zoned(p.publication_datetime) ?? "",
      validity_datetime: zoned(p.validity_datetime),
      event_end_datetime: end,
      // An end that is there and can't be read: when the entry runs out isn't it.
      expiration_datetime: !end && p.event_end_datetime ? undefined : (zoned(p.expiration_datetime) ?? end),
      risk_colour_en: color && ({ rouge: "red", jaune: "yellow" }[color.toLowerCase()] ?? color),
      status_en: words.status_en ?? (/^termin/i.test(words.status_fr ?? "") ? "ended" : undefined),
    },
  };
}
const isOver = (f: unknown, now: number) => {
  const p = fields(fields(f).properties);
  return /^ended$/i.test(text(p.status_en) ?? "") || Date.parse(zoned(p.event_end_datetime) ?? zoned(p.expiration_datetime) ?? "") <= now;
};

export function readCanadaList(raw: Raw, last: { count: number; at: number }, now: number): CanadaList {
  if (!Array.isArray(raw.features)) throw new HttpError("Unrecognised list of Canada's alerts", 502, URL);
  const count = raw.features.length;
  const shrunk = count * 2 < last.count && now - last.at < DOUBT_MS;
  const said = Date.parse(raw.timeStamp ?? "");
  const asOf = new Date(Number.isFinite(said) ? said : now).toISOString();
  const read = raw.features.map((f) => careful(f, asOf));
  return {
    features: read.flatMap((f) => f ?? []),
    unread: raw.features.filter((f, i) => !read[i] && !isOver(f, now)).length,
    asOf,
    partial: count === 0 || (raw.numberMatched ?? count) > count || shrunk,
  };
}

/** Who hears of each new list: our server's record of storm warnings (server/canada-storms-file.ts). */
export const onCanadaList = (tell: (list: CanadaList) => void) => void (state().heard = tell);

async function load(): Promise<CanadaList> {
  // They ask not to be sent "no-cache", which a request that isn't to be stored says by itself.
  const raw = await upstreamJson<Raw>(URL, { timeoutMs: 15_000, headers: typeof window === "undefined" ? { "Cache-Control": "max-age=60" } : {} });
  const now = trueNow();
  const s = state();
  const list = readCanadaList(raw, s.before, now);
  // A doubted one isn't what the next is measured by.
  if (!list.partial) s.before = { count: raw.features!.length, at: now };
  s.older = s.latest?.list.features.map(({ id, properties }) => ({ id, properties }));
  s.latest = { list, at: Date.now() };
  s.heard?.(list);
  return list;
}

const JOINED_MS = 30_000;
/** With what the files have before it. Whatever goes wrong with those, the list alone is there. */
function withEarly(list: CanadaList): CanadaList {
  const s = state();
  if (!s.early) return list;
  const at = Date.now();
  if (s.joined?.from === list && Math.abs(at - s.joined.at) < JOINED_MS) return s.joined.out;
  try {
    const out = s.early.join(list, trueNow());
    s.joined = { from: list, out, at };
    return out;
  } catch (err) {
    console.error("[canada] the list goes on without the files:", err instanceof Error ? err.message : err);
    delete s.early;
    return list;
  }
}

export const earlyInCanada = (early: Early) => void (state().early = early);
/** A file has something new: the next answer has it. */
export const canadaIsNews = () => void delete state().joined;

/** Canada's list, a minute old at most, or a failure: the map has a rule of its own for what stands in then. */
export function canadaList(): Promise<CanadaList> {
  const s = state();
  if (s.latest && Math.abs(Date.now() - s.latest.at) < LIST_MS) return Promise.resolve(withEarly(s.latest.list));
  return cached("canada-list", LIST_MS, () => (s.loading ??= load().finally(() => delete s.loading)), { staleMs: 0 }).then(withEarly);
}

/** How long the last list stands in for the notifications while Canada doesn't answer. It says how old it is (`asOf`). */
const STAND_IN_MS = 8 * 60_000;

export const canadaListOrLast = (): Promise<CanadaList> =>
  canadaList().catch((err: unknown) => {
    const { latest } = state();
    if (typeof window === "undefined" && latest && Date.now() - latest.at < STAND_IN_MS) return withEarly(latest.list);
    throw err;
  });

/** The words of the last two lists that came, the newest first, whatever their age. */
export const canadaWordsHeld = (): readonly (readonly EcccWords[])[] => [state().joined?.out.features, state().latest?.list.features, state().older].flatMap((l) => (l ? [l] : []));

/** Whether a region's area holds a place, by Canada's own line (the map's is simplified). */
export const holds = (f: EcccFeature, contains: (g: PolygonalGeometry | null) => boolean): boolean => contains(f.geometry as PolygonalGeometry | null);
