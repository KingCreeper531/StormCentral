/**
 * A place's time zone before its forecast, which names it, has loaded: from
 * the times of the NWS alerts for it ("2026-12-22T19:21:00-06:00").
 */
import type { WeatherAlert } from "./api/types";
import { haversineKm, type LatLon } from "./geo";
import { in48 } from "./us-outline";

/**
 * The Aleutians west of 169.5° W keep Hawaii's time with daylight saving ("America/Adak"). The weather service says
 * "America/Anchorage" there and writes its warnings by it, its office's own clock: an hour ahead of who lives there.
 */
export const aleutian = (zone: string | undefined, { lat, lon }: LatLon): string | undefined => (zone === "America/Anchorage" && lat < 56 && (lon < -169.5 || lon > 170) ? "America/Adak" : zone);

/**
 * The zone of most places in the 48 states by where they lie alone, so that the first word on the screen has their time:
 * [west, east, south, north, zone]. Checked against the zones' own map (timezone-boundary-builder) at every 0.05 degrees.
 * Between them are the strips where the borders wind along rivers and counties: undefined there, and outside.
 */
const SURE: readonly (readonly [west: number, east: number, south: number, north: number, zone: string])[] = [
  [-84.5, -66, 24, 50, "America/New_York"],
  [-86.3, -84.4, 38.1, 46.2, "America/New_York"],
  [-100.2, -90.5, 24, 50, "America/Chicago"],
  [-90.6, -86, 30, 36.5, "America/Chicago"],
  [-90.6, -87.55, 39.4, 45.2, "America/Chicago"],
  // Not on the 49th parallel itself: Saskatchewan across it doesn't change its clocks.
  [-113.9, -105.1, 37.1, 48.98, "America/Denver"],
  [-109, -105.1, 24, 37.1, "America/Denver"],
  [-105.2, -102.1, 37.1, 40.9, "America/Denver"],
  [-117, -113.8, 42.1, 44.7, "America/Denver"],
  [-114, -109.1, 24, 34.8, "America/Phoenix"],
  [-126, -118.3, 24, 50, "America/Los_Angeles"],
  [-118.4, -114.8, 32, 41.5, "America/Los_Angeles"],
  [-118.4, -117.1, 46.1, 48.98, "America/Los_Angeles"],
];
/** The same for boxes that hold nobody else's land: Hawaii, Alaska but its panhandle and the western Aleutians, and Puerto Rico with the Virgin Islands. */
const ISLANDS: typeof SURE = [
  [-161, -154, 18, 23, "Pacific/Honolulu"],
  [-168.9, -141.1, 52, 72, "America/Anchorage"],
  [-67.5, -64.4, 17.5, 18.7, "America/Puerto_Rico"],
];
export function zoneByPlace({ lat, lon }: LatLon): string | undefined {
  const at = (list: typeof SURE) => list.find(([w, e, s, n]) => lon > w && lon < e && lat > s && lat < n)?.[4];
  return at(ISLANDS) ?? (in48(lat, lon) ? at(SURE) : undefined);
}

/** Where the NWS warns, except the two below. */
const ZONES = ["America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles", "America/Anchorage", "Pacific/Honolulu", "Pacific/Guam", "Pacific/Pago_Pago"];

/** In summer Arizona's clock reads like California's, and Puerto Rico's like New York's: the zone to try first there. */
const first = ({ lat, lon }: LatLon) => (lat < 20 && lon > -70 ? "America/Puerto_Rico" : lat < 37 && lon > -114.8 && lon < -109 ? "America/Phoenix" : null);

const clocks = new Map<string, Intl.DateTimeFormat>();
/** What a clock in the zone reads: "19:21". */
function reads(zone: string, at: number): string {
  let f = clocks.get(zone);
  if (!f) clocks.set(zone, (f = new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit" })));
  return f.format(at);
}

const LOCAL = /T(\d{2}:\d{2}):\d{2}(?:\.\d+)?[+-]\d{2}:\d{2}$/;

type Sent = Pick<WeatherAlert, "sent" | "source">;

/** When an alert was sent, and what its office's clock read; null for other agencies' times and the hazard map's, in UTC. */
function written(a: Sent) {
  const clock = LOCAL.exec(a.sent)?.[1];
  const at = Date.parse(a.sent);
  return !clock || Number.isNaN(at) || (a.source && a.source !== "nws") ? null : { at, clock };
}

/**
 * The zone the alerts for a place were written in, or undefined when none says. It is the issuing office's: a few
 * offices also warn for counties an hour away, so this only stands in until the forecast is there.
 *
 * In the hour before a zone puts its clocks back, the one to the east has done so already and reads the same. An
 * alert sent then doesn't say which of the two it is, and later times would come out an hour off.
 */
export function zoneOfAlerts(alerts: readonly Sent[], place: LatLon): string | undefined {
  for (const a of alerts) {
    const w = written(a);
    if (!w) continue;
    const here = first(place);
    if (here && reads(here, w.at) === w.clock) return here;
    const [zone, another] = ZONES.filter((z) => reads(z, w.at) === w.clock);
    if (zone && !another) return aleutian(zone, place);
  }
  return undefined;
}

/** Whether any of these alerts was written by a clock that reads differently from the zone's. */
export const writtenElsewhere = (alerts: readonly Sent[], zone: string) =>
  alerts.some((a) => {
    const w = written(a);
    return !!w && reads(zone === "America/Adak" ? "America/Anchorage" : zone, w.at) !== w.clock;
  });

const KEPT_KEY = "stormcentral:place-zone";
/** My location is never twice the very same. */
const SAME_PLACE_KM = 5;

type Kept = LatLon & { zone: string };
/** As many as somebody goes back and forth between. */
const MOST_KEPT = 12;
/** The last one first. undefined: not looked yet. */
let kept: Kept[] | undefined;
const whole = (k: unknown): k is Kept => !!k && typeof (k as Kept).zone === "string" && Number.isFinite((k as Kept).lat) && Number.isFinite((k as Kept).lon);
const near = (k: Kept, place: LatLon) => haversineKm(k, place) <= SAME_PLACE_KM;

/** For the next time this place is opened: the zone the forecast named for it. */
export function keepZone({ lat, lon }: LatLon, zone: string): void {
  if (zone === keptZone({ lat, lon })) return;
  kept = [{ lat, lon, zone }, ...(kept ?? []).filter((k) => !near(k, { lat, lon }))].slice(0, MOST_KEPT);
  try {
    localStorage.setItem(KEPT_KEY, JSON.stringify(kept));
  } catch {
    /* no storage, or it's full: next time the zone is known when the forecast is */
  }
}

/** The zone the forecast named for this place the last time. A warning is on the screen before the forecast is, and its time shouldn't change then. */
export function keptZone(place: LatLon): string | undefined {
  if (kept === undefined) {
    try {
      // One alone from versions before.
      kept = [JSON.parse(localStorage.getItem(KEPT_KEY) ?? "[]") as unknown].flat().filter(whole);
    } catch {
      kept = [];
    }
  }
  return kept.find((k) => near(k, place))?.zone;
}
