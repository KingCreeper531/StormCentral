import { crowded } from "#turns";
import { NWS, pointAlertsUrl } from "../early";
import { clockOff, lacksOutline, normalizeAlert, POLYGON_EVENTS, readable, readAlerts, type RawAlertFeature } from "../alerts";
import { HttpError } from "../api/http-error";
import { type LatLon } from "../geo";
import { archiveMaxAge, archiveTime, isoMinute } from "../radar/archive";
import type { AlertsResponse, WeatherAlert } from "../api/types";
import { cached } from "./cache";
import type { IemSbwFeature } from "./iem-warnings";
import { hearList } from "../device-clock";
import type { Feed } from "./types";
import { badParams, featuresOf, parseLatLon, upstreamJson, upstreamText } from "./upstream";
import { trueNow } from "./true-time";
import { noteQuestionRefused } from "./weather-service";
import { OLD_MS } from "../warnings-age";

export { NWS };
export const HEADERS = { Accept: "application/geo+json" };
/** Every storm-based warning in the country, and every alert over a point ("35.223,-97.440"). lib/opening-boot asks for them too. */
export const nationalAlertsUrl = () => `${NWS}?status=actual&message_type=alert,update&event=${POLYGON_EVENTS.map(encodeURIComponent).join(",")}`;
/**
 * Warnings are only worth showing while they're current. The server may repeat its last answer for 3 minutes when
 * the NWS fails; an app or browser not at all, so it falls back to the server (feeds/browser.ts) or reports the
 * failure, and the screen keeps the last list marked as such.
 */
export const STALE = { staleMs: typeof window === "undefined" ? 3 * 60_000 : 0 };
/** The national list is asked for anew by the server itself every 25 seconds: whoever comes gets it at once, and never one of 45. */
const NATIONAL = { ...STALE, aheadMs: 20_000 };

/**
 * `now=1`: a list this page or app got up to a minute ago isn't enough (before a practice starts, say). Only there: on
 * our server the same words would let anyone have the weather service asked as often as they like.
 */
const NOW_MS = 1_000;
const asksForNow = (sp: URLSearchParams) => typeof window !== "undefined" && sp.has("now");

const OLD_STEP_MS = 30_000;
/** When each list came, by our own clock: how old it is doesn't depend on that being right (true-time.ts). */
const came = new WeakMap<AlertsResponse, number>();
const said = new WeakMap<AlertsResponse, AlertsResponse>();
export const fresh = (list: AlertsResponse): AlertsResponse => (came.set(list, Date.now()), list);
/** The list, saying how old it is when it stands in for one that didn't come. In steps, so that it's compressed once a step. */
export function withAge(list: AlertsResponse): AlertsResponse {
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
export const listNow = (changed: string | undefined) => (typeof window === "undefined" ? trueNow() + clockOff(changed, trueNow()) : trueNow());

/**
 * If the weather service drops one of the names we ask for, it may refuse the whole question (400), and nobody would get
 * a storm's warning. Then our server asks for everything that is out, some 4 MB, and the names are picked from that. A
 * browser asks our server (feeds/browser.ts).
 */
async function askCountry() {
  const ask = (url: string) => upstreamJson<{ features?: RawAlertFeature[]; updated?: string; pagination?: { next?: string } }>(url, { headers: HEADERS, timeoutMs: 20_000 });
  try {
    return await ask(nationalAlertsUrl());
  } catch (err) {
    if (typeof window !== "undefined" || !(err instanceof HttpError && err.status === 400)) throw err;
    const raw = await ask(`${NWS}?status=actual&message_type=alert,update`);
    if (raw.pagination?.next) throw new Error("not the whole list of alerts");
    noteQuestionRefused("country");
    return raw;
  }
}

/** The last list the weather service gave, however long ago, and how often in a row it has given none since. */
let last: AlertsResponse | undefined;
let failed = 0;
const nwsNational = async (ttlMs = 45_000): Promise<AlertsResponse> =>
  withAge(await cached("alerts:national", ttlMs, async () => {
    try {
      const raw = await askCountry();
      hearList(raw.updated);
      const read = readAlerts(featuresOf(raw), listNow(raw.updated));
      const { unread } = read;
      const alerts = read.alerts.filter((a) => (POLYGON_EVENTS as readonly string[]).includes(a.event));
      const noOutline = alerts.filter(lacksOutline);
      last = fresh({ alerts: alerts.filter((a) => a.geometry), ...(noOutline.length && { noOutline }), ...(unread.length && { unread: unread.length }), updated: new Date(trueNow()).toISOString(), ...(raw.updated && { listChanged: raw.updated }) });
      failed = 0;
      return last;
    } catch (err) {
      failed++;
      throw err;
    }
  }, NATIONAL));

/**
 * One failure can be chance. A server that asks by itself has had several by the time its last list is old. One that only
 * asks when somebody looks (the Windows app's own, or one just started) hasn't: it asks a second time.
 */
const REPEATED = 2;
const AGAIN_MS = 1_000;
/** A weather service that has failed is waited for no longer than this before the archive is asked. */
const LATE_WAIT_MS = 1_000;
/** One that hasn't may only be slow: the archive has neither the warnings' texts nor special weather statements. */
const FIRST_WAIT_MS = 5_000;
/** Everybody's storm-based warnings: the weather service's, or while it doesn't answer for over 2 minutes, on our server, those of an archive (`from`). */
/** `now`: a page asks for one it hasn't kept. Our server's is for everybody and stays as it is. */
export async function national(now = false): Promise<AlertsResponse> {
  if (typeof window !== "undefined") return nwsNational(now ? NOW_MS : undefined);
  let mine = nwsNational();
  /** Its list, or null: it failed or takes too long. */
  const ask = async () => {
    const wait = last && Date.now() - (came.get(last) ?? 0) <= OLD_MS ? null : failed ? LATE_WAIT_MS : FIRST_WAIT_MS;
    let timer: ReturnType<typeof setTimeout> | undefined;
    return Promise.race([mine, ...(wait === null ? [] : [new Promise<null>((done) => (timer = setTimeout(() => done(null), wait)))])])
      .catch(() => null)
      .finally(() => clearTimeout(timer));
  };
  let got = await ask();
  if (failed && failed < REPEATED) {
    // An old one that still stands in has the texts, and is three minutes old at most.
    if (got) return got;
    await new Promise((r) => setTimeout(r, AGAIN_MS));
    mine = nwsNational();
    got = await ask();
  }
  if (got && !got.old) return got;
  return import("./archive-list").then((m) => m.fromArchive(last)).catch(() => got ?? mine);
}

/** With this many in line, one more question wouldn't get its turn in time. */
const LONG_LINE = 200;

/** Places it refused however it was asked, and when: it doesn't warn for those, and isn't asked twice each minute. */
const notCovered = new Map<string, number>();
const COVERED_AGAIN_MS = 60 * 60_000;

/**
 * A 400 is what it says of places it doesn't cover, and also what it would say if it no longer knew a word of our
 * question. So the question is asked once more with the point alone; whoever looks after the server is told if that helps.
 */
async function askPoint(point: string) {
  const ask = (url: string) => upstreamJson<{ features?: RawAlertFeature[]; updated?: string }>(url, { headers: HEADERS });
  try {
    return await ask(pointAlertsUrl(point));
  } catch (err) {
    if (!(err instanceof HttpError && err.status === 400) || Date.now() - (notCovered.get(point) ?? -Infinity) < COVERED_AGAIN_MS) throw err;
    const raw = await ask(`${NWS}?point=${point}`).catch((again) => {
      if (again instanceof HttpError && again.status === 400) {
        if (notCovered.size > 5_000) notCovered.clear();
        notCovered.set(point, Date.now());
      }
      throw again;
    });
    noteQuestionRefused("place");
    return raw;
  }
}

/** One place's own list: every alert for it. */
export async function ownList(p: LatLon, ttlMs = 60_000): Promise<AlertsResponse> {
  const point = `${p.lat.toFixed(3)},${p.lon.toFixed(3)}`;
  return withAge(await cached(`alerts:${point}`, ttlMs, async () => {
    if (crowded("api.weather.gov").waiting >= LONG_LINE) throw new HttpError("Too many requests to api.weather.gov at the moment", 503);
    const raw = await askPoint(point);
    hearList(raw.updated);
    const { alerts, unread } = readAlerts(featuresOf(raw), listNow(raw.updated));
    return fresh({ alerts, ...(unread.length && { unread: unread.length }), updated: new Date(trueNow()).toISOString(), ...(raw.updated && { listChanged: raw.updated }) });
  }, STALE));
}

/** A place's list. (On a phone or in a browser: the server is asked next, or the page says that it doesn't know.) */
const placeList = async (p: LatLon, now: boolean): Promise<AlertsResponse> => (typeof window === "undefined" ? (await import("./everything")).placeList(p) : ownList(p, now ? NOW_MS : undefined));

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
        return { alerts: (await import("./iem-warnings")).parseIemWarnings(featuresOf(raw)), updated: ts };
      });
    }
    const id = sp.get("id");
    if (id) {
      // NWS CAP identifiers only ("urn:oid:2.49.0.1.840.0.<hash>.<seq>.<n>").
      if (!/^urn:oid:[0-9a-f.]+$/i.test(id) || id.length > 120) throw badParams("invalid alert id");
      // The page asks again every minute while it's open.
      return cached(`alert:${id}`, 30_000, async () => {
        const raw = await upstreamJson<RawAlertFeature>(`${NWS.replace(/\/active$/, "")}/${id}`, { headers: HEADERS, picked: true });
        const { messageType, replacedBy, replacedAt } = readable(raw)?.properties ?? {};
        return { alert: normalizeAlert(raw), text: null, replaced: messageType === "Cancel" || !!(replacedBy || replacedAt) };
      });
    }
    const product = sp.get("product");
    if (product) {
      if (!/^\d{12}-[A-Z]{4}-[A-Z0-9]{6}-[A-Z0-9]{3,8}(?:-[A-Z0-9]{3})?$/.test(product)) throw badParams("invalid product id");
      return cached(`product:${product}`, 3_600_000, async () => ({ alert: null, text: (await upstreamText(`https://mesonet.agron.iastate.edu/api/1/nwstext/${product}`, { picked: true })).trim() }));
    }
    if (sp.get("scope") === "national") return national(asksForNow(sp));

    const p = parseLatLon(sp);
    if (!p) throw badParams("lat/lon required");
    return placeList(p, asksForNow(sp));
  },
};

export interface AlertTextResponse {
  alert: WeatherAlert | null;
  /** Raw product text (SPC/WPC discussions). */
  text: string | null;
  /** The NWS has updated or cancelled the alert since: its own end no longer says whether it's in effect. */
  replaced?: boolean;
}
