import { fields, outline, text, zoned } from "../alerts";
import type { WeatherAlert } from "../api/types";
import { HttpError } from "../api/http-error";
import { distanceToGeometryKm, type LatLon, type PolygonalGeometry } from "../geo";
import { cached } from "./cache";
import { trueNow } from "./true-time";
import { upstreamJson } from "./upstream";

/**
 * Environment Canada's warnings for its coastal waters and the Great Lakes, which aren't in its list of weather alerts:
 * they stand with the marine forecast of each area (204 of them, 810 kB). Its usage policy (eccc-msc.github.io/open-data,
 * read December 28, 2026): at most 86,400 questions a day, a client that says who it is, no "no-cache", the source named with
 * a link to the licence, and a warning's content and intent left as they are. So our server asks for all every five
 * minutes at most, and only while somebody asks; a phone without it asks for the spot alone. They have neither a
 * beginning nor an end: none is made up, one is on while the list says "in effect".
 */
const URL = "https://api.weather.gc.ca/collections/marineweather-realtime/items?f=json&lang=en&limit=1000";
const LIST_MS = 5 * 60_000;
/** Areas are forecast anew several times a day. One left alone longer isn't looked after, as Lake Saint-Jean in winter: its silence says nothing. */
const TENDED_MS = 36 * 3_600_000;

export interface CanadaWater {
  areas: { geometry: PolygonalGeometry; tended: boolean; alerts: WeatherAlert[] }[];
  /** When it was read, epoch ms. */
  at: number;
}

const title = (s: string) => s.trim().replace(/(^|\s)(\p{L})/gu, (_, space: string, c: string) => space + c.toUpperCase());
const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const english = (x: unknown) => text(fields(x).en) || text(fields(x).fr) || "";

export function parseCanadaWater(raw: { features?: unknown[]; numberMatched?: number }, now: number): CanadaWater {
  const { features } = raw;
  // Cut short, one near the place may be missing.
  if (!Array.isArray(features) || (raw.numberMatched ?? features.length) > features.length) throw new HttpError("Not the whole list of Canada's marine areas", 502);
  return {
    at: now,
    areas: features.flatMap((f) => {
      const geometry = outline(fields(f).geometry);
      if (!geometry) return [];
      const p = fields(fields(f).properties);
      const sent = zoned(p.lastUpdated);
      const tended = !!sent && now - Date.parse(sent) < TENDED_MS;
      const whole = english(fields(p.area).value);
      const parts = new Map<string, string[]>();
      for (const l of list(fields(p.warnings).locations))
        for (const e of list(fields(l).events)) {
          const [name, status] = [english(fields(e).name), english(fields(e).status)];
          // Without a word on it, it's taken to be on.
          if (name && !/^(ended|termin)/i.test(status)) parts.set(title(name), [...(parts.get(title(name)) ?? []), english(fields(l).name)]);
        }
      const from = sent ?? new Date(now).toISOString();
      const alerts = [...parts].map(
        ([event, names]): WeatherAlert => ({
          id: `eccc-sea-${text(fields(f).id) ?? whole}-${event}`, event, source: "eccc", atSea: true, sent: from, effective: from, expires: "", ends: null,
          // Only the part it's for, when that's not all of it: a gale on eastern Lake Ontario isn't Toronto's.
          areaDesc: names.length === 1 && names[0] !== whole ? names[0]! : "",
          headline: null, severity: "Unknown", urgency: "Unknown", certainty: "Unknown", sender: "Environment and Climate Change Canada", description: "", instruction: null, hazards: {}, tags: [], color: "", rank: 6, motion: null, geometry: null,
        }),
      );
      // One left from summer isn't on.
      return [{ geometry, tended, alerts: tended ? alerts : [] }];
    }),
  };
}

/** They ask not to be sent "no-cache", which a request that isn't to be stored says by itself. */
const once = (url: string, timeoutMs: number) => upstreamJson<{ features?: unknown[]; numberMatched?: number }>(url, { timeoutMs, headers: typeof window === "undefined" ? { "Cache-Control": "max-age=60" } : {} });
/** It answers within three seconds, and now and then not at all: then a second time. */
const ask = (url: string) => once(url, 5_000).catch(() => once(url, 10_000));

export function canadaWater({ lat, lon }: LatLon, km: number): Promise<CanadaWater> {
  if (typeof window === "undefined")
    return cached("canada-water", LIST_MS, async () => {
      const all = parseCanadaWater(await ask(URL), trueNow());
      if (all.areas.length < 100) throw new HttpError("Not the whole list of Canada's marine areas", 502);
      return all;
    });
  const [dy, dx] = [km / 110, km / (110 * Math.cos((lat * Math.PI) / 180))];
  const box = [lon - dx, lat - dy, lon + dx, lat + dy].map((x) => x.toFixed(3)).join(",");
  return cached(`canada-water:${box}`, LIST_MS, async () => parseCanadaWater(await ask(`${URL}&bbox=${box}`), trueNow()));
}

/** The warnings near a place and how far off, and whether the nearest area is looked after now: null where it isn't. Without an area there's nothing to be missed: Brampton lies miles from the lake. */
export function canadaNear({ areas }: CanadaWater, p: LatLon, km: number): { near: { a: WeatherAlert; km: number }[]; known: true | null } {
  const close = areas.map((x) => ({ ...x, km: distanceToGeometryKm(x.geometry, p) })).filter((x) => x.km <= km).sort((a, b) => a.km - b.km);
  return { near: close.flatMap(({ alerts, km }) => alerts.map((a) => ({ a, km }))), known: !close.length || close[0]!.tended || null };
}
