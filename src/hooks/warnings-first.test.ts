import { QueryClient } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import type { AlertsResponse } from "@/lib/api/types";
import { pointAlertsUrl } from "@/lib/early";
import { DEFAULT_LOCATION } from "@/store/app-store";
import { qk, readWarningsFirst } from "./queries";
import { urlLocation } from "./use-url-sync";

const TULSA = { lat: 36.154, lon: -95.9928, name: "Tulsa, OK", source: "search" as const };
const LINK = "?lat=30.4383&lon=-84.2807&name=Tallahassee";
const TALLAHASSEE = urlLocation(new URLSearchParams(LINK), TULSA)!;
const saved = (location: unknown) => JSON.stringify({ state: { location }, version: 1 });
const list = (...events: string[]) => {
  const t = (min: number) => new Date(Date.now() + min * 60_000).toISOString();
  return { type: "FeatureCollection", features: events.map((event, i) => ({ id: `${i}`, type: "Feature", geometry: null, properties: { id: `urn:oid:${i}`, event, status: "Actual", messageType: "Alert", severity: "Extreme", sent: t(-5), effective: t(-5), onset: t(-5), expires: t(40), ends: t(40), headline: event, description: "", areaDesc: "", parameters: {}, references: [], affectedZones: [], geocode: {} } })) };
};

afterEach(() => vi.unstubAllGlobals());

/** The page's head script has asked for `place`; what's read before the first drawing, and whether the answer is still there for who asks later. */
async function reads(place: { lat: number; lon: number }, answer: Promise<Response>, settings: string | null, search = "", { clock = Date.now() }: { clock?: number } = {}) {
  const url = pointAlertsUrl(`${place.lat.toFixed(3)},${place.lon.toFixed(3)}`);
  const early = { [url]: { answer, at: performance.now(), clock, stop: () => {} } };
  vi.stubGlobal("window", { location: { pathname: "/", search }, __early: early });
  vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("not in this test"))));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await readWarningsFirst(client, settings);
  const [query, ...more] = client.getQueryCache().getAll();
  expect(more).toEqual([]);
  expect(fetch).not.toHaveBeenCalled();
  return { key: query?.queryKey, events: (query?.state.data as AlertsResponse | undefined)?.alerts.map((a) => a.event), left: url in early };
}

it("reads a storm's warning for the place that opens before anything is drawn", async () => {
  const answer = async () => Response.json(list("Wind Advisory", "Tornado Warning"));
  const read = { events: ["Tornado Warning", "Wind Advisory"], left: false };
  expect(await reads(TULSA, answer(), saved(TULSA))).toEqual({ key: qk.localAlerts(TULSA), ...read });
  expect(await reads(TALLAHASSEE, answer(), saved(TULSA), LINK)).toEqual({ key: qk.localAlerts(TALLAHASSEE), ...read });
  for (const settings of [null, "not json", "null", saved(null), saved({ lat: "x", lon: 1 })]) expect((await reads(DEFAULT_LOCATION, answer(), settings)).key, String(settings)).toEqual(qk.localAlerts(DEFAULT_LOCATION));
});

it("leaves every other answer to the page's usual way", async () => {
  const untouched = { key: undefined, events: undefined, left: true };
  expect(await reads(TULSA, Promise.resolve(Response.json(list())), saved(TULSA))).toEqual(untouched);
  expect(await reads(TULSA, Promise.resolve(Response.json(list("Winter Storm Warning", "Special Weather Statement"))), saved(TULSA))).toEqual(untouched);
  expect(await reads(TULSA, Promise.resolve(new Response("Tornado Warning", { status: 503 })), saved(TULSA))).toEqual(untouched);
  expect(await reads(TULSA, Promise.reject(new TypeError("Failed to fetch")), saved(TULSA))).toEqual(untouched);
  // Asked for another place than the one that opens.
  expect(await reads(TALLAHASSEE, Promise.resolve(Response.json(list("Tornado Warning"))), saved(TULSA))).toEqual(untouched);
});

it("isn't held up by an answer that stops half way and is called off, nor by one from before the device slept", async () => {
  const untouched = { key: undefined, events: undefined, left: true };
  const half = new ReadableStream({
    start(body) {
      body.enqueue(new TextEncoder().encode('{"features":[{"properties":{"event":"Tornado Warning"'));
      setTimeout(() => body.error(new DOMException("called off", "AbortError")), 20);
    },
  });
  expect(await reads(TULSA, Promise.resolve(new Response(half)), saved(TULSA))).toEqual(untouched);
  expect(await reads(TULSA, Promise.resolve(Response.json(list("Tornado Warning"))), saved(TULSA), "", { clock: Date.now() - 60_000 })).toEqual(untouched);
});
