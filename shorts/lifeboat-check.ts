/**
 * Whether the page for the day our server is down works (website/lifeboat.html), as nobody opens it before that day: a
 * part of the daily health check (.github/workflows/health.yml). A browser that can't reach the app's server opens it for
 * a place with a warning in effect right now, and the warning has to stand there by its name, as the weather service
 * itself has it. It fails only when it went wrong twice, ten minutes apart.
 */
import { appendFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { geometryContains, type PolygonalGeometry } from "../src/lib/geo";
import { report, type Check } from "./health";
import { USER_AGENT } from "./source";

const PAGE = "https://www.stormcentralwx.com/lifeboat";
const APP = "https://app.stormcentralwx.com";
const NWS = "https://api.weather.gov";
const NAME = "The page for when our server is down (/lifeboat)";
export const AGAIN_MS = 10 * 60_000;
/** One that ends sooner may be gone from the page's list by the time it's looked at. */
const LASTS_MS = 45 * 60_000;

interface Alert {
  geometry: PolygonalGeometry | null;
  properties: { event: string; status?: string; messageType?: string; expires: string; ends?: string | null; description?: string | null; affectedZones?: string[] };
}
export interface Spot {
  event: string;
  lat: number;
  lon: number;
}

async function ask<T>(url: string, f: typeof fetch): Promise<T> {
  const res = await f(url, { headers: { "User-Agent": USER_AGENT, Accept: "application/geo+json" }, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`the weather service answered ${res.status}`);
  return (await res.json()) as T;
}
const active = async (query: string, f: typeof fetch) => {
  const { features } = await ask<{ features?: Alert[] }>(`${NWS}/alerts/active${query}`, f);
  if (!Array.isArray(features)) throw new Error("the weather service sent no list");
  return features;
};

/** A place inside, rounded as the page asks for it; null where the middle isn't in it. */
export function inside(area: PolygonalGeometry | null | undefined): { lat: number; lon: number } | null {
  const ring = !area ? null : area.type === "Polygon" ? area.coordinates[0] : area.coordinates[0]?.[0];
  if (!ring?.length) return null;
  const middle = (i: 0 | 1) => {
    const all = ring.map((p) => p[i]!);
    return Math.round(((Math.min(...all) + Math.max(...all)) / 2) * 1000) / 1000;
  };
  const at = { lat: middle(1), lon: middle(0) };
  return geometryContains(area, at) ? at : null;
}

/** A place with a warning that goes on for a while; null when there is none in the country. */
export async function warnedPlace(f: typeof fetch = fetch, now = Date.now()): Promise<Spot | null> {
  const lasting = ({ properties: p }: Alert) =>
    / Warning$/.test(p.event) && p.status === "Actual" && p.messageType !== "Cancel" && Math.min(Date.parse(p.ends ?? p.expires), Date.parse(p.expires)) > now + LASTS_MS &&
    // An emergency goes by that name on the page.
    !/\bEMERGENCY\b/.test(p.description ?? "");
  const all = (await active("", f)).filter(lasting);
  if (!all.length) return null;
  // Those with an outline first: for the others a zone's has to be asked for.
  for (const a of all.sort((x, y) => +!x.geometry - +!y.geometry).slice(0, 12)) {
    const zone = !a.geometry && a.properties.affectedZones?.[0];
    const at = inside(a.geometry ?? (zone ? (await ask<Alert>(zone, f)).geometry : null));
    // The weather service's own answer for the very spot, as the page will get it.
    if (at && (await active(`?point=${at.lat},${at.lon}`, f)).some((b) => b.properties.event === a.properties.event)) return { event: a.properties.event, ...at };
  }
  throw new Error("no place could be found for the warnings that are out");
}

/** What the page shows for a place in a browser that can't reach the app's server. (Not what's folded away.) */
export async function shown({ lat, lon, event }: Spot): Promise<{ there: boolean; text: string }> {
  // GitHub's computers have it.
  const browser = await chromium.launch({ ...(!process.env.CHROMIUM && { channel: "chrome" }), executablePath: process.env.CHROMIUM });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: "en-US" });
    await page.route(`${APP}/**`, (r) => r.abort());
    await page.goto(`${PAGE}#${lat},${lon}`, { waitUntil: "domcontentloaded", timeout: 30_000 });
    const there = await page
      .waitForFunction((name) => (document.querySelector("#alerts") as HTMLElement | null)?.innerText.includes(name), event, { timeout: 45_000 })
      .then(() => true, () => false);
    return { there, text: (await page.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 300) };
  } finally {
    await browser.close();
  }
}

export async function lifeboatCheck(find = warnedPlace, look = shown): Promise<Check> {
  let spot: Spot | null;
  try {
    spot = await find();
  } catch (err) {
    // Nothing to compare with says nothing about the page.
    return { name: NAME, level: "warn", detail: `Couldn't check: ${err instanceof Error ? err.message : err}` };
  }
  if (!spot) return { name: NAME, level: "ok", detail: "No warning is in effect anywhere, so there was nothing to look for." };
  const what = `${spot.event} at ${spot.lat}, ${spot.lon}`;
  try {
    const { there, text } = await look(spot);
    return there ? { name: NAME, level: "ok", detail: `Shows the ${what}.` } : { name: NAME, level: "problem", detail: `Doesn't show the ${what}. It says: ${text}` };
  } catch (err) {
    return { name: NAME, level: "problem", detail: `Didn't open for the ${what}: ${(err instanceof Error ? err.message : String(err)).split("\n")[0]}` };
  }
}

/** Once more, for another place maybe, when the first look finds something wrong. */
export async function twice(check: () => Promise<Check> = lifeboatCheck, wait = AGAIN_MS): Promise<Check> {
  const first = await check();
  if (first.level !== "problem") return first;
  console.log(`${first.detail}\nLooking again in ${wait / 60_000} minutes.`);
  await new Promise((r) => setTimeout(r, wait));
  const second = await check();
  return second.level === "problem" ? second : { ...second, level: "warn", detail: `${second.detail} Ten minutes before: ${first.detail}` };
}

async function main() {
  const check = await twice();
  const md = report([check]);
  console.log(md);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${md}\n`);
  if (check.level !== "problem") return;
  console.log(`::error title=${check.name}::${check.detail}`);
  process.exit(1);
}

if (process.argv[1]?.endsWith("lifeboat-check.mjs")) main();
