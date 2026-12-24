import { baseRank, clockOff, hazardColor, impactTags, normalizeAlert, normalizeAlerts, POLYGON_EVENTS, type RawAlertFeature } from "../alerts";
import type { PolygonalGeometry } from "../geo";
import { archiveMaxAge, archiveTime, isoMinute } from "../radar/archive";
import type { AlertsResponse, WeatherAlert } from "../api/types";
import { cached } from "./cache";
import { hearList } from "../device-clock";
import type { Feed } from "./types";
import { badParams, featuresOf, parseLatLon, upstreamJson, upstreamText } from "./upstream";
import { trueNow } from "./true-time";

const NWS = "https://api.weather.gov/alerts/active";
const HEADERS = { Accept: "application/geo+json" };
/**
 * Warnings are only worth showing while they're current. The server may repeat its last answer for 3 minutes when
 * the NWS fails; an app or browser not at all, so it falls back to the server (feeds/browser.ts) or reports the
 * failure, and the screen keeps the last list marked as such.
 */
const STALE = { staleMs: typeof window === "undefined" ? 3 * 60_000 : 0 };

/**
 * `now=1`: a list this page or app got up to a minute ago isn't enough (before a practice starts, say). Only there: on
 * our server the same words would let anyone have the weather service asked as often as they like.
 */
const NOW_MS = 1_000;
const asksForNow = (sp: URLSearchParams) => typeof window !== "undefined" && sp.has("now");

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
  maxAge: (sp) => (sp.has("at") ? archiveMaxAge(sp.get("at"), 60) : sp.get("scope") === "national" ? 45 : sp.has("product") ? 3600 : 60),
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
    if (sp.get("scope") === "national") {
      return withAge(await cached("alerts:national", 45_000, async () => {
        const url = `${NWS}?status=actual&message_type=alert,update&event=${POLYGON_EVENTS.map(encodeURIComponent).join(",")}`;
        const raw = await upstreamJson<{ features?: RawAlertFeature[]; updated?: string }>(url, { headers: HEADERS, timeoutMs: 20_000 });
        hearList(raw.updated);
        const now = trueNow();
        const alerts = normalizeAlerts(featuresOf(raw), typeof window === "undefined" ? now + clockOff(raw.updated, now) : now).filter((a) => a.geometry);
        return fresh({ alerts, updated: new Date(now).toISOString(), ...(raw.updated && { listChanged: raw.updated }) });
      }, STALE));
    }

    const p = parseLatLon(sp);
    if (!p) throw badParams("lat/lon required");
    const point = `${p.lat.toFixed(3)},${p.lon.toFixed(3)}`;
    return withAge(await cached(`alerts:${point}`, asksForNow(sp) ? NOW_MS : 60_000, async () => {
      const raw = await upstreamJson<{ features?: RawAlertFeature[]; updated?: string }>(`${NWS}?status=actual&message_type=alert,update&point=${point}`, { headers: HEADERS });
      hearList(raw.updated);
      const now = trueNow();
      return fresh({ alerts: normalizeAlerts(featuresOf(raw), typeof window === "undefined" ? now + clockOff(raw.updated, now) : now), updated: new Date(now).toISOString(), ...(raw.updated && { listChanged: raw.updated }) });
    }, STALE));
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
