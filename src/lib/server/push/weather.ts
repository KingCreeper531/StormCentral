/** What the watcher asks: the National Weather Service, and to compare how fast it is, Iowa State's list of storm warnings. */
import { HttpError } from "../../api/http";
import { featuresOf, USER_AGENT } from "../../feeds/upstream";
import type { NwsMessage } from "./news";
import { smallSquaresOf, squaresOf, type Rings } from "./squares";

const NWS = "https://api.weather.gov";
const IEM = "https://mesonet.agron.iastate.edu/geojson/sbw.geojson";
const PAGE = 500;
/** After hours of being away: the rest comes with the full list. */
const MAX_PAGES = 5;

async function json<T>(url: string, timeoutMs: number): Promise<T> {
  const res = await fetch(url, { cache: "no-store", headers: { "User-Agent": USER_AGENT, Accept: "application/geo+json" }, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new HttpError(`${new URL(url).host} answered ${res.status}`, res.status, url, Number(res.headers.get("retry-after")) || undefined);
  return (await res.json()) as T;
}

interface Shape {
  type: string;
  coordinates?: unknown;
  geometries?: Shape[];
}
/** A zone's polygons. Some, most of them in Florida and Maryland, come as a collection of shapes. */
const polygonsIn = (g: Shape | null | undefined): Rings[] =>
  g?.type === "Polygon" ? [g.coordinates as Rings] : g?.type === "MultiPolygon" ? (g.coordinates as Rings[]) : (g?.geometries ?? []).flatMap(polygonsIn);

type List = { features?: NwsMessage[]; pagination?: { next?: string } };

export interface Weather {
  /** Every message sent since then, updates and cancellations too. */
  since(time: number): Promise<NwsMessage[]>;
  /** Every message in effect. */
  active(): Promise<NwsMessage[]>;
  /** The squares a zone or county touches, big and small ones: "forecast/SCZ027". */
  squaresIn(code: string): Promise<string[]>;
  /** The storm warnings on Iowa State's list, by event ("2026.KTAE.FF.W.0062"). */
  others(): Promise<string[]>;
}

export const weather = (base = NWS): Weather => ({
  async since(time) {
    const start = `${new Date(Math.floor(time / 60_000) * 60_000).toISOString().slice(0, 19)}Z`;
    const out: NwsMessage[] = [];
    let next: string | undefined = `${base}/alerts?status=actual&limit=${PAGE}&start=${start}`;
    for (let page = 0; next && page < MAX_PAGES; page++) {
      const list: List = await json(next, 10_000);
      const messages = featuresOf(list);
      out.push(...messages);
      // It names a next page even after the last one.
      next = messages.length < PAGE ? undefined : list.pagination?.next;
    }
    return out;
  },
  active: async () => featuresOf(await json<List>(`${base}/alerts/active?status=actual`, 30_000)),
  async squaresIn(code) {
    const squares = new Set(polygonsIn((await json<{ geometry?: Shape | null }>(`${base}/zones/${code}`, 10_000)).geometry).flatMap((polygon) => [...squaresOf(polygon), ...smallSquaresOf(polygon)]));
    if (!squares.size) throw new Error(`No shape for ${code}`);
    return [...squares];
  },
  async others() {
    const list = await json<{ features?: { properties: { year?: number; product_id?: string; phenomena?: string; significance?: string; eventid?: number } }[] }>(IEM, 10_000);
    // The office from the product ("202612231630-KMLB-WGUS82-FLSMLB"): `wfo` has only three letters of it, and outside the lower 48 not always the last three.
    return featuresOf(list).map(({ properties: p }) => `${p.year}.${p.product_id?.split("-")[1]}.${p.phenomena}.${p.significance}.${String(p.eventid).padStart(4, "0")}`);
  },
});
