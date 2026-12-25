/**
 * A place's time zone before its forecast, which names it, has loaded: from
 * the times of the NWS alerts for it ("2026-12-22T19:21:00-06:00").
 */
import type { WeatherAlert } from "./api/types";
import { haversineKm, type LatLon } from "./geo";
import { zoneByPlace } from "./zone-by-place";

const inCaribbean = ({ lat, lon }: LatLon) => lat < 20 && lon > -70;

/**
 * The zone the weather service names for a place, put right where it's an hour off.
 * - The Aleutians west of 169.5° W keep Hawaii's time with daylight saving ("America/Adak"). It says "America/Anchorage"
 *   there and writes its warnings by it, its office's own clock: an hour ahead of who lives there.
 * - Off Puerto Rico and in San Juan's harbor, where the city's point ends up when it's rounded, it says "America/New_York".
 * - Where it lies tells better (lib/us-clocks): it names California's for West Wendover, Arizona's for the Navajo Nation in
 *   Arizona and Chicago's for Phenix City. One whose clock shows the same all year keeps its name: Indiana's own past is in it.
 */
export function ownZone(zone: string | undefined, place: LatLon): string | undefined {
  if (zone === "America/Anchorage" && place.lat < 56 && (place.lon < -169.5 || place.lon > 170)) return "America/Adak";
  if (zone === "America/New_York" && inCaribbean(place)) return "America/Puerto_Rico";
  const here = zone && zoneByPlace(place);
  return here && SEASONS.some((at) => reads(here, at) !== reads(zone, at)) ? here : zone;
}

/** A day in winter and one in summer. */
const SEASONS = [Date.UTC(2026, 0, 15), Date.UTC(2026, 6, 15)];

/** Where the NWS warns, except the two below. */
const ZONES = ["America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles", "America/Anchorage", "Pacific/Honolulu", "Pacific/Guam", "Pacific/Pago_Pago"];

/** In summer Arizona's clock reads like California's, and Puerto Rico's like New York's: the zone to try first there. */
const first = (p: LatLon) => (inCaribbean(p) ? "America/Puerto_Rico" : p.lat < 37 && p.lon > -114.8 && p.lon < -109 ? "America/Phoenix" : null);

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
    if (zone && !another) return ownZone(zone, place);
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
