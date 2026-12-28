import { build } from "esbuild";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { chromium, type Browser, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * The colors a real map ends up with, in a browser: which calls are made says nothing about them. Snow on the ground,
 * a gray building, and rain over the western half, with the living map's layers and MapLibre as they are.
 */
const CHROME = [process.env.CHROME, "/usr/bin/google-chrome", "/opt/pw-browsers/chromium"].find((p) => p && existsSync(p));
const ROOT = path.resolve(import.meta.dirname, "../../..");
const PAGE = `
import { Map, setWorkerUrl } from "maplibre-gl";
import { PlainUnder } from "@/lib/living/plain-under";
setWorkerUrl("/worker.mjs");
const box = (w, s, e, n) => ({ type: "Polygon", coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] });
const hidden = (id) => ({ id, type: "background", layout: { visibility: "none" } });
globalThis.start = ({ terrain, light, living, rain }) => new Promise((done) => {
  document.body.innerHTML = '<div id="map" style="width:400px;height:300px"></div>';
  const map = (globalThis.map = new Map({
    container: "map", center: [0, 0], zoom: 16, attributionControl: false, fadeDuration: 0, pixelRatio: 1,
    style: {
      version: 8,
      sources: {
        dem: { type: "raster-dem", tiles: [location.origin + "/flat.png?{z}/{x}/{y}"], tileSize: 256, maxzoom: 12, encoding: "terrarium" },
        house: { type: "geojson", data: { type: "Feature", properties: {}, geometry: box(-0.0012, 0.0004, 0.0012, 0.0012) } },
      },
      layers: [
        // Snow, as the living map would lay it.
        { id: "snow", type: "background", paint: { "background-color": light ? "#ffffff" : "#8c98a8" } },
        hidden("living-top"),
        ...(terrain ? [] : [{ id: "buildings-3d", type: "fill-extrusion", source: "house", paint: { "fill-extrusion-color": "#808080", "fill-extrusion-height": 0.1, "fill-extrusion-vertical-gradient": false } }]),
        hidden("slot-outlook"), hidden("slot-radar"),
      ],
      ...(terrain && { terrain: { source: "dem" } }),
    },
  }));
  map.on("load", async () => {
    globalThis.told = [];
    if (living) new PlainUnder(light ? [0.95, 0.95, 0.95] : [0.03, 0.03, 0.04], (works) => told.push(works)).attach(map, "slot-outlook", "slot-radar", "living-top");
    if (rain) globalThis.pour();
    map.once("idle", done);
    map.triggerRepaint();
  });
});
globalThis.pour = () => {
  map.addSource("rain", { type: "geojson", data: { type: "Feature", properties: {}, geometry: box(-0.01, -0.01, 0, 0.01) } });
  map.addLayer({ id: "rain", type: "fill", source: "rain", paint: { "fill-color": "#00c800", "fill-opacity": 0.8, "fill-antialias": false } }, "slot-radar");
};
globalThis.colors = async () => {
  // The buildings' own copy comes a picture later.
  await new Promise((r) => setTimeout(r, 400));
  return new Promise((done) => {
    map.once("render", () => {
      const gl = map.getCanvas().getContext("webgl2");
      const at = (x, y) => { const p = new Uint8Array(4); gl.readPixels(x, 300 - y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p); return [...p.slice(0, 3)]; };
      done({ rain: at(120, 220), dry: at(280, 220), houseInRain: at(180, 75), house: at(220, 75) });
    });
    map.triggerRepaint();
  });
};
`;

type Rgb = [number, number, number];
interface Colors { rain: Rgb; dry: Rgb; houseInRain: Rgb; house: Rgb }

describe.skipIf(!CHROME)("the colors under the radar, in a browser", () => {
  let browser: Browser;
  let page: Page;
  beforeAll(async () => {
    const made = await build({ stdin: { contents: PAGE, resolveDir: ROOT, loader: "js" }, alias: { "@": path.join(ROOT, "src") }, bundle: true, format: "esm", write: false, logLevel: "silent" });
    browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox", "--disable-component-update", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
    page = await browser.newPage({ viewport: { width: 420, height: 320 } });
    const files: Record<string, [string, string | Buffer]> = {
      "/": ["text/html", '<!doctype html><body style="margin:0"><script type="module" src="/page.mjs"></script>'],
      "/page.mjs": ["text/javascript", made.outputFiles[0]!.text],
      "/worker.mjs": ["text/javascript", readFileSync(path.join(ROOT, "node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs"))],
    };
    // Sea level everywhere, in Terrarium's colors.
    const flat = await page.evaluate(() => {
      const c = Object.assign(document.createElement("canvas"), { width: 256, height: 256 });
      const x = c.getContext("2d")!;
      x.fillStyle = "rgb(128,0,0)";
      x.fillRect(0, 0, 256, 256);
      return c.toDataURL().split(",")[1]!;
    });
    files["/flat.png"] = ["image/png", Buffer.from(flat, "base64")];
    await page.route("**/*", (route) => {
      const file = files[new URL(route.request().url()).pathname];
      return file ? route.fulfill({ contentType: file[0], body: file[1] }) : route.fulfill({ status: 404 });
    });
    await page.goto("http://map.test/");
    await page.waitForFunction("globalThis.start");
  }, 60_000);
  afterAll(() => browser?.close());

  const colors = async (o: { terrain: boolean; light: boolean; living: boolean; rain?: boolean }): Promise<Colors> => {
    await page.evaluate(`start(${JSON.stringify({ rain: true, ...o })})`);
    return page.evaluate("colors()");
  };
  /** Rain of 80 % over plain ground. */
  const rainOn = (plain: number) => [0, 200, 0].map((c) => c * 0.8 + plain * 0.2);
  const near = (a: Rgb, b: readonly number[], what: string) => a.forEach((c, i) => expect(Math.abs(c - b[i]!), `${what}: ${a} and ${b}`).toBeLessThanOrEqual(6));

  for (const terrain of [false, true])
    for (const light of [false, true])
      it(`covers snow with rain as on plain ground, on ${terrain ? "3D terrain" : "a flat map"}, ${light ? "light" : "dark"}`, async () => {
        const c = await colors({ terrain, light, living: true });
        expect(await page.evaluate("told")).not.toContain(false);
        near(c.rain, rainOn(light ? 242 : 9), "rain");
        // Snow stays where it's dry.
        near(c.dry, light ? [255, 255, 255] : [140, 152, 168], "dry");
      }, 30_000);

  it("leaves a building in the rain as it is without the living map, also in rain that comes later", async () => {
    const without = await colors({ terrain: false, light: true, living: false });
    const now = await colors({ terrain: false, light: true, living: true });
    near(now.houseInRain, without.houseInRain, "in rain");
    near(now.house, without.house, "dry");
    // Told from the ground beside it.
    expect(Math.abs(now.houseInRain[1] - now.rain[1])).toBeGreaterThan(10);
    await colors({ terrain: false, light: true, living: true, rain: false });
    await page.evaluate("pour()");
    const later = (await page.evaluate("colors()")) as Colors;
    near(later.houseInRain, without.houseInRain, "in later rain");
    near(later.rain, rainOn(242), "later rain");
  }, 40_000);
});
