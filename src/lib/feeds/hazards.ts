/**
 * Every active hazard polygon, not just storm-based warnings: the NWS
 * watch/warning/advisory map (zone- and county-based products as drawn on
 * weather.gov), SPC mesoscale discussions and watch boxes, WPC mesoscale
 * precipitation discussions, and the national warnings of Canada (ECCC) and
 * Germany (DWD).
 *
 * The NWS map layer has no product text, so those alerts are sent "lean" (no
 * description): the full text is fetched from api.weather.gov when one is
 * opened (`/api/alerts?id=`). Each source is fetched and cached separately; a
 * failing source drops out without taking the rest with it. The NWS shapes are
 * kept and only new ones loaded (see held-shapes.ts).
 */
import "../civil-orders-known";
import { canadaAdvice, canadaRank, canadaSeverity, canadaTells } from "../canada-advice";
import { canadaVersion, type CanadaFrench } from "../canada-details";
import { shortHash } from "../short-hash";
import { isPast, trueNow } from "./true-time";
import { endsAt, NEVER_ENDS } from "../alerting/told";
import { alertCategory, baseRank, CATEGORY_COLORS, hazardColor, POLYGON_EVENTS, type AlertCategory, type RawAlertFeature, readable, readAlerts, hasEnded } from "../alerts";
import type { AlertsResponse, AlertSource, WeatherAlert } from "../api/types";
import type { LatLon, PolygonalGeometry } from "../geo";
import { IS_STATIC_BUNDLE } from "../platform";
import { cached } from "./cache";
import { canadaList, type CanadaList, type EcccFeature, type EcccProps } from "./canada-list";
import { heldShapes, type ListedAlert, type SourceAlerts } from "./held-shapes";
import type { Feed } from "./types";
import { featuresOf, upstreamJson } from "./upstream";
import { sameParts, setParts } from "../zones/parts";
import { zoneFinder } from "./zone-finder";

const WWA = "https://mapservices.weather.noaa.gov/eventdriven/rest/services/WWA/watch_warn_adv/MapServer/1/query";
const IEM = "https://mesonet.agron.iastate.edu/api/1";
const DWD = "https://maps.dwd.de/geoserver/dwd/ows?service=WFS&version=2.0.0&request=GetFeature&typeName=dwd:Warnungen_Gemeinden_vereinigt&outputFormat=application/json&srsName=EPSG:4326";

type Position = [number, number];
type Polygon = Position[][];
interface GeoFeature<P> {
  geometry: { type: string; coordinates: unknown } | null;
  properties: P;
}
interface FeatureCollection<P> {
  features?: (GeoFeature<P> & { file?: EcccFeature["file"] })[];
}

export interface HazardsResponse extends AlertsResponse {
  /** Sources that failed this time (their polygons are missing, unless `kept` has them), or that are still loading. */
  failed: AlertSource[];
  /** When "nws" is among them but it's known what's out: the ids of the alerts whose shapes aren't here yet. */
  missing?: string[];
  /** When the US list is from, if the server hasn't been able to load it anew for longer than usual. */
  asOf?: number;
  /** The same of every source, each on its own: what the page goes by for how old a list is. */
  read?: Partial<Record<AlertSource, number>>;
  /** Canada's list may lack some, or has one that nobody can tell where it is for: it never says that there are none. */
  unsure?: true;
  /** In the app: failed sources whose last polygons are still shown, and when those were loaded (keepFailedSources). */
  kept?: Partial<Record<AlertSource, number>>;
  /** From our server: which of its answers this is. A later one has a higher number, and a server that was started anew has another `run`. */
  made?: { run: string; n: number };
  /** In a browser: put together from packs (hazard-packs-client.ts), so an alert that stays is the same object. */
  packed?: true;
  /** In a browser: only what's near the place so far. The rest is on its way. */
  part?: true;
}

/* ---------- Geometry helpers ---------- */

/** Douglas–Peucker on one ring (degrees), keeping at least a triangle. */
export function simplifyRing(ring: Position[], tolerance: number): Position[] {
  if (ring.length <= 4) return ring;
  const keep = new Uint8Array(ring.length);
  const last = ring.length - 1;
  // A closed ring starts and ends on the same point: split it at the vertex farthest from the start.
  let far = 1;
  for (let i = 2; i < last; i++) if (Math.hypot(ring[i]![0] - ring[0]![0], ring[i]![1] - ring[0]![1]) > Math.hypot(ring[far]![0] - ring[0]![0], ring[far]![1] - ring[0]![1])) far = i;
  keep[0] = keep[last] = keep[far] = 1;
  const stack: [number, number][] = [
    [0, far],
    [far, last],
  ];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = ring[a]!;
    const [bx, by] = ring[b]!;
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy) || 1e-12;
    let worst = -1;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = ring[i]!;
      const d = Math.abs(dy * px - dx * py + bx * ay - by * ax) / len;
      if (d > worst) {
        worst = d;
        at = i;
      }
    }
    if (worst > tolerance && at > 0) {
      keep[at] = 1;
      stack.push([a, at], [at, b]);
    }
  }
  const out = ring.filter((_, i) => keep[i]);
  return out.length >= 4 ? out : ring;
}

const round3 = (p: Position): Position => [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000];

/** Polygons of a GeoJSON geometry (Polygon or MultiPolygon), simplified and rounded. */
function polygonsOf(g: GeoFeature<unknown>["geometry"], tolerance: number): Polygon[] {
  if (!g) return [];
  const polys = g.type === "Polygon" ? [g.coordinates as Polygon] : g.type === "MultiPolygon" ? (g.coordinates as Polygon[]) : [];
  return polys
    .map((poly) => poly.map((ring) => simplifyRing(ring, tolerance).map(round3)).filter((ring) => ring.length >= 4))
    .filter((poly) => poly.length > 0);
}

function merge(polys: Polygon[]): PolygonalGeometry | null {
  if (!polys.length) return null;
  return polys.length === 1 ? { type: "Polygon", coordinates: polys[0]! } : { type: "MultiPolygon", coordinates: polys };
}

/** Group features that are pieces of one product (one per zone or area) under a key. */
function group<P>(features: GeoFeature<P>[], key: (p: P) => string, tolerance: number) {
  const out = new Map<string, { props: P; polys: Polygon[]; count: number }>();
  for (const f of features) {
    const k = key(f.properties);
    const polys = polygonsOf(f.geometry, tolerance);
    const g = out.get(k);
    if (g) {
      g.polys.push(...polys);
      g.count++;
    } else out.set(k, { props: f.properties, polys, count: 1 });
  }
  return [...out.values()];
}

const iso = (v: string | number | null | undefined): string | null => {
  if (v == null || v === "") return null;
  const t = typeof v === "number" ? v : Date.parse(v);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
};

/** `onset` as alerts keep it: only when it's later than the alert was sent. */
const ahead = (onset: string | null, sent: string) => (onset && Date.parse(onset) > Date.parse(sent) ? { onset } : {});

function alert(base: Pick<WeatherAlert, "id" | "event" | "sent" | "expires" | "geometry"> & Partial<WeatherAlert> & { source: AlertSource }): WeatherAlert {
  const category: AlertCategory = base.category ?? alertCategory(base.event);
  return {
    headline: null,
    severity: "Unknown",
    urgency: "Unknown",
    certainty: "Unknown",
    effective: base.sent,
    ends: null,
    areaDesc: "",
    sender: "National Weather Service",
    description: "",
    instruction: null,
    hazards: {},
    tags: [],
    color: hazardColor(base.event),
    rank: baseRank(base.event),
    motion: null,
    area: true,
    ...base,
    category,
  };
}

/* ---------- NWS watch / warning / advisory map ---------- */

const WWA_FIELDS = "cap_id,prod_type,phenom,wfo,issuance,onset,expiration,ends,url";
/** The map service sends at most this many rows at a time. */
const WWA_PAGE = 4000;

interface WwaProps {
  cap_id?: string;
  prod_type?: string;
  /** The weather service's code for the danger: fog at sea ("MF") isn't the fog on land ("FG"). */
  phenom?: string;
  wfo?: string;
  issuance?: string;
  onset?: string | null;
  expiration?: string;
  ends?: string | null;
  url?: string | null;
  /** Asked for by our server only (`wwaSays`): the code of the danger, the event's number, its significance, and when the service got the row (epoch ms). */
  event?: string;
  sig?: string;
  idp_ingestdate?: number;
}

type WwaFacts = Pick<WeatherAlert, "id" | "event" | "sent" | "effective" | "expires" | "ends" | "sender" | "url" | "geometry" | "atSea"> & { onset?: string | null };
/** An alert from what the map service says of it; its colour, rank and kind are ours. */
const wwaAlert = ({ id, event, sent, effective, onset, expires, ends, sender, url, geometry, atSea }: WwaFacts): WeatherAlert =>
  alert({ source: "nws", id, event, sent, effective, ...ahead(onset ?? null, sent), expires, ends, sender, lean: true, url, geometry, ...(atSea && { atSea }) });

/** "BOX" of "KBOX". */
const officeOf = ({ wfo }: WwaProps) => (wfo ?? "").trim().replace(/^[KP](?=[A-Z]{3}$)/, "");
const isAtSea = ({ phenom }: WwaProps) => (/^M[FS]$/.test(phenom ?? "") ? { atSea: true as const } : {});

/** When it's over, by the map service's list: a warning until further notice has only the time its message runs out there. */
const endOf = (p: WwaProps) => endsAt({ lean: true, event: p.prod_type ?? "", description: "", headline: null, ends: NEVER_ENDS.test(p.prod_type ?? "") ? null : p.ends?.trim() || null, expires: p.expiration ?? "" });

export function parseWwa(fc: FeatureCollection<WwaProps>, now = trueNow(), tolerance = 0.004): WeatherAlert[] {
  const live = (fc.features ?? []).filter((f) => {
    const p = f.properties;
    const end = endOf(p);
    return p.cap_id && p.prod_type && !isPast(end, now);
  });
  return group(live, (p) => p.cap_id!, tolerance).flatMap(({ props: p, polys }) => {
    const geometry = merge(polys);
    if (!geometry) return [];
    const sent = iso(p.issuance) ?? new Date(now).toISOString();
    return [
      wwaAlert({
        id: p.cap_id!,
        event: p.prod_type!,
        sent,
        effective: iso(p.onset) ?? sent,
        onset: iso(p.onset),
        // Without an end it's taken to go on.
        expires: iso(p.expiration) ?? iso(p.ends) ?? "",
        ends: NEVER_ENDS.test(p.prod_type!) ? null : iso(p.ends),
        sender: officeOf(p) ? `NWS ${officeOf(p)}` : "National Weather Service",
        url: p.url ?? null,
        geometry,
        ...isAtSea(p),
      }),
    ];
  });
}

/** The kinds of alerts asked of api.weather.gov as well: those the national warnings feed has, and the river floods. */
const STORM_EVENTS = [...POLYGON_EVENTS, "Flood Warning", "Flood Advisory"];

/**
 * What the map's last list says besides, for our server where it stands in for the weather service's own
 * (feeds/everything.ts): when the map service got its newest row, and each alert's number as its text has it, by which
 * it's known as the same whoever tells of it.
 */
interface Says {
  made: number;
  vtec: Map<string, string>;
}
interface UsMap {
  says: Says;
  load?: ReturnType<typeof makeNws>;
}
// One for the whole server: each of its addresses has a copy of this file of its own, and each would load the country's
// map again. Not in tests or while developing, where this file is loaded anew to begin with nothing.
const g = globalThis as typeof globalThis & { __stormcentralUsMap?: UsMap };
const fresh = (): UsMap => ({ says: { made: 0, vtec: new Map() } });
const usMap = typeof window === "undefined" && process.env.NODE_ENV === "production" ? (g.__stormcentralUsMap ??= fresh()) : fresh();
export const wwaSays = () => usMap.says;
const MORE_FIELDS = typeof window === "undefined" ? ",event,sig,idp_ingestdate" : "";

/** Every alert on the NWS map, without its shape (one row per zone). */
async function listWwa(): Promise<ListedAlert[]> {
  const out = new Map<string, ListedAlert>();
  const vtec = new Map<string, string>();
  let made = 0;
  for (let offset = 0, more = true; more; offset += WWA_PAGE) {
    const page = await upstreamJson<{ features?: { attributes: WwaProps }[]; exceededTransferLimit?: boolean }>(
      `${WWA}?where=1%3D1&outFields=cap_id,prod_type,phenom,wfo,issuance,expiration,ends${MORE_FIELDS}&orderByFields=objectid&resultOffset=${offset}&returnGeometry=false&f=json`,
      { timeoutMs: 20_000 },
    );
    const rows = featuresOf(page);
    // There's always something out somewhere: an empty list means the service is loading its data anew.
    if (!rows.length) throw new Error("The NWS hazard map has no alerts at the moment");
    for (const { attributes: p } of rows) {
      if (!p.cap_id || !p.prod_type) continue;
      made = Math.max(made, p.idp_ingestdate ?? 0);
      if (/^\d{4}$/.test(p.event ?? "") && /^[A-Z]$/.test(p.sig ?? "") && p.phenom && p.wfo) vtec.set(p.cap_id, `/O.CON.${p.wfo}.${p.phenom}.${p.sig}.${p.event}.000000T0000Z-000000T0000Z/`);
      const known = out.get(p.cap_id);
      if (known) known.zones++;
      else
        out.set(p.cap_id, {
          id: p.cap_id,
          zones: 1,
          rank: baseRank(p.prod_type),
          what: { event: p.prod_type, office: officeOf(p), ...isAtSea(p) },
          end: endOf(p) || Infinity,
          ...(STORM_EVENTS.includes(p.prod_type) && { issued: Date.parse(p.issuance ?? "") || Infinity }),
        });
    }
    more = !!page.exceededTransferLimit;
  }
  usMap.says = { made, vtec };
  return [...out.values()].filter((a) => !isPast(a.end, trueNow()));
}

/**
 * A zone without the islets that rounding to two decimals flattened to a line or a point, unless it has nothing else.
 * The service files a big polygon's holes (whole islands in a marine zone) behind such an islet when one comes in
 * between: they go back to the polygon before it, which is also how the map draws them.
 */
export function withoutSpecks(g: { type: string; coordinates: unknown }): { type: string; coordinates: unknown } {
  const flat = (ring: Position[]) => new Set(ring.map(String)).size < 3;
  const coordinates: Polygon[] = [];
  for (const [outline, ...holes] of (g.type === "Polygon" ? [g.coordinates] : g.coordinates) as Polygon[]) {
    if (!outline) continue;
    if (!flat(outline)) coordinates.push([outline]);
    coordinates.at(-1)?.push(...holes.filter((ring) => !flat(ring)));
  }
  return coordinates.length ? { type: "MultiPolygon", coordinates } : g;
}

/** Drawn from a polygon of their own, always exactly that one, whatever zone it may look like. */
const OWN_POLYGON = /^(?:Tornado|Severe Thunderstorm|Flash Flood|Extreme Wind|Snow Squall|Dust Storm|Special Marine) Warning$/;

/** Notes which zones each alert's rows are, where our server knows them (zones/parts.ts); what is none it knows stays as it was drawn. */
export function noteZones(alerts: readonly WeatherAlert[], rows: readonly GeoFeature<WwaProps>[]): void {
  const finder = zoneFinder();
  if (!finder) return;
  const of = new Map<string, { zones: Set<number>; rest: GeoFeature<WwaProps>[] }>();
  for (const row of rows) {
    const id = row.properties.cap_id;
    if (!id || !row.geometry || OWN_POLYGON.test(row.properties.prod_type ?? "")) continue;
    const got = of.get(id) ?? { zones: new Set(), rest: [] };
    of.set(id, got);
    const zone = finder.find(row.geometry);
    if (zone === null) got.rest.push(row);
    else got.zones.add(zone);
  }
  for (const a of alerts) {
    const { zones, rest } = of.get(a.id) ?? {};
    if (!zones?.size) continue;
    // As it was drawn, whatever the time is by now: one that ends in this very moment is still in the list. No shape of what's left: then all of it stays as it is.
    const left = rest!.length ? parseWwa({ features: rest!.map((f) => ({ ...f, geometry: withoutSpecks(f.geometry!) })) }, 0)[0]?.geometry : null;
    if (left !== undefined) setParts(a, { build: finder.build, zones: [...zones].sort((x, y) => x - y), rest: left });
  }
}

/**
 * These alerts with their shapes, simplified to about a kilometer and rounded to two decimals: zones are drawn for the
 * overview, and with a third decimal and every islet the map of a busy day weighs twice as much.
 */
async function wwaShapes(which: string[] | "all") {
  const where = encodeURIComponent(which === "all" ? "1=1" : `cap_id IN (${which.map((id) => `'${id.replaceAll("'", "''")}'`).join(",")})`);
  const rows = featuresOf(
    await upstreamJson<FeatureCollection<WwaProps>>(
      `${WWA}?where=${where}&outFields=${WWA_FIELDS}&returnGeometry=true&maxAllowableOffset=0.01&geometryPrecision=2&outSR=4326&f=geojson`,
      { timeoutMs: which === "all" ? 40_000 : 15_000 },
    ),
  );
  const features = rows.map((f) => ({ ...f, geometry: f.geometry && withoutSpecks(f.geometry) }));
  // A zone the service has no shape for came as well: it mustn't keep the alert's other zones off the map.
  const zones = new Map<string | undefined, number>();
  for (const { properties: p } of rows) zones.set(p.cap_id, (zones.get(p.cap_id) ?? 0) + 1);
  const alerts = parseWwa({ features });
  noteZones(alerts, rows);
  return alerts.map((alert) => ({ alert, zones: zones.get(alert.id)! }));
}

/** What the map has within some kilometers of a place, for a phone without our server: some 35 KB, not the whole country's megabytes. */
export async function wwaNear({ lat, lon }: LatLon, km: number): Promise<WeatherAlert[]> {
  const where = `where=1%3D1&geometry=${lon},${lat}&geometryType=esriGeometryPoint&inSR=4326&distance=${km * 1000}&units=esriSRUnit_Meter&spatialRel=esriSpatialRelIntersects`;
  return parseWwa(checked(await upstreamJson<FeatureCollection<WwaProps>>(`${WWA}?${where}&outFields=${WWA_FIELDS}&returnGeometry=true&maxAllowableOffset=0.01&geometryPrecision=2&outSR=4326&f=geojson`, { timeoutMs: 15_000 })));
}

/** The storm-based warnings as api.weather.gov has them (minutes ahead of the map service), read like the map's. */
export function parseStormPolygons(features: RawAlertFeature[], now = trueNow()): WeatherAlert[] {
  const live = features.flatMap((f) => readable(f) ?? []).filter((f) => f.geometry && f.properties.messageType !== "Cancel");
  return parseWwa(
    {
      features: live.map(({ geometry, properties: p }) => ({
        geometry: geometry as GeoFeature<WwaProps>["geometry"],
        properties: {
          cap_id: p.id,
          prod_type: p.event,
          wfo: p.parameters?.WMOidentifier?.[0]?.split(" ")[1],
          issuance: p.sent,
          onset: p.onset,
          expiration: p.expires,
          ends: p.ends,
          url: `https://api.weather.gov/alerts/${p.id}`,
        },
      })),
    },
    now,
    0,
  );
}

/* ---------- SPC / WPC ---------- */

interface IemDiscussionProps {
  product_id?: string;
  year?: number;
  num?: number;
  issue?: string;
  expire?: string;
  watch_confidence?: number | null;
  concerning?: string | null;
}

export function parseDiscussions(fc: FeatureCollection<IemDiscussionProps>, kind: "spc" | "wpc", now = trueNow()): WeatherAlert[] {
  return (fc.features ?? []).flatMap((f) => {
    const p = f.properties;
    const expires = iso(p.expire);
    const geometry = merge(polygonsOf(f.geometry, 0.002));
    if (!p.num || !expires || isPast(Date.parse(expires), now) || !geometry) return [];
    const spc = kind === "spc";
    const num = String(p.num).padStart(4, "0");
    const concerning = (p.concerning ?? "").replace(/\s+/g, " ").trim();
    const conf = p.watch_confidence != null ? ` Probability of watch issuance: ${Math.round(p.watch_confidence)}%.` : "";
    return [
      alert({
        source: kind,
        id: `${kind}-${spc ? "md" : "mpd"}-${p.year}-${num}`,
        event: spc ? "Mesoscale Discussion" : "Mesoscale Precipitation Discussion",
        headline: `${spc ? "Mesoscale Discussion" : "MPD"} #${num}${concerning ? ` · ${concerning}` : ""}`,
        sent: iso(p.issue) ?? new Date(now).toISOString(),
        expires,
        sender: spc ? "Storm Prediction Center" : "Weather Prediction Center",
        description: `${concerning ? `Concerning: ${concerning}.` : ""}${conf}`.trim(),
        // The discussion text itself comes from IEM's text archive when opened.
        lean: !!p.product_id,
        url: p.product_id ? `${IEM}/nwstext/${p.product_id}` : null,
        area: false,
        geometry,
      }),
    ];
  });
}

interface WatchOutlineProps {
  type?: string;
  num?: number;
  utc_issued?: string;
  utc_expired?: string;
}

export function parseWatchOutlines(fc: FeatureCollection<WatchOutlineProps>, now = trueNow()): WeatherAlert[] {
  return (fc.features ?? []).flatMap((f) => {
    const p = f.properties;
    const expires = iso(p.utc_expired);
    const geometry = merge(polygonsOf(f.geometry, 0.001));
    if (!p.num || !expires || isPast(Date.parse(expires), now) || !geometry) return [];
    const event = p.type === "TOR" ? "Tornado Watch" : "Severe Thunderstorm Watch";
    return [
      alert({
        source: "spc",
        id: `spc-ww-${p.num}`,
        event,
        headline: `${event} ${p.num}`,
        sent: iso(p.utc_issued) ?? new Date(now).toISOString(),
        expires,
        sender: "Storm Prediction Center",
        description: `The ${event.toLowerCase()} box issued by the Storm Prediction Center. The counties in the watch are drawn by the local NWS offices.`,
        url: `https://www.spc.noaa.gov/products/watch/ww${String(p.num).padStart(4, "0")}.html`,
        area: false,
        // Outline only: the county-based watch underneath carries the fill.
        category: "watch",
        rank: baseRank(event) - 1,
        geometry,
      }),
    ];
  });
}

/* ---------- Canada: Environment and Climate Change Canada ---------- */

const ECCC_RISK: Record<string, string> = { Moderate: "#facc15", Severe: "#f97316", Extreme: "#dc2626" };
/** Not by `\b`, for which "ê" is no letter: "Les SuêTes". */
const titleCase = (s: string) => s.replace(/(^|[^\p{L}'’])(\p{L})/gu, (_, before: string, c: string) => before + c.toUpperCase());

/** What is out of Canada's list, which entries are one alert, and which regions each names: collected once, there can be hundreds for one. */
function ecccAlerts(features: readonly { id?: string | number; file?: EcccFeature["file"]; properties: EcccProps }[], now: number) {
  const out = (p: EcccProps) => !!p.alert_name_en && p.status_en?.toLowerCase() !== "ended" && !isPast(Date.parse(p.event_end_datetime || p.expiration_datetime || ""), now);
  // By color too: two regions with one text, one of them in red, are two alerts.
  const key = (p: EcccProps) => [p.alert_code, p.alert_name_en, p.risk_colour_en, p.province, p.published ?? p.publication_datetime, (p.alert_text_en ?? "").slice(0, 120)].join("|");
  /** English names, each with the French one. */
  const areasOf = new Map<string, Map<string, string>>();
  /**
   * By Canada's own number of the alert ("5591…0506" of "5591…0506_fea1-816"), which stays through all its updates, so
   * that one somebody has open or on air goes on in its newest version. With province and kind it was never two at once
   * in fifteen lists; should it be, both go by their words, or they could change places with the list's order. Before the
   * list has what a file says (canada-early.ts), the plain one is where the alert goes on: in the file's newer words, or
   * else where most of the list's own regions are. Not where it has just come, or is over.
   */
  const ids = new Map<string, string>();
  const shared = new Map<string, number>();
  /** By id, once a file speaks of it: in how many regions each of its alerts goes on. */
  const goesOn = new Map<string, Map<string, number>>();
  const filed = new Set<string>();
  for (const { id: of, file, properties: p } of features) {
    if (!out(p)) continue;
    const k = key(p);
    if (!ids.has(k)) {
      const id = `eccc-${p.province ?? "ca"}-${p.alert_code ?? "x"}-${shortHash(/^(.+)_fea/.exec(String(of ?? ""))?.[1] ?? k)}`;
      ids.set(k, id);
      shared.set(id, (shared.get(id) ?? 0) + 1);
    }
    const id = ids.get(k)!;
    if (file) filed.add(id);
    const on = goesOn.get(id) ?? new Map<string, number>();
    goesOn.set(id, on.set(k, (on.get(k) ?? 0) + (file === "on" ? 10_000 : file === "new" || file === "over" ? 0 : 1)));
    if (!p.feature_name_en) continue;
    const names = areasOf.get(k) ?? new Map<string, string>();
    if (!names.has(p.feature_name_en)) names.set(p.feature_name_en, p.feature_name_fr || p.feature_name_en);
    areasOf.set(k, names);
  }
  const idOf = (p: EcccProps) => {
    const k = key(p);
    const id = ids.get(k)!;
    if (shared.get(id) === 1) return id;
    const [first, second] = filed.has(id) ? [...goesOn.get(id)!].sort((a, b) => b[1] - a[1]) : [];
    return first?.[0] === k && first[1] > second![1] ? id : `${id}-${shortHash(k)}`;
  };
  return { out, key, idOf, areas: (p: EcccProps) => areasOf.get(key(p)) ?? new Map<string, string>() };
}
const ecccSent = (p: EcccProps, now: number) => iso(p.publication_datetime) ?? new Date(now).toISOString();
const ecccText = (p: EcccProps) => (p.alert_text_en ?? "").trim();

export function parseEccc(fc: FeatureCollection<EcccProps>, now = trueNow()): WeatherAlert[] {
  const { out, key, idOf, areas } = ecccAlerts(fc.features ?? [], now);
  const live = (fc.features ?? []).filter((f) => out(f.properties));
  return group(live, key, 0.004).flatMap(({ props: p, polys }) => {
    const geometry = merge(polys);
    if (!geometry) return [];
    const event = titleCase(p.alert_name_en!.trim());
    const severity = canadaSeverity(p.risk_colour_en);
    const advice = canadaAdvice(event, p.alert_type, severity);
    const own = canadaTells(event, ecccText(p));
    const category: AlertCategory = (["warning", "watch", "advisory"] as const).find((c) => c === p.alert_type) ?? "statement";
    return [
      alert({
        source: "eccc",
        id: idOf(p),
        event,
        sent: ecccSent(p, now),
        expires: iso(p.expiration_datetime) ?? "",
        ends: iso(p.event_end_datetime),
        areaDesc: [...areas(p).keys()].join("; "),
        sender: "Environment and Climate Change Canada",
        description: ecccText(p),
        severity,
        rank: canadaRank(event, p.alert_type, severity, baseRank(event)),
        ...(advice && { advice: { ...advice, ...(own && { own }) } }),
        color: ECCC_RISK[severity] || hazardColor(event) || CATEGORY_COLORS[category],
        category,
        url: "https://weather.gc.ca/warnings/index_e.html",
        geometry,
      }),
    ];
  });
}

/**
 * One of the map's Canadian alerts in Environment Canada's own French. Only of the very text, time and regions that are
 * on the reader's screen in English (`version`, lib/canada-details): null for any other, or without all of it.
 */
export function ecccFrench(features: readonly { id?: string | number; properties: EcccProps }[], id: string, version: string, now = trueNow()): CanadaFrench | null {
  const { out, idOf, areas } = ecccAlerts(features, now);
  const p = features.find((f) => out(f.properties) && idOf(f.properties) === id)?.properties;
  const [name, text] = [p?.alert_name_fr?.trim(), p?.alert_text_fr?.trim()];
  if (!p || !name || !text) return null;
  const names = areas(p);
  if (canadaVersion({ sent: ecccSent(p, now), areaDesc: [...names.keys()].join("; "), description: ecccText(p) }) !== version) return null;
  const capital = (s: string) => s.replace(/^\p{L}/u, (c) => c.toUpperCase());
  return { name: capital(name), areaDesc: capital([...names.values()].join("; ")), text };
}

/* ---------- Germany: Deutscher Wetterdienst ---------- */

interface DwdProps {
  IDENTIFIER?: string;
  EVENT?: string;
  SEVERITY?: string;
  HEADLINE?: string;
  DESCRIPTION?: string;
  INSTRUCTION?: string | null;
  EC_AREA_COLOR?: string;
  SENT?: string;
  ONSET?: string;
  EFFECTIVE?: string;
  EXPIRES?: string | null;
  AREADESC?: string | null;
  MSGTYPE?: string;
}

/** DWD event names (German, upper case) in English. */
const DWD_EVENTS: Record<string, string> = {
  WINDBÖEN: "Wind gusts",
  STURMBÖEN: "Gale-force gusts",
  "SCHWERE STURMBÖEN": "Severe gale-force gusts",
  "ORKANARTIGE BÖEN": "Violent storm gusts",
  ORKANBÖEN: "Hurricane-force gusts",
  "EXTREME ORKANBÖEN": "Extreme hurricane-force gusts",
  GEWITTER: "Thunderstorm",
  "STARKES GEWITTER": "Strong thunderstorm",
  "SCHWERES GEWITTER": "Severe thunderstorm",
  "EXTREMES GEWITTER": "Extreme thunderstorm",
  STARKREGEN: "Heavy rain",
  "HEFTIGER STARKREGEN": "Very heavy rain",
  "EXTREM HEFTIGER STARKREGEN": "Extremely heavy rain",
  DAUERREGEN: "Persistent rain",
  "ERGIEBIGER DAUERREGEN": "Heavy persistent rain",
  "EXTREM ERGIEBIGER DAUERREGEN": "Extreme persistent rain",
  SCHNEEFALL: "Snowfall",
  "STARKER SCHNEEFALL": "Heavy snowfall",
  "EXTREM STARKER SCHNEEFALL": "Extreme snowfall",
  SCHNEEVERWEHUNG: "Snow drifts",
  "STARKE SCHNEEVERWEHUNG": "Heavy snow drifts",
  GLÄTTE: "Slippery roads",
  GLATTEIS: "Black ice",
  FROST: "Frost",
  "STRENGER FROST": "Severe frost",
  NEBEL: "Fog",
  HITZE: "Heat",
  "STARKE HITZE": "Severe heat",
  "EXTREME HITZE": "Extreme heat",
  TAUWETTER: "Thaw",
  "STARKES TAUWETTER": "Strong thaw",
  "UV-INDEX": "High UV index",
};

const DWD_SEVERITY: Record<string, string> = { Minor: "Minor", Moderate: "Moderate", Severe: "Severe", Extreme: "Extreme" };

export function parseDwd(fc: FeatureCollection<DwdProps>, now = trueNow()): WeatherAlert[] {
  const live = (fc.features ?? []).filter((f) => {
    const end = Date.parse(f.properties.EXPIRES ?? "");
    return f.properties.IDENTIFIER && f.properties.EVENT && !isPast(end, now);
  });
  return group(live, (p) => p.IDENTIFIER!, 0.004).flatMap(({ props: p, polys }) => {
    const geometry = merge(polys);
    if (!geometry) return [];
    const raw = p.EVENT!.trim().toUpperCase();
    const english = DWD_EVENTS[raw] ?? titleCase(p.EVENT!.toLowerCase());
    const pre = /VORABINFORMATION/i.test(p.HEADLINE ?? "");
    const category: AlertCategory = pre ? "watch" : p.SEVERITY === "Minor" ? "advisory" : "warning";
    const rgb = (p.EC_AREA_COLOR ?? "").split(/\s+/).map(Number);
    const color = rgb.length === 3 && rgb.every((n) => Number.isFinite(n)) ? `#${rgb.map((n) => n.toString(16).padStart(2, "0")).join("")}` : CATEGORY_COLORS[category];
    const sent = iso(p.SENT) ?? new Date(now).toISOString();
    const severity = DWD_SEVERITY[p.SEVERITY ?? ""] ?? "Unknown";
    return [
      alert({
        source: "dwd",
        id: `dwd-${p.IDENTIFIER}`,
        event: `${english} ${pre ? "pre-warning" : category === "advisory" ? "advisory" : "warning"} (DWD)`,
        headline: p.HEADLINE ?? null,
        sent,
        effective: iso(p.ONSET) ?? iso(p.EFFECTIVE) ?? sent,
        ...ahead(iso(p.ONSET), sent),
        expires: iso(p.EXPIRES) ?? new Date(now + 6 * 3_600_000).toISOString(),
        areaDesc: p.AREADESC ?? "",
        sender: "Deutscher Wetterdienst",
        severity,
        description: (p.DESCRIPTION ?? "").trim(),
        instruction: p.INSTRUCTION?.trim() || null,
        color,
        category,
        rank: ({ warning: 32, watch: 24, advisory: 14 } as Record<string, number>)[category]! + ({ Extreme: 30, Severe: 20, Moderate: 10, Minor: 0 }[severity] ?? 0),
        url: "https://www.dwd.de/DE/wetter/warnungen/warnWetter_node.html",
        geometry,
      }),
    ];
  });
}

/* ---------- Feed ---------- */

/** The collection, or an error when it isn't one: read as empty, a failed query would look like no hazards anywhere. */
const checked = <P,>(fc: FeatureCollection<P>): FeatureCollection<P> => ({ features: featuresOf(fc) });

const STORMS = `https://api.weather.gov/alerts/active?status=actual&message_type=alert,update&event=${STORM_EVENTS.map(encodeURIComponent).join(",")}`;

async function storms() {
  const answer = await upstreamJson<{ features?: RawAlertFeature[]; pagination?: { next?: string } }>(STORMS, { headers: { Accept: "application/geo+json" }, timeoutMs: 8_000 });
  const features = featuresOf(answer);
  // One without a polygon can't be drawn until the map service has it too: until then, what it replaces counts as out.
  const out = features.flatMap((f) => readable(f) ?? []).flatMap(({ geometry, properties: p }) => [p.id, ...(geometry ? [] : (p.references ?? []).map((r) => r.identifier))]);
  // Only a complete list says that what isn't on it is over.
  // Nor one with a message that can't be read.
  return { alerts: parseStormPolygons(features), out: new Set(answer.pagination?.next || !features.every((f) => readable(f)) ? [] : out.filter((id) => id !== undefined)) };
}

/** What was cancelled or replaced: the weather service marks its messages as past. Some 25 KB, where the whole list has 4 MB. */
async function gone(): Promise<ReadonlySet<string>> {
  const answer = await upstreamJson<{ features?: RawAlertFeature[]; pagination?: { next?: string } }>("https://api.weather.gov/alerts/active?status=actual&urgency=Past", { headers: { Accept: "application/geo+json" }, timeoutMs: 8_000 });
  const read = readAlerts(featuresOf(answer));
  if (answer.pagination?.next || read.unread.length) throw new Error("not the whole list of what is past");
  return new Set(read.gone);
}

const makeNws = () =>
  heldShapes(
    {
      list: listWwa,
      shapes: wwaShapes,
      storms,
      // A phone without our server spares itself the question.
      ...(typeof window === "undefined" && { gone }),
    },
    { ahead: typeof window === "undefined" },
  );
/** The US map alone: what is out, as drawn. */
export const loadNws = (usMap.load ??= makeNws());

/**
 * The US map's shapes from before our server was started anew (server/hazard-packs-file.ts). What's ours about an alert
 * is worked out again: the version that starts may give a kind another colour or rank than the one that wrote them.
 */
export const restoreShapes = (alerts: readonly WeatherAlert[]) =>
  loadNws.restore(
    alerts.map((a) => {
      const now = wwaAlert(a);
      return JSON.stringify(now) === JSON.stringify(a) ? a : sameParts(a, now);
    }),
  );

/** The list as the map has it, worked out once for each: the same list gives the very same answer. */
const drawn = new WeakMap<CanadaList, Drawn>();
type Drawn = { alerts: WeatherAlert[]; unsure?: true };
function mapOf(list: CanadaList): Drawn {
  const known = drawn.get(list);
  if (known) return known;
  const made: Drawn = { alerts: parseEccc({ features: list.features }), ...((list.partial || list.unread > 0) && { unsure: true }) };
  drawn.set(list, made);
  return made;
}

const SOURCES: { id: AlertSource; /** How long a list counts as new. */ ttl: number; /** How often our own server asks anew by itself, so nobody waits for the source. */ every: number; load: () => Promise<WeatherAlert[] | Drawn> }[] = [
  {
    id: "spc",
    ttl: 120_000,
    every: 60_000,
    load: async () => {
      const [mds, watches] = await Promise.all([
        upstreamJson<FeatureCollection<IemDiscussionProps>>(`${IEM}/nws/spc_mcd.geojson`),
        upstreamJson<FeatureCollection<WatchOutlineProps>>(`${IEM}/spc_watch_outline.geojson`).catch(() => ({ features: [] })),
      ]);
      return [...parseDiscussions(checked(mds), "spc"), ...parseWatchOutlines(watches)];
    },
  },
  { id: "wpc", ttl: 120_000, every: 60_000, load: async () => parseDiscussions(checked(await upstreamJson<FeatureCollection<IemDiscussionProps>>(`${IEM}/nws/wpc_mpd.geojson`)), "wpc") },
  // Loaded once for this map and the notifications together (canada-list.ts).
  { id: "eccc", ttl: 180_000, every: 60_000, load: async () => mapOf(await canadaList()) },
  { id: "dwd", ttl: 200_000, every: 180_000, load: async () => parseDwd(checked(await upstreamJson<FeatureCollection<DwdProps>>(DWD, { timeoutMs: 15_000 }))) },
];

/** As for the storm-based warnings (feeds/alerts.ts), with a little more room: these products change more slowly. */
const STALE = { staleMs: typeof window === "undefined" ? 6 * 60_000 : 0 };
/**
 * How long an answer waits for each source, so one that is down doesn't keep everyone from the rest of the map. Then its
 * last list stands in, if that isn't old, while it goes on loading for the next answer. The app on a phone has no server
 * to fall back to and maybe a slow connection: it waits longer.
 */
const PATIENCE_MS = IS_STATIC_BUNDLE ? 16_000 : 10_000;
/** A source that failed or was late moments ago gets only this long. */
const LATE_PATIENCE_MS = 1_500;
const LATE_FOR_MS = 90_000;
/** A list may stand in for this long after it was loaded: longer than the phone app's 5 minutes between answers. */
const STAND_IN_MS = 6 * 60_000;
const late = new Map<AlertSource, number>();
const latest = new Map<AlertSource, { list: SourceAlerts; at: number; /** The same by the right time. */ read: number }>();
/** When a source's list was loaded, once that is longer ago than usual: it stands in then, and whoever shows it has to know its age. */
const readAt = (id: AlertSource): number | undefined => {
  const [last, usual] = [latest.get(id), SOURCES.find((s) => s.id === id)?.ttl];
  return last && usual && Date.now() - last.at > usual ? last.read : undefined;
};

function loadSource(s: (typeof SOURCES)[number]): Promise<SourceAlerts> {
  const load = async () => {
    try {
      const got = await s.load();
      const { alerts, unsure }: Drawn = Array.isArray(got) ? { alerts: got } : got;
      const before = latest.get(s.id)?.list;
      // Asked anew, and nothing has changed: the same list, or every browser gets it again (a new answer has another time in it).
      const list: SourceAlerts = before && before.unsure === unsure && JSON.stringify(before.alerts) === JSON.stringify(alerts) ? before : { alerts, missing: [], ...(unsure && { unsure }) };
      late.delete(s.id);
      latest.set(s.id, { list, at: Date.now(), read: trueNow() });
      return list;
    } catch (err) {
      late.set(s.id, Date.now());
      throw err;
    }
  };
  return new Promise((resolve, reject) => {
    const hurry = Date.now() - (late.get(s.id) ?? 0) < LATE_FOR_MS;
    const timer = setTimeout(
      () => {
        late.set(s.id, Date.now());
        const last = latest.get(s.id);
        if (last && Date.now() - last.at < STAND_IN_MS) resolve(last.list);
        else reject(new Error(`${s.id} is taking too long`));
      },
      hurry ? LATE_PATIENCE_MS : PATIENCE_MS,
    );
    // How long to wait is decided here, not there.
    cached(`hazards:${s.id}`, s.ttl, load, { ...STALE, patienceMs: Infinity, aheadMs: s.ttl - s.every })
      .then(resolve, reject)
      .finally(() => clearTimeout(timer));
  });
}

const wantedSources = (sp: URLSearchParams) => new Set((sp.get("sources") ?? "nws,spc,wpc,eccc,dwd").split(",").map((s) => s.trim()));

/** Of this server since its start. A browser or phone that puts the list together itself has none. */
const RUN = typeof window === "undefined" && !IS_STATIC_BUNDLE ? Math.random().toString(36).slice(2, 10) : null;
let made = 0;

/** The last answer for each set of sources, with the lists it was put together from. */
const answers = new Map<string, { parts: SourceAlerts[]; data: HazardsResponse }>();

/**
 * `/api/hazards?sources=nws,spc,wpc,eccc,dwd` (all by default). Sorted
 * low-rank first is left to the map; this returns highest rank first like
 * the other alert feeds.
 */
export const hazardsFeed: Feed<HazardsResponse> = {
  path: "/api/hazards",
  // The CDN keeps the map only briefly: the server has the next one ready within a minute, and a cancelled warning
  // mustn't linger. One without the US list, or with an old one, is only kept until that has had time to load.
  maxAge: (_, data) => {
    const { failed, asOf } = data as HazardsResponse;
    if (failed.includes("nws") || asOf) return 5;
    return 15;
  },
  async load(sp) {
    const wanted = wantedSources(sp);
    const picked = [...(wanted.has("nws") ? [{ id: "nws" as const, get: loadNws }] : []), ...SOURCES.filter((s) => wanted.has(s.id)).map((s) => ({ id: s.id, get: () => loadSource(s) }))];
    const results = await Promise.allSettled(picked.map((s) => s.get()));
    const failed: AlertSource[] = [];
    const parts: SourceAlerts[] = [];
    let missing: string[] = [];
    let asOf: number | undefined;
    const read: NonNullable<HazardsResponse["read"]> = {};
    results.forEach((r, i) => {
      if (r.status === "fulfilled") {
        parts.push(r.value);
        if (r.value.missing) missing = [...missing, ...r.value.missing];
        asOf ??= r.value.asOf;
        const at = readAt(picked[i]!.id);
        if (at) read[picked[i]!.id] = at;
      }
      if (r.status === "rejected" || r.value.missing?.length !== 0) failed.push(picked[i]!.id);
    });
    if (asOf) read.nws = asOf;
    const now = trueNow();
    const current = (a: WeatherAlert) => !hasEnded(a, now);
    // Nothing new from any source and nothing ended: the very same answer, so the route doesn't write out 2 MB again
    // and a browser that has it gets an empty 304 (a new `updated` each time would make every answer look changed).
    const key = picked.map((s) => s.id).join(",");
    const last = answers.get(key);
    if (last && last.parts.length === parts.length && last.parts.every((p, i) => p === parts[i]) && JSON.stringify(last.data.read ?? {}) === JSON.stringify(read) && last.data.alerts.every(current)) return last.data;
    const data: HazardsResponse = {
      alerts: parts.flatMap((p) => p.alerts).filter(current).sort((a, b) => b.rank - a.rank),
      updated: new Date(now).toISOString(),
      failed,
      ...(missing.length ? { missing } : {}),
      ...(asOf ? { asOf } : {}),
      ...(Object.keys(read).length && { read }),
      ...(parts.some((p) => p.unsure) && { unsure: true as const }),
      ...(RUN && { made: { run: RUN, n: ++made } }),
    };
    answers.set(key, { parts, data });
    return data;
  },
};
