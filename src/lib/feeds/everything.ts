/**
 * What stands in for a place's own list of alerts when the weather service refuses the question (`placeList`, which
 * feeds/alerts.ts asks). Only our server needs it, so it isn't in the code every page starts with.
 */
import "../civil-orders-known";
import { crowded } from "#turns";
import { knownAbroad } from "../abroad-words";
import { HOLD_MS, isOver, openEnded } from "../alerting/told";
import { alertCategory, inNationalList, readable, readAlerts, type RawAlertFeature } from "../alerts";
import { HttpError } from "../api/http-error";
import type { AlertsResponse, WeatherAlert } from "../api/types";
import { hearList } from "../device-clock";
import { distanceToEdgeKm, geometryContains, outlineHolds, type LatLon, type PolygonalGeometry } from "../geo";
import { fresh, HEADERS, listNow, national, NWS, ownList, STALE, withAge } from "./alerts";
import { cached } from "./cache";
import { trueNow } from "./true-time";
import { featuresOf, upstreamJson } from "./upstream";

/** Everything that is out: the list, and which alerts without an outline name a zone ("https://api.weather.gov/zones/county/WVC039"). */
interface Everything {
  list: AlertsResponse;
  byZone: Map<string, WeatherAlert[]>;
  /** Whether each of them says where it is. One that doesn't could be anywhere, and so could one that can't be read. */
  placed: boolean;
}
/** After the service refused a question (429, 403), none of its kind is asked for this long: each would make the refusing last longer. */
const REFUSED_MS = 60_000;
/**
 * The same after it had an error of its own (503) a few times in a row. Short for the zones: when it answers one question
 * in ten, a place has to get to its own, or it misses a hurricane warning that asking would have brought.
 */
const BROKEN_MS = { list: 5_000, zones: 200 };
/**
 * Lets questions through until the service refuses one, or `errors` in a row had none of its answers: then none for a
 * while, and after that one at a time until it answers again. A single error stops nothing: another place's question may
 * well be answered, and without its zones a county-wide warning could be missing there.
 */
function gate(errors: number, brokenMs: number) {
  let failed = 0;
  let refused = 0;
  let broken = 0;
  /** Not longer than a rest takes, though the clock may have been set back since. */
  const rests = (until: number) => until > Date.now() && until - Date.now() <= REFUSED_MS;
  return async <T>(ask: () => Promise<T>): Promise<T> => {
    if (rests(refused) || rests(broken)) throw new Error("the weather service gets a rest");
    if (failed >= errors) broken = Date.now() + brokenMs;
    try {
      const answer = await ask();
      failed = broken = 0; // (An answer that was on its way takes no refusal back.)
      return answer;
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 0;
      if (status === 429 || status === 403) refused = Date.now() + REFUSED_MS;
      else if (status >= 500 && ++failed >= errors) broken = Date.now() + brokenMs;
      throw err;
    }
  };
}
const listGate = gate(2, BROKEN_MS.list);
const zonesGate = gate(3, BROKEN_MS.zones);

/** Some 4 MB, so only loaded while places' own lists can't be had, for all of them at once; nobody waits for the next one (it's 90 seconds old at most then). */
const everything = (): Promise<Everything> =>
  cached("alerts:everything", 30_000, async () => {
    const raw = await listGate(() => upstreamJson<{ features?: RawAlertFeature[]; updated?: string; pagination?: { next?: string } }>(`${NWS}?status=actual&message_type=alert,update`, { headers: HEADERS, timeoutMs: 20_000 }));
    if (raw.pagination?.next) throw new Error("not the whole list of alerts");
    hearList(raw.updated);
    const { alerts, unread } = readAlerts(featuresOf(raw), listNow(raw.updated));
    const zones = new Map(featuresOf(raw).flatMap((f) => { const p = readable(f)?.properties; return p ? [[p.id, p.affectedZones] as const] : []; }));
    // Something is always out somewhere.
    if (!alerts.length) throw new Error("not the whole list of alerts");
    const byZone = new Map<string, WeatherAlert[]>();
    for (const a of alerts) if (!a.geometry) for (const z of zones.get(a.id) ?? []) byZone.set(z, [...(byZone.get(z) ?? []), a]);
    return { list: fresh({ alerts, updated: new Date(trueNow()).toISOString(), ...(raw.updated && { listChanged: raw.updated }) }), byZone, placed: !unread.length && alerts.every((a) => a.geometry || zones.get(a.id)?.length) };
  }, { ...STALE, behindMs: 60_000 });

/** The map's outlines are simplified, by some 400 m: this close to the edge one doesn't tell. */
const EDGE_KM = 1;
type Shape = { id: string; geometry: PolygonalGeometry; west: number; south: number; east: number; north: number };
type Drawn = Awaited<ReturnType<(typeof import("./hazards"))["loadNws"]>> & { says: ReturnType<(typeof import("./hazards"))["wwaSays"]>; shapes: Shape[] };
/** What our map draws, with its outlines county by county and the box around each. Put together once for a crowd: an alert's outline hardly ever changes, and they're read again every 15 seconds. */
const drawn = (): Promise<Drawn> =>
  cached("alerts:shapes", 15_000, async () => {
    const { loadNws, wwaSays } = await import("./hazards");
    const nws = await loadNws();
    const shapes = nws.alerts.flatMap(({ id, geometry }) =>
      (!geometry ? [] : geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates).map((coordinates) => {
        const shape: Shape = { id, geometry: { type: "Polygon", coordinates }, west: Infinity, south: Infinity, east: -Infinity, north: -Infinity };
        for (const [lon, lat] of (coordinates[0] ?? []) as [number, number][]) {
          shape.west = Math.min(shape.west, lon);
          shape.east = Math.max(shape.east, lon);
          shape.south = Math.min(shape.south, lat);
          shape.north = Math.max(shape.north, lat);
        }
        return shape;
      }),
    );
    return { ...nws, says: wwaSays(), shapes };
  }, STALE);
/** Of the alerts for whole counties and zones, those whose outline on our map surely holds the place. */
async function surelyHere(alerts: readonly WeatherAlert[], p: LatLon): Promise<WeatherAlert[]> {
  const here = new Set(
    (await drawn()).shapes
      .filter((s) => p.lon > s.west && p.lon < s.east && p.lat > s.south && p.lat < s.north && geometryContains(s.geometry, p) && distanceToEdgeKm(s.geometry, p) > EDGE_KM)
      .map((s) => s.id),
  );
  return alerts.filter((a) => !a.geometry && here.has(a.id));
}

/**
 * Beside the simplified line of an alert, by no more than it is off nearly everywhere (at this distance one place in a
 * thousand is lost, at half of it one in 150, lower Manhattan among them), a place counts in: this list is for when
 * nobody can be asked. Not beside one for the water, which would be told ashore.
 */
const BESIDE_KM = 1;
/** That, and more, in degrees: which outlines are worth measuring. */
const BESIDE_DEG = 0.02;
/** A message that takes an alert back runs out after some fifteen minutes and still says when the alert would have ended; one that goes on is good for hours. */
const TAKEN_BACK_MS = 30 * 60_000;
/**
 * Whether an alert is over that the map may still have: it has ended, its message takes it back, or is the last heard of
 * one without an end, six hours after it ran out. That a message has run out says nothing by itself: Alaska's for the
 * water do hours before the gale they warn of ends, and the weather service still lists them.
 */
function passed(a: WeatherAlert): boolean {
  const [until, endless] = [Date.parse(a.expires), openEnded(a)];
  return isOver(a, trueNow()) || ((endless || Date.parse(a.ends ?? "") > until) && until - Date.parse(a.sent) < TAKEN_BACK_MS) || (endless && until + HOLD_MS < trueNow());
}
/**
 * The alerts for whole counties and zones by the weather service's map, a service of its own, while its lists can't be
 * had: on December 28, 2026, in a storm over New England, those answered only with errors, and the map still had every
 * warning (its newest was from the minute the others went quiet, and stayed that). `at`: when the map got its newest
 * one. That one isn't here says nothing: some outlines can still be missing. `archive`: the storm-based warnings are from
 * the archive, which has no statements about storms below warning strength. Null without the map's list.
 */
async function byTheMap(p: LatLon, archive: boolean): Promise<{ alerts: WeatherAlert[]; at: number } | null> {
  const { alerts, missing, says: { made: at, vtec }, shapes } = await drawn();
  if (!at || !missing) return null;
  const [inside, beside] = [new Set<string>(), new Set<string>()];
  for (const s of shapes) {
    if (p.lon < s.west - BESIDE_DEG || p.lon > s.east + BESIDE_DEG || p.lat < s.south - BESIDE_DEG || p.lat > s.north + BESIDE_DEG) continue;
    if (geometryContains(s.geometry, p)) inside.add(s.id);
    else if (distanceToEdgeKm(s.geometry, p) <= BESIDE_KM) beside.add(s.id);
  }
  const here = (a: WeatherAlert) => inside.has(a.id) || (beside.has(a.id) && !a.atSea && alertCategory(a.event) !== "marine");
  const lacks = (a: WeatherAlert) => !inNationalList(a) || (archive && a.event === "Special Weather Statement" && inside.has(a.id));
  const out = alerts.filter((a) => here(a) && lacks(a) && !passed(a));
  // Without its outline, as the weather service gives them: a rough one mustn't tell a place at the line that it's outside.
  return { alerts: out.map((a) => ({ ...a, geometry: null, ...(vtec.has(a.id) && { vtec: vtec.get(a.id) }) })), at };
}

/** One that failed isn't asked again for the same place for a minute. When each was asked last. */
const AGAIN_MS = 60_000;
const asked = new Map<string, number>();
const DAY = 86_400_000;
/** With this many in line, places' own lists come before their zones. */
const LINE_FOR_ZONES = 20;

/**
 * The zones a place is in, as its alerts name them: forecast zone, county and fire weather zone. Not shared with
 * `nwsPoint` (lib/nws-point.ts), whose two decimals can be the county next door.
 */
function nwsZones(lat: number, lon: number): Promise<string[]> {
  const at = `${Number(lat.toFixed(3))},${Number(lon.toFixed(3))}`;
  return cached(
    `nws-zones:${at}`,
    DAY,
    async () => {
      if (crowded("api.weather.gov").waiting >= LINE_FOR_ZONES || Date.now() < (asked.get(at) ?? 0) + AGAIN_MS) throw new Error("too many questions at the moment");
      const { properties: p } = await zonesGate(() => {
        asked.delete(at);
        asked.set(at, Date.now());
        if (asked.size > 5_000) asked.delete(asked.keys().next().value!);
        return upstreamJson<{ properties?: { type?: string; forecastZone?: string; county?: string; fireWeatherZone?: string } }>(`https://api.weather.gov/points/${at}`);
      });
      // With one missing, a list put together by them could lack an alert.
      const zones = [p?.forecastZone, p?.county, p?.fireWeatherZone].filter((z) => !!z) as string[];
      if (zones.length < (p?.type === "marine" ? 1 : 3)) throw new Error("zones not known");
      return zones;
    },
    // Older ones only while the service doesn't answer.
    { staleMs: 6 * DAY, patienceMs: 300 },
  );
}

/** `q`, or null when it fails (`failed` may have more to say about that) or takes longer. */
function within<T>(ms: number, q: Promise<T>, failed: (err: unknown) => void = () => {}): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([q, new Promise<null>((done) => (timer = setTimeout(() => done(null), ms)))])
    .catch((err: unknown) => (failed(err), null))
    .finally(() => clearTimeout(timer));
}

/** How long a place waits for its own list before the national one stands in. The next to ask may find it here then. */
const OWN_WAIT_MS = 5_000;
/** The same while the weather service refuses questions or they stand in line: waiting for it, thousands would wait for each other. */
const CROWDED_WAIT_MS = 400;
/** Of that, or after its own list failed, how long to wait for what completes the national one: everything that is out, and the place's zones; and for the map. */
const REST_WAIT_MS = 2_500;
/** Roughly where the NWS warns: [south, north, west, east]. Elsewhere the national list says nothing. */
const NWS_AREA = [[24, 49.6, -125.5, -66.5], [51, 72, -180, -129.5], [51, 54, 172, 180], [18, 23, -161, -154], [17, 19, -68, -64], [13, 21, 144, 147], [-15, -11, -172, -168]] as const;
export const warnsAt = async (p: LatLon) => NWS_AREA.some(([s, n, w, e]) => p.lat >= s && p.lat <= n && p.lon >= w && p.lon <= e) && !(await knownAbroad(p));

/**
 * A place's list. On a storm day thousands ask our server at once, each for a spot of its own, and the weather service
 * may refuse some of the questions. Then the national list, which we have anyway, says which storm-based warnings hold
 * the place. Those for whole counties and zones are in the list of everything, which names the zones, as the weather
 * service matches them itself: with the place's zones known, that makes its own list, all of it. Without them, only what
 * our map surely has over the place comes along, and the answer is `partial`. Without that list, too, they come from the
 * weather service's map (`byTheMap`), and the answer says when that was made. An own list that is old stands in only
 * while the others aren't newer.
 */
export async function placeList(p: LatLon): Promise<AlertsResponse> {
  const { few, waiting } = crowded("api.weather.gov");
  const [ownMs, restMs] = few || waiting ? [CROWDED_WAIT_MS, CROWDED_WAIT_MS] : [OWN_WAIT_MS, REST_WAIT_MS];
  const own = ownList(p);
  let warned: Promise<boolean> | undefined;
  const isWarned = () => (warned ??= warnsAt(p));
  /** What stands in, asked for once, when the place's own list is that late already or failed. */
  let others: Promise<[AlertsResponse | null, Everything | null, string[] | null]> | undefined;
  const ask = () => void (others ??= isWarned().then((yes) => (yes ? Promise.all([national().catch(() => null), within(restMs, everything()), within(restMs, nwsZones(p.lat, p.lon))]) : [null, null, null])));
  const early = setTimeout(ask, ownMs - restMs);
  const mine = await within(ownMs, own, (err) => {
    // It doesn't warn for this place: that's an answer.
    if (err instanceof HttpError && err.status === 400) throw err;
  }).finally(() => clearTimeout(early));
  if ((mine && !mine.old) || !(await isWarned())) return own;
  ask();
  const [all, rest, zones] = await others!;
  const whole = rest && withAge(rest.list);
  if (whole && zones && rest.placed && !whole.old) {
    // The storm-based warnings by the newer of the two lists: that of everything can be 90 seconds behind.
    const storms = all && !all.from && !(Date.parse(all.listChanged ?? "") < Date.parse(whole.listChanged ?? "")) ? all.alerts : whole.alerts.filter(inNationalList);
    const drawn = [...storms, ...whole.alerts.filter((a) => !inNationalList(a))].filter((a) => outlineHolds(a.geometry, p));
    const here = [...new Set([...drawn, ...zones.flatMap((z) => rest.byZone.get(z) ?? [])])];
    return { ...whole, alerts: here.sort((a, b) => b.rank - a.rank) };
  }
  if (!all || (mine && (all.old ?? 0) >= mine.old!)) return own;
  const { alerts, updated, listChanged, old, from } = all;
  const storm: AlertsResponse = { alerts: alerts.filter((a) => outlineHolds(a.geometry, p)), updated, ...(listChanged && { listChanged }), ...(old && { old }), ...(from && { from }), partial: true };
  const map = mine || (whole && !whole.old) ? null : await within(restMs, byTheMap(p, !!from));
  const more = mine ? mine.alerts.filter((a) => !inNationalList(a)) : map ? map.alerts : ((whole && !whole.old && (await within(restMs, surelyHere(whole.alerts, p)))) || []);
  const said = map ? { ...storm, othersUpdated: new Date(map.at).toISOString() } : storm;
  return more.length ? { ...said, alerts: [...said.alerts, ...more].sort((a, b) => b.rank - a.rank) } : said;
}
