import { environmentManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { FeatureCollection } from "geojson";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { hazardsOf, OLD_GERMANY } from "@/hooks/queries";
import { barePage } from "@/hooks/test-page";
import { isTransient, retryDelay } from "@/lib/api/http";
import type { WeatherAlert } from "@/lib/api/types";
import { setClock } from "@/lib/feeds/true-time";
import { encodePack } from "@/lib/hazard-packs";

/** Radar over a country whose warnings the page knows is never empty without a word: what the map and its key show, whatever comes of the shapes. */
const VIEW = vi.hoisted(() => ({ west: 5, south: 47, east: 15, north: 55, pixel: 0.01 }));
const seen = vi.hoisted(() => ({ drawn: [] as string[], crash: false }));
vi.mock("../map-view", () => ({ mapAlive: () => false, useMapContext: () => ({ map: null, dark: false, satellite: false }) }));
vi.mock("./use-water-marks", () => ({ useViewFrom: () => VIEW }));
vi.mock("./use-layer-click", () => ({ useLayerClick: () => {} }));
vi.mock("./use-geojson-source", () => ({
  useGeoJsonLayers: (_: string, data: FeatureCollection) => {
    if (seen.crash || data.features.some((f) => f.properties!.color === "broken")) throw new Error("a crash in the layer");
    seen.drawn = data.features.filter((f) => f.geometry.type !== "Point").map((f) => String(f.properties!.id));
  },
}));
import { WorldKey } from "./world-key";
import { WorldWarningsLayer } from "./world-warnings-layer";

const NOW = Date.parse("2026-12-28T20:00:00Z");
const pack = encodePack([{ id: "de:1", geometry: { type: "Polygon", coordinates: [[[6, 50], [8, 50], [8, 52], [6, 52], [6, 50]]] } }] as unknown as WeatherAlert[]);
const list = (id = "de") => ({
  waiting: [],
  sources: [{ id, countries: [id.toUpperCase()], issuer: "x", tells: { is: "whole", asOf: NOW }, count: 1, undrawn: [], box: [6, 50, 8, 52], pack: "p1", warnings: [{ id: "de:1", source: id, danger: "wind", level: { word: "Red", color: "#e53935", step: 3 }, names: { de: "ORKANBÖEN" }, begins: null, ends: null, where: [], area: { by: "drawn", geometry: null } }] }],
});
type Shapes = () => Promise<Response>;
const good: Shapes = async () => new Response(pack);
let [answer, shapes]: [() => Promise<Response>, Shapes] = [async () => Response.json(list()), good];
let client: QueryClient;
let root: Root;
let key = "";

beforeEach(async () => {
  vi.useFakeTimers({ now: NOW });
  // It takes this for a server, where nothing is asked for again by itself.
  environmentManager.setIsServer(() => false);
  setClock(0, true);
  seen.crash = false;
  seen.drawn = [];
  answer = async () => Response.json(list());
  shapes = good;
  root = createRoot(barePage());
  Object.assign(window, { location: { origin: "https://example.com" } });
  vi.stubGlobal("fetch", (url: string) => (url.includes("pack=") ? shapes() : answer()));
  vi.spyOn(console, "error").mockImplementation(() => {});
  client = new QueryClient({ defaultOptions: { queries: { retry: (n, err) => n < 4 && isTransient(err), retryDelay } } });
});
afterEach(async () => {
  await act(async () => (root.unmount(), client.clear()));
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const Key = () => {
  key = renderToStaticMarkup(WorldKey({ bbox: VIEW }) as never);
  return null;
};
const open = () => act(async () => root.render(createElement(QueryClientProvider, { client }, createElement(WorldWarningsLayer), createElement(Key))));
const wait = async (seconds: number) => {
  for (let i = 0; i < seconds; i++) await act(async () => void (await vi.advanceTimersByTimeAsync(1_000)));
};
/** Whether Germany's come by the old way. */
const old = () => !!client.getQueryData(OLD_GERMANY);
/** What came by it. */
const came = () => act(async () => void client.setQueryData(hazardsOf("dwd").queryKey, { alerts: [], failed: [] } as never));
const MISSING = "its warnings can&#x27;t be shown on the map right now";

it("its list and its shapes there: drawn, and the key has nothing to say", async () => {
  await open();
  await wait(2);
  expect([seen.drawn, old(), key]).toEqual([["de:1"], false, ""]);
});

it.each([["500", 500], ["404", 404]])("shapes answered with %s: Germany's by the old way, and until that is here the key says so", async (_, status) => {
  shapes = async () => new Response("", { status });
  await open();
  await wait(40);
  expect([seen.drawn, old()]).toEqual([[], true]);
  expect(key).toContain(`Germany: ${MISSING}`);
  await came();
  await wait(1);
  expect(key).not.toContain(MISSING);
  // They're asked for again by themselves, and then the old way ends.
  shapes = good;
  await wait(60);
  expect([seen.drawn, old(), key]).toEqual([["de:1"], false, ""]);
});

it("another country's, that has no old way: the key says so", async () => {
  answer = async () => Response.json(list("no"));
  shapes = async () => new Response("", { status: 500 });
  await open();
  await wait(40);
  expect(seen.drawn).toEqual([]);
  expect(key).toContain(`Norway: ${MISSING}`);
});

it("shapes that take twelve seconds: the old way until they are here, also when the list itself came late", async () => {
  shapes = () => new Promise((r) => setTimeout(() => r(new Response(pack)), 12_000));
  await open();
  await wait(9);
  expect([seen.drawn, old()]).toEqual([[], true]);
  await wait(5);
  expect([seen.drawn, old()]).toEqual([["de:1"], false]);
});

it("the next list's shapes late: the last ones stay drawn, for fifteen minutes and no longer", async () => {
  await open();
  await wait(2);
  shapes = async () => new Response("", { status: 500 });
  answer = async () => {
    const next = list();
    next.sources[0]!.pack = "p2";
    return Response.json(next);
  };
  await wait(150);
  expect(client.getQueryState(["world", "pack", "p2"])?.errorUpdateCount).toBeGreaterThan(0);
  expect([seen.drawn, old()]).toEqual([["de:1"], false]);
  await wait(17 * 60);
  expect([seen.drawn, old()]).toEqual([[], true]);
}, 30_000);

it("a crash in the layer: the old way, the key says what's missing, and a minute later it's tried anew", async () => {
  seen.crash = true;
  await open();
  await wait(3);
  expect(old()).toBe(true);
  expect(key).toContain("We can&#x27;t get other countries&#x27; warnings right now. That doesn&#x27;t mean there are none.");
  seen.crash = false;
  await wait(62);
  expect([seen.drawn, old(), key]).toEqual([["de:1"], false, ""]);
});

it("one answer that breaks the layer: a minute later it goes by a new one, not by the same again", async () => {
  let asked = 0;
  answer = async () => {
    const next = list();
    if (asked++ === 0) next.sources[0]!.warnings[0]!.level.color = "broken";
    return Response.json(next);
  };
  // Without the key open, nobody else asks.
  await act(async () => root.render(createElement(QueryClientProvider, { client }, createElement(WorldWarningsLayer))));
  await wait(3);
  expect([asked, old()]).toEqual([1, true]);
  await wait(62);
  expect([asked, seen.drawn, old()]).toEqual([2, ["de:1"], false]);
});
