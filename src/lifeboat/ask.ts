/**
 * What the lifeboat page (website/lifeboat.html) asks the weather service, and what it may say of the answer. The page
 * stands on its own for the hours when our server is down, so everything here goes from the browser straight to
 * api.weather.gov. The alerts are read and sorted by the app's own code.
 */
import { alertCategory, calledEvent, readAlerts } from "../lib/alerts";
import type { WeatherAlert } from "../lib/api/types";
import { whenText } from "../lib/alert-when";
import { pointAlertsUrl, NWS } from "../lib/early";
import type { Translator } from "../lib/i18n/core";
import { eventName } from "../lib/i18n/nws-events";
import { hearList } from "../lib/device-clock";
import { trueNow } from "../lib/feeds/true-time";
import { outsideUs } from "../lib/outside-us";
import { underName, withRiver } from "../lib/rivers";
import { slabLevel, urgency } from "../lib/warning-advice";

/** A spot, or a county as the weather service names it ("OKC109"). */
export type Where = { lat: number; lon: number } | { county: string; name: string };
export const isSpot = (w: Where): w is { lat: number; lon: number } => "lat" in w;

/** The counties' codes on alerts begin with the state's number, not its letters. */
const NUMBERS =
  "AL01AK02AZ04AR05CA06CO08CT09DE10DC11FL12GA13HI15ID16IL17IN18IA19KS20KY21LA22ME23MD24MA25MI26MN27MS28MO29MT30NE31NV32NH33NJ34NM35NY36NC37ND38OH39OK40OR41PA42RI44SC45SD46TN47TX48UT49VT50VA51WA53WV54WI55WY56AS60GU66MP69PR72VI78";
export const stateNumber = (state: string) => new RegExp(`(?:^|\\d)${state}(\\d\\d)`).exec(NUMBERS)?.[1];

export const COUNTY = /^[A-Z]{2}C\d{3}$/;
export const countiesUrl = (state: string) => `https://api.weather.gov/zones?type=county&area=${state}`;

/** The question, and the same in the plainest words for when it no longer takes ours (a 400). */
export function questions(w: Where): [string, string] {
  if (isSpot(w)) {
    const point = `${w.lat.toFixed(3)},${w.lon.toFixed(3)}`;
    return [pointAlertsUrl(point), `${NWS}?point=${point}`];
  }
  const area = w.county.slice(0, 2);
  return [`${NWS}?status=actual&message_type=alert,update&area=${area}`, `${NWS}?area=${area}`];
}

interface Codes {
  properties?: { geocode?: { SAME?: unknown; UGC?: unknown } };
}
/** Of a state's alerts those for one county: by its number, which alerts for forecast zones have too, or its own code. One that names no county at all, only forecast zones or nothing, stays: another place's is better than one missing. */
export function forCounty(features: readonly unknown[], county: string): unknown[] {
  const number = `${stateNumber(county.slice(0, 2))}${county.slice(3)}`;
  return features.filter((f) => {
    const code = (f as Codes | null)?.properties?.geocode;
    const [same, zones] = [code?.SAME, code?.UGC].map((c) => (Array.isArray(c) ? c.map(String) : []));
    if (!same!.length && !zones!.some((z) => COUNTY.test(z))) return true;
    // The first digit is a part of the county.
    return same!.some((s) => s.slice(1) === number) || zones!.includes(county);
  });
}

export interface Answer {
  /** The most dangerous first. */
  alerts: WeatherAlert[];
  /** Messages in the list that can't be read, or a list that isn't whole: then nobody may say "none". */
  unread: number;
  /** When it came. */
  at: number;
}
/** The weather service has no warnings for this place at all: it refuses it, and it's surely abroad. In the US a refusal is a failure like any other. */
export class NotCovered extends Error {}

export const EVERY_MS = 60_000;
/** After a failure it's tried again sooner. */
export const AGAIN_MS = 15_000;
/** Whether it's time to ask. Further off than ever set: the clock was put back, and would keep it from asking for that long. */
export const isDue = (next: number, now: number) => now >= next || next - now > EVERY_MS;

/** When an alert holds, in the app's words. A flood without an end has only its message's, which isn't the all-clear. */
export const untilOf = (a: WeatherAlert, ...how: [zone: Parameters<typeof whenText>[1], now: number, t: Parameters<typeof whenText>[3]]) => whenText(a, ...how) ?? "";

export const TIMEOUT_MS = 12_000;
async function get(url: string, signal: AbortSignal): Promise<Response> {
  return fetch(url, { headers: { Accept: "application/geo+json" }, cache: "no-store", signal });
}

/** Asks once. Throws when there's no answer that counts. */
export async function ask(w: Where): Promise<Answer> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), TIMEOUT_MS);
  try {
    const [first, plain] = questions(w);
    let res = await get(first, stop.signal);
    if (res.status === 400) {
      res = await get(plain, stop.signal);
      if (res.status === 400 && isSpot(w) && outsideUs(w)) throw new NotCovered();
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const list = (await res.json()) as { features?: unknown; updated?: string; pagination?: { next?: string } };
    // Whatever else came, it isn't a list of alerts, and an empty one must not be made of it.
    if (!Array.isArray(list.features)) throw new Error("no list");
    hearList(list.updated);
    const features = isSpot(w) ? list.features : forCounty(list.features, w.county);
    const { alerts, unread } = readAlerts(features, trueNow());
    return { alerts: alerts.sort((a, b) => urgency(b) - urgency(a)), unread: unread.length + (list.pagination?.next ? 1 : 0), at: Date.now() };
  } finally {
    clearTimeout(timer);
  }
}

/** An answer older than this says nothing of now: it's asked every minute, so by then two in a row have failed. */
export const OLD_MS = 150_000;

/**
 * What the page may say at the top. "none" only from a recent list that was read whole; "old": there is one, and it
 * can't be checked any more; "unknown": there never was one.
 */
export type Word = "asking" | "warned" | "none" | "partly" | "old" | "unknown" | "abroad";
export function wordOf(answer: Answer | null, failed: number, now: number, abroad = false): Word {
  if (abroad) return "abroad";
  if (!answer) return failed ? "unknown" : "asking";
  if (now - answer.at > OLD_MS || now < answer.at - 1000) return "old";
  if (answer.alerts.some((a) => slabLevel(a) || alertCategory(a.event) === "warning")) return "warned";
  return answer.unread ? "partly" : "none";
}

/** An emergency goes by that name, as in the app: never by its warning's. */
const named = (a: WeatherAlert, t: Translator) => eventName(t.lang, calledEvent(a));
/** A flood goes by its river: "Major flooding forecast: Passaic River at Pine Brook". */
export const nameOf = (a: WeatherAlert, t: Translator) => withRiver(named(a, t), a, t);
/** What stands under a flood's name: its official one, when the water is highest and what that means. "" for any other, and where the bulletin doesn't say. */
export function floodMeans(a: WeatherAlert, now: number, t: Translator): string {
  const under = underName(a, now, t);
  return under && `${named(a, t)}. ${under}`;
}

/** The slabs, the other warnings with a heading of their own (a major flood is no "also"), and the rest. */
export function groups(alerts: WeatherAlert[]) {
  const rows = alerts.filter((a) => !slabLevel(a));
  const isWarning = (a: WeatherAlert) => alertCategory(a.event) === "warning";
  return { slabs: alerts.filter((a) => slabLevel(a)), warnings: rows.filter(isWarning), others: rows.filter((a) => !isWarning(a)) };
}

/** Only good to know the town by its nearest city: the warnings of another place would be worse than none. */
export const ROUGH_M = 5_000;

/** NOAA's own picture of the radar with the counties' and states' lines, 120 miles around: free, and for everybody. Null where it has none. */
export function radarPicture(lat: number, lon: number, width: number, height: number): string | null {
  const area = lat > 50 && lon < -125 ? "alaska" : lat > 17 && lat < 24 && lon < -152 && lon > -164 ? "hawaii" : lat > 15 && lat < 20.5 && lon > -70 && lon < -62 ? "carib" : lat > 10 && lat < 18 && lon > 141 && lon < 149 ? "guam" : lat > 23 && lat < 50 && lon > -128 && lon < -65 ? "conus" : null;
  if (!area) return null;
  const x = lon * 111319.49;
  const y = Math.log(Math.tan(((90 + lat) * Math.PI) / 360)) * 6378137;
  const half = 190_000 / Math.cos((lat * Math.PI) / 180);
  const tall = (half * height) / width;
  const box = [x - half, y - tall, x + half, y + tall].map(Math.round).join(",");
  return `https://opengeo.ncep.noaa.gov/geoserver/ows?service=WMS&version=1.1.1&request=GetMap&srs=EPSG:3857&styles=&format=image/png&layers=nws:us_counties,${area}:${area}_bref_qcd,nws:state_boundary&width=${width}&height=${height}&bbox=${box}`;
}
