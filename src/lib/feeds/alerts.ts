import { baseRank, clockOff, hazardColor, impactTags, inNationalList, normalizeAlert, normalizeAlerts, POLYGON_EVENTS, type RawAlertFeature } from "../alerts";
import { HttpError } from "../api/http-error";
import { distanceToEdgeKm, geometryContains, type LatLon, type PolygonalGeometry } from "../geo";
import { archiveMaxAge, archiveTime, isoMinute } from "../radar/archive";
import type { AlertsResponse, WeatherAlert } from "../api/types";
import { isAbroad } from "../abroad";
import { nwsZones } from "../nws-point";
import { cached } from "./cache";
import { hearList } from "../device-clock";
import type { Feed } from "./types";
import { badParams, crowded, featuresOf, parseLatLon, upstreamJson, upstreamText } from "./upstream";
import { trueNow } from "./true-time";

const NWS = "https://api.weather.gov/alerts/active";
const HEADERS = { Accept: "application/geo+json" };
/**
 * Warnings are only worth showing while they're current. The server may repeat its last answer for 3 minutes when
 * the NWS fails; an app or browser not at all, so it falls back to the server (feeds/browser.ts) or reports the
 * failure, and the screen keeps the last list marked as such.
 */
const STALE = { staleMs: typeof window === "undefined" ? 3 * 60_000 : 0 };
/** The national list is asked for anew by the server itself every 25 seconds: whoever comes gets it at once, and never one of 45. */
const NATIONAL = { ...STALE, aheadMs: 20_000 };

/** On a good day the server's list is a minute old at most, and the next one here a few seconds later. */
const OLD_MS = 2 * 60_000;
const OLD_STEP_MS = 30_000;
/** When each list came, by our own clock: how old it is doesn't depend on that being right (true-time.ts). */
const came = new WeakMap<AlertsResponse, number>();
const said = new WeakMap<AlertsResponse, AlertsResponse>();
const fresh = (list: AlertsResponse): AlertsResponse => (came.set(list, Date.now()), list);
/** The list, saying how old it is when it stands in for one that didn't come. In steps, so that it's compressed once a step. */
function withAge(list: AlertsResponse): AlertsResponse {
  const age = Date.now() - (came.get(list) ?? Infinity);
  if (!(age > OLD_MS)) return list;
  const old = (Math.floor(age / OLD_STEP_MS) * OLD_STEP_MS) / 1000;
  const before = said.get(list);
  if (before?.old === old) return before;
  const now = { ...list, old };
  said.set(list, now);
  return now;
}

/** The time for a list just loaded. On a server whose clock is still fast, by the list itself (a page has more to go by: device-clock.ts). */
const listNow = (changed: string | undefined) => (typeof window === "undefined" ? trueNow() + clockOff(changed, trueNow()) : trueNow());

/** Everybody's storm-based warnings. */
const national = async (): Promise<AlertsResponse> =>
  withAge(await cached("alerts:national", 45_000, async () => {
    const url = `${NWS}?status=actual&message_type=alert,update&event=${POLYGON_EVENTS.map(encodeURIComponent).join(",")}`;
    const raw = await upstreamJson<{ features?: RawAlertFeature[]; updated?: string }>(url, { headers: HEADERS, timeoutMs: 20_000 });
    hearList(raw.updated);
    const alerts = normalizeAlerts(featuresOf(raw), listNow(raw.updated)).filter((a) => a.geometry);
    return fresh({ alerts, updated: new Date(trueNow()).toISOString(), ...(raw.updated && { listChanged: raw.updated }) });
  }, NATIONAL));

/** Everything that is out: the list, and which alerts without an outline name a zone ("https://api.weather.gov/zones/county/WVC039"). */
interface Everything {
  list: AlertsResponse;
  byZone: Map<string, WeatherAlert[]>;
  /** Whether each of them says where it is. One that doesn't could be anywhere. */
  placed: boolean;
}
/** Some 4 MB, so only loaded while places' own lists can't be had, for all of them at once; nobody waits for the next one (it's 90 seconds old at most then). */
const everything = (): Promise<Everything> =>
  cached("alerts:everything", 30_000, async () => {
    const raw = await upstreamJson<{ features?: RawAlertFeature[]; updated?: string; pagination?: { next?: string } }>(`${NWS}?status=actual&message_type=alert,update`, { headers: HEADERS, timeoutMs: 20_000 });
    if (raw.pagination?.next) throw new Error("not the whole list of alerts");
    hearList(raw.updated);
    const alerts = normalizeAlerts(featuresOf(raw), listNow(raw.updated));
    const zones = new Map(featuresOf(raw).map((f) => [f.properties.id, f.properties.affectedZones]));
    // Something is always out somewhere.
    if (!alerts.length) throw new Error("not the whole list of alerts");
    const byZone = new Map<string, WeatherAlert[]>();
    for (const a of alerts) if (!a.geometry) for (const z of zones.get(a.id) ?? []) byZone.set(z, [...(byZone.get(z) ?? []), a]);
    return { list: fresh({ alerts, updated: new Date(trueNow()).toISOString(), ...(raw.updated && { listChanged: raw.updated }) }), byZone, placed: alerts.every((a) => a.geometry || zones.get(a.id)?.length) };
  }, { ...STALE, behindMs: 60_000 });

/** The map's outlines are simplified, by some 400 m: this close to the edge one doesn't tell. */
const EDGE_KM = 1;
/** Of the alerts for whole counties and zones, those whose outline on our map surely holds the place. */
async function surelyHere(alerts: readonly WeatherAlert[], p: LatLon): Promise<WeatherAlert[]> {
  const { loadNws } = await import("./hazards");
  const shapes = new Map((await loadNws()).alerts.map((a) => [a.id, a.geometry]));
  return alerts.filter((a) => {
    const shape = a.geometry ? null : shapes.get(a.id);
    return shape && geometryContains(shape, p) && distanceToEdgeKm(shape, p) > EDGE_KM;
  });
}

/** `q`, or null when it fails (`failed` may have more to say about that) or takes longer. */
function within<T>(ms: number, q: Promise<T>, failed: (err: unknown) => void = () => {}): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([q, new Promise<null>((done) => (timer = setTimeout(() => done(null), ms)))])
    .catch((err: unknown) => (failed(err), null))
    .finally(() => clearTimeout(timer));
}

/** With this many in line, one more question wouldn't get its turn in time. */
const LONG_LINE = 200;

/** One place's own list: every alert for it. */
async function ownList(p: LatLon): Promise<AlertsResponse> {
  const point = `${p.lat.toFixed(3)},${p.lon.toFixed(3)}`;
  return withAge(await cached(`alerts:${point}`, 60_000, async () => {
    if (crowded("api.weather.gov").waiting >= LONG_LINE) throw new HttpError("Too many requests to api.weather.gov at the moment", 503);
    const raw = await upstreamJson<{ features?: RawAlertFeature[]; updated?: string }>(`${NWS}?status=actual&message_type=alert,update&point=${point}`, { headers: HEADERS });
    hearList(raw.updated);
    return fresh({ alerts: normalizeAlerts(featuresOf(raw), listNow(raw.updated)), updated: new Date(trueNow()).toISOString(), ...(raw.updated && { listChanged: raw.updated }) });
  }, STALE));
}

/** How long a place waits for its own list before the national one stands in. The next to ask may find it here then. */
const OWN_WAIT_MS = 5_000;
/** The same while the weather service refuses questions or they stand in line: waiting for it, thousands would wait for each other. */
const CROWDED_WAIT_MS = 400;
/** Of that, or after its own list failed, how long to wait for what completes the national one: everything that is out, and the place's zones; and for the map. */
const REST_WAIT_MS = 2_500;
/** Roughly where the NWS warns: [south, north, west, east]. Elsewhere the national list says nothing. */
const NWS_AREA = [[24, 49.6, -125.5, -66.5], [51, 72, -180, -129.5], [51, 54, 172, 180], [18, 23, -161, -154], [17, 19, -68, -64], [13, 21, 144, 147], [-15, -11, -172, -168]] as const;
const warnsAt = (p: LatLon) => NWS_AREA.some(([s, n, w, e]) => p.lat >= s && p.lat <= n && p.lon >= w && p.lon <= e) && !isAbroad(p);

/**
 * A place's list. On a storm day thousands ask our server at once, each for a spot of its own, and the weather service
 * may refuse some of the questions. Then the national list, which we have anyway, says which storm-based warnings hold
 * the place. Those for whole counties and zones are in the list of everything, which names the zones, as the weather
 * service matches them itself: with the place's zones known, that makes its own list, all of it. Without them, only what
 * our map surely has over the place comes along, and the answer is `partial`. An own list that is old stands in only
 * while the others aren't newer.
 */
async function placeList(p: LatLon): Promise<AlertsResponse> {
  // (On a phone or in a browser: the server is asked next, or the page says that it doesn't know.)
  if (typeof window !== "undefined") return ownList(p);
  const { few, waiting } = crowded("api.weather.gov");
  const [ownMs, restMs] = few || waiting ? [CROWDED_WAIT_MS, CROWDED_WAIT_MS] : [OWN_WAIT_MS, REST_WAIT_MS];
  const own = ownList(p);
  /** What stands in, asked for once, when the place's own list is that late already or failed. */
  let others: Promise<[Everything | null, string[] | null]> | undefined;
  const ask = () => void (others ??= warnsAt(p) ? Promise.all([within(restMs, everything()), within(restMs, nwsZones(p.lat, p.lon))]) : Promise.resolve([null, null]));
  const early = setTimeout(ask, ownMs - restMs);
  const mine = await within(ownMs, own, (err) => {
    // It doesn't warn for this place: that's an answer.
    if (err instanceof HttpError && err.status === 400) throw err;
  }).finally(() => clearTimeout(early));
  if ((mine && !mine.old) || !warnsAt(p)) return own;
  ask();
  const [all, [rest, zones]] = await Promise.all([national().catch(() => null), others!]);
  const whole = rest && withAge(rest.list);
  if (whole && zones && rest.placed && !whole.old) {
    // The storm-based warnings by the newer of the two lists: that of everything can be 90 seconds behind.
    const storms = all && !(Date.parse(all.listChanged ?? "") < Date.parse(whole.listChanged ?? "")) ? all.alerts : whole.alerts.filter(inNationalList);
    const drawn = [...storms, ...whole.alerts.filter((a) => !inNationalList(a))].filter((a) => a.geometry && geometryContains(a.geometry, p));
    const here = [...new Set([...drawn, ...zones.flatMap((z) => rest.byZone.get(z) ?? [])])];
    return { ...whole, alerts: here.sort((a, b) => b.rank - a.rank) };
  }
  if (!all || (mine && (all.old ?? 0) >= mine.old!)) return own;
  const { alerts, updated, listChanged, old } = all;
  const storm: AlertsResponse = { alerts: alerts.filter((a) => geometryContains(a.geometry, p)), updated, ...(listChanged && { listChanged }), ...(old && { old }), partial: true };
  const more = mine ? mine.alerts.filter((a) => !inNationalList(a)) : ((whole && !whole.old && (await within(restMs, surelyHere(whole.alerts, p)))) || []);
  return more.length ? { ...storm, alerts: [...storm.alerts, ...more].sort((a, b) => b.rank - a.rank) } : storm;
}

/**
 * `scope=national` → storm-based warning polygons (CONUS+).
 * `lat` & `lon`    → every active alert covering a point.
 * `id`             → one alert with its full text (the hazard map sends NWS alerts without it).
 * `product`        → an SPC/WPC product's text from IEM's archive (mesoscale discussions).
 * `at`             → the storm-based warnings in effect at a past time (IEM's archive; warnings have had
 *                    polygons since October 2007).
 */
export const alertsFeed: Feed<AlertsResponse | AlertTextResponse> = {
  path: "/api/alerts",
  maxAge: (sp, data) => (sp.has("at") ? archiveMaxAge(sp.get("at"), 60) : sp.get("scope") === "national" ? 20 : sp.has("product") ? 3600 : (data as AlertsResponse | undefined)?.partial ? 15 : 60),
  async load(sp) {
    if (sp.has("at")) {
      const at = archiveTime(sp.get("at"));
      if (at == null) throw badParams("at must be a time from 1995 to now");
      const ts = isoMinute(at);
      return cached(`alerts:at:${ts}`, archiveMaxAge(ts, 60) * 1000, async () => {
        const raw = await upstreamJson<{ features?: IemSbwFeature[] }>(`https://mesonet.agron.iastate.edu/geojson/sbw.geojson?ts=${ts}`, { timeoutMs: 20_000, picked: true });
        return { alerts: parseIemWarnings(featuresOf(raw)), updated: ts };
      });
    }
    const id = sp.get("id");
    if (id) {
      // NWS CAP identifiers only ("urn:oid:2.49.0.1.840.0.<hash>.<seq>.<n>").
      if (!/^urn:oid:[0-9a-f.]+$/i.test(id) || id.length > 120) throw badParams("invalid alert id");
      // The page asks again every minute while it's open.
      return cached(`alert:${id}`, 30_000, async () => {
        const raw = await upstreamJson<RawAlertFeature>(`${NWS.replace(/\/active$/, "")}/${id}`, { headers: HEADERS, picked: true });
        const { messageType, replacedBy, replacedAt } = raw.properties;
        return { alert: normalizeAlert(raw), text: null, replaced: messageType === "Cancel" || !!(replacedBy || replacedAt) };
      });
    }
    const product = sp.get("product");
    if (product) {
      if (!/^\d{12}-[A-Z]{4}-[A-Z0-9]{6}-[A-Z0-9]{3,8}(?:-[A-Z0-9]{3})?$/.test(product)) throw badParams("invalid product id");
      return cached(`product:${product}`, 3_600_000, async () => ({ alert: null, text: (await upstreamText(`https://mesonet.agron.iastate.edu/api/1/nwstext/${product}`, { picked: true })).trim() }));
    }
    if (sp.get("scope") === "national") return national();

    const p = parseLatLon(sp);
    if (!p) throw badParams("lat/lon required");
    return placeList(p);
  },
};

export interface AlertTextResponse {
  alert: WeatherAlert | null;
  /** Raw product text (SPC/WPC discussions). */
  text: string | null;
  /** The NWS has updated or cancelled the alert since: its own end no longer says whether it's in effect. */
  replaced?: boolean;
}

export interface IemSbwFeature {
  id?: string;
  geometry: { type: string; coordinates: unknown } | null;
  properties: {
    ps: string;
    wfo: string;
    phenomena: string;
    significance: string;
    eventid?: number;
    year?: number;
    issue: string;
    expire_utc?: string;
    polygon_begin?: string;
    polygon_end?: string;
    product_id?: string;
    windtag?: number | null;
    hailtag?: number | null;
    tornadotag?: string | null;
    damagetag?: string | null;
    floodtag_damage?: string | null;
    is_emergency?: boolean;
    is_pds?: boolean;
  };
}

const POLYGONS = new Set<string>(POLYGON_EVENTS);

/**
 * IEM's archive of storm-based warnings (the polygons in effect at a time) as
 * alerts like the live ones: colour, rank and impact tags from the warning's
 * own tags. The text is fetched from IEM's product archive when one is opened.
 */
export function parseIemWarnings(features: IemSbwFeature[]): WeatherAlert[] {
  const out: WeatherAlert[] = [];
  for (const f of features) {
    const p = f.properties;
    // The warnings the live map draws (not river flood warnings or advisories).
    if (!p?.ps || !POLYGONS.has(p.ps) || !f.geometry || (f.geometry.type !== "Polygon" && f.geometry.type !== "MultiPolygon")) continue;
    // IEM keeps one damage tag: the tornado threat on tornado warnings, the thunderstorm threat on severe ones.
    const { tags, bonus } = impactTags({
      event: p.ps,
      tornadoThreat: p.phenomena === "TO" ? p.damagetag : null,
      tstmThreat: p.phenomena === "SV" ? p.damagetag : null,
      ffThreat: p.floodtag_damage,
      tornadoDetection: p.tornadotag,
      tornadoEmergency: !!p.is_emergency && p.phenomena !== "FF",
      ffEmergency: !!p.is_emergency && p.phenomena === "FF",
      pds: !!p.is_pds,
    });
    const rank = baseRank(p.ps) + bonus;
    // The warning's own end. The polygon's comes earlier when an update replaced it, and later when the warning was extended.
    const { expire_utc: end, polygon_end: shapeEnd } = p;
    const ends = (end && shapeEnd && Date.parse(shapeEnd) > Date.parse(end) ? shapeEnd : end) ?? shapeEnd ?? p.issue;
    out.push({
      id: `iem-${f.id ?? `${p.wfo}-${p.phenomena}.${p.significance}-${p.year ?? p.issue.slice(0, 4)}-${p.eventid ?? p.issue}`}`,
      event: p.ps,
      headline: null,
      severity: "Unknown",
      urgency: "Unknown",
      certainty: "Unknown",
      sent: p.polygon_begin ?? p.issue,
      // An updated polygon starts at the update; the warning (and its storm reports) began before.
      ...(p.issue && p.polygon_begin && Date.parse(p.issue) < Date.parse(p.polygon_begin) && { issued: p.issue }),
      effective: p.polygon_begin ?? p.issue,
      expires: ends,
      ends,
      areaDesc: "",
      sender: `NWS ${p.wfo}`,
      description: "",
      instruction: null,
      hazards: {
        // As the live alerts write them: "1.00", "60 MPH".
        maxHail: p.hailtag ? p.hailtag.toFixed(2) : undefined,
        maxWind: p.windtag ? `${p.windtag} MPH` : undefined,
        tornado: p.tornadotag ?? undefined,
        damageThreat: p.damagetag ?? p.floodtag_damage ?? undefined,
      },
      tags,
      color: hazardColor(p.ps),
      rank,
      motion: null,
      geometry: f.geometry as PolygonalGeometry,
      // The text comes from IEM's product archive (`useAlertText`) when it's opened.
      lean: !!p.product_id,
      url: p.product_id ? `https://mesonet.agron.iastate.edu/api/1/nwstext/${p.product_id}` : null,
    });
  }
  return out.sort((a, b) => b.rank - a.rank);
}
