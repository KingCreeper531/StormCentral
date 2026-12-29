import type { Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { browserPage, CHROME } from "./test-browser";

/** Warnings side by side on 3D terrain, and what color the edge they share ends up with, from left to right. */
const PAGE = `
import { Map, setWorkerUrl } from "maplibre-gl";
import { drawOutlines } from "@/components/map/layers/ground-outline-layer";
import { warningFeatures } from "@/components/map/layers/warnings-style";
setWorkerUrl("/worker.mjs");
const box = (w, s, e, n) => ({ type: "Polygon", coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] });
const none = { type: "FeatureCollection", features: [] };
const map = new Map({
  container: Object.assign(document.body.appendChild(document.createElement("div")), { style: "width:400px;height:300px" }), center: [0, 0], zoom: 10, pitch: 40, attributionControl: false, fadeDuration: 0, pixelRatio: 2,
  style: { version: 8, sources: { dem: { type: "raster-dem", tiles: [location.origin + "/flat.png?{z}/{x}/{y}"], tileSize: 256, maxzoom: 12, encoding: "terrarium" }, warnings: { type: "geojson", data: none } }, layers: [{ id: "land", type: "background", paint: { "background-color": "#0000ff" } }, { id: "slot-warnings", type: "background", layout: { visibility: "none" } }, { id: "sign", type: "symbol", source: "warnings" }], terrain: { source: "dem", exaggeration: 1 } },
});
map.on("load", () => { drawOutlines(map); globalThis.ready = true; });
/** The first lies west of the edge they share, the others east of it. */
globalThis.far = async (pitch) => {
  map.setTerrain(null);
  map.setMaxPitch(70);
  map.jumpTo({ center: [0, -0.2], zoom: 11, pitch });
  map.getSource("warnings").setData(warningFeatures([{ id: "t", event: "Tornado Warning", color: "#ff0000", rank: 1, tags: [], source: "nws", geometry: box(-0.1, -0.1, 0.1, 5) }]));
  await new Promise((r) => setTimeout(r, 1200));
  return new Promise((done) => {
    map.once("render", () => {
      const p = new Uint8Array(600 * 4);
      map.getCanvas().getContext("webgl2").readPixels(400, 0, 1, 600, 0x1908, 0x1401, p);
      done(Array.from({ length: 600 }, (_, i) => p[i * 4] > 200 && p[i * 4 + 2] < 60).filter(Boolean).length);
    });
    map.triggerRepaint();
  });
};
globalThis.edge = async (events, picked) => {
  const alerts = events.map(([event, color, rank, area], i) => ({ id: event, event, color, rank, area, tags: [], source: "nws", geometry: i ? box(0, -0.3, 0.3, 0.3) : box(-0.3, -0.3, 0, 0.3) }));
  map.getSource("warnings").setData(warningFeatures(alerts));
  if (map.getLayer("warn-selected")) map.removeLayer("warn-selected");
  if (picked) map.addLayer({ id: "warn-selected", type: "line", source: "warnings", filter: ["==", ["get", "id"], picked], paint: { "line-opacity": 0 } }, "slot-warnings");
  await new Promise((r) => setTimeout(r, 700));
  return new Promise((done) => {
    map.once("render", () => {
      const p = new Uint8Array(81 * 4);
      map.getCanvas().getContext("webgl2").readPixels(360, 300, 81, 1, 0x1908, 0x1401, p);
      const row = Array.from({ length: 81 }, (_, i) => [...p.slice(i * 4, i * 4 + 3)].map((v) => Math.round(v / 85).toString(16)).join(""));
      done(row.filter((c, i) => c !== row[i - 1]));
    });
    map.triggerRepaint();
  });
};
`;
const TORNADO = ["Tornado Warning", "#ff0000", 1];
const FLOOD = ["Flash Flood Warning", "#00aa00", 50];
const STORM = ["Severe Thunderstorm Warning", "#ffaa00", 90];
const LEAVE = ["Evacuation Immediate", "#aa00aa", 99];
const [RED, GREEN, WHITE] = ["300", "020", "333"];

describe.skipIf(!CHROME)("the edge two warnings share, on 3D terrain", () => {
  let page: Page;
  let close = async () => {};
  beforeAll(async () => {
    ({ page, close } = await browserPage(PAGE, "globalThis.ready"));
  }, 60_000);
  afterAll(() => close());
  /** Only the pure colors, in the order one passes them; what lies between is smoothed. */
  const passed = async (events: unknown[], picked?: string) => ((await page.evaluate(`edge(${JSON.stringify(events)}, ${JSON.stringify(picked)})`)) as string[]).filter((c) => [RED, GREEN, WHITE].includes(c));

  it("is a tornado warning's double line whatever is beside it, whichever comes first", async () => {
    const double = [WHITE, RED, WHITE, RED, WHITE];
    for (const other of [FLOOD, STORM, LEAVE]) for (const events of [[TORNADO, other], [other, TORNADO]]) expect(await passed(events), JSON.stringify(events)).toEqual(double);
  }, 60_000);
  it("is a storm warning's line over an order's, for zones too", async () => {
    expect(await passed([FLOOD, LEAVE])).toContain(GREEN);
    expect(await passed([[...LEAVE, true], FLOOD])).toContain(GREEN);
  }, 30_000);
  it("has the opened one's light band around it", async () => {
    const wide = async (picked?: string) => {
      const row = (await page.evaluate(`edge(${JSON.stringify([TORNADO])}, ${JSON.stringify(picked)})`)) as string[];
      return row.includes("000");
    };
    // The band's dark edge, which nothing else here has.
    expect([await wide(), await wide("Tornado Warning")]).toEqual([false, true]);
  }, 30_000);
  it("is whole toward the horizon of flat ground, grows into that without a jump, and nothing is added to a map tilted a little", async () => {
    // The map has none of the warnings' own lines here: all red is this layer's.
    const red: number[] = [];
    for (const pitch of [50, 52, 54, 56, 58, 60, 60.5, 60.7]) red.push((await page.evaluate(`far(${pitch})`)) as number);
    expect(red[0]).toBe(0);
    // Where a phone's tilt ends it's as wide as right after that.
    expect(red.at(-2)).toBeGreaterThan(8);
    expect(Math.abs(red.at(-1)! - red.at(-2)!)).toBeLessThanOrEqual(1);
    for (let i = 2; i < red.length; i++) expect(Math.abs(red[i]! - red[i - 1]!), red.join()).toBeLessThanOrEqual(3);
    expect(await page.evaluate("far(70)")).toBeGreaterThan(8);
  }, 60_000);
});
