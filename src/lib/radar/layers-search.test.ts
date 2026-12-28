import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import * as es from "../i18n/es";
import { findLayers, LAYERS_INDEX, type LayerFor } from "./layers-search";

const src = path.resolve(import.meta.dirname, "../..");
const FILES = ["components/radar/radar-controls.tsx", "components/radar/layers-tab.tsx", "components/map/map-style-controls.tsx"];
const code = FILES.map((f) => readFileSync(path.join(src, f), "utf8")).join("\n");
/** What the rows that can step aside are called. */
const wrapped = [...code.matchAll(/<Found is=(?:"([^"]+)"|\{\[([^\]]+)\]\})/g)].flatMap((m) => (m[1] ? [m[1]] : [...m[2]!.matchAll(/"([^"]+)"/g)].map((x) => x[1]!)));

const en = (key: string) => key;
const all = new Set<LayerFor>(["community", "next-hour", "live", "archive"]);
const names = (q: string, t = en, here: ReadonlySet<LayerFor> = all) => findLayers(q, t, here).map((e) => e.label);

describe("the list of layers", () => {
  it("is the rows of the Layers tab, no more and no less", () => {
    expect([...new Set(wrapped)].sort()).toEqual(LAYERS_INDEX.map((e) => e.label).sort());
  });

  it("has every switch and field: a new one can't be left out", () => {
    // Shown under a row that is on or chosen: found with that row.
    const under = new Set(["Radar site", "Elevation tilt", "Wind particles", "Height", "Line width", "Road color"]);
    const known = new Set(LAYERS_INDEX.map((e) => e.label));
    const drawn = [...code.matchAll(/<(?:Toggle|Field|Slider|ColorChoice)\b[^>]*?\blabel=\{t\("([^"]+)"\)\}/gs)].map((m) => m[1]!);
    expect(drawn.length).toBeGreaterThan(40);
    expect([...new Set(drawn)].filter((l) => !known.has(l) && !under.has(l))).toEqual([]);
  });

  it("says each group as its heading does", () => {
    for (const group of new Set(LAYERS_INDEX.map((e) => e.group))) expect(code, group).toMatch(new RegExp(`(?:title|plain)=\\{t\\("${group}"\\)\\}`));
  });
});

describe("searching the layers", () => {
  it("finds a layer by its name or by what people call it", () => {
    expect(names("lightning")).toEqual(["Lightning (last 15 min)"]);
    expect(names("hail")).toContain("Radar storm cells");
    expect(names("  Velocity ")).toEqual(["Product"]);
    expect(names("clouds")).toEqual(["GOES satellite", "Satellite map (no clouds)"]);
    expect(names("future")).toEqual(["Future radar (next hour)", "Chance of rain in the next hour (Experiment)", "Future radar (next 6 hours)"]);
    expect(names("tvs")).toEqual(["Radar-detected rotation (TVS)"]);
    expect(names("3d")).toEqual(expect.arrayContaining(["3D terrain", "3D buildings"]));
    expect(names("hospital")).toEqual(["Signs on the map when zoomed in"]);
    expect(names("cape")).toEqual(["Forecast map"]);
    expect(names("placefile")).toEqual(["Your layers"]);
  });

  it("finds it in the plural too, and by the words people type", () => {
    for (const [q, label] of [["tornados", "NWS warnings"], ["waves", "Wave forecast (48 h)"], ["flooding", "Flood zones (FEMA)"], ["rain", "Future radar (next hour)"], ["rainfall", "Forecast map"], ["wind speed", "Forecast map"], ["doppler", "Product"], ["dark mode", "Basemap"], ["lightening", "Lightning (last 15 min)"], ["fires", "Live cameras"], ["spotters", "Spotter reports (6 h)"], ["transparency", "Opacity"], ["topography", "Terrain shading"], ["font size", "Label size"], ["placefiles", "Your layers"], ["inundaciones", "Flood zones (FEMA)"], ["lluvias", "Future radar (next hour)"], ["vientos", "Forecast map"], ["incendios", "Live cameras"], ["modo oscuro", "Basemap"], ["terreno", "3D terrain"]]) expect(names(q!), q).toContain(label);
    // Another word that only begins like one of them isn't it.
    expect(names("statement")).toEqual([]);
  });

  it("wants every word typed, and nothing for nothing", () => {
    expect(names("road names")).toEqual(["Road names"]);
    expect(names("radar zebra")).toEqual([]);
    expect(names("")).toEqual([]);
    expect(names(" - ")).toEqual([]);
  });

  it("works in Spanish, with or without accents, and with the English words too", () => {
    const dict = Object.assign({}, ...Object.values(es).filter((v) => typeof v === "object")) as Record<string, string>;
    const t = (key: string) => dict[key] ?? key;
    expect(names("rayos", t)).toEqual(["Lightning (last 15 min)"]);
    expect(names("huracan", t)).toContain("Hurricanes and tropical storms");
    expect(names("huracán", t)).toContain("Hurricanes and tropical storms");
    expect(names("inundacion", t)).toContain("Flood zones (FEMA)");
    expect(names("lightning", t)).toEqual(["Lightning (last 15 min)"]);
  });

  it("leaves out what isn't there", () => {
    expect(names("chasers", en, new Set())).toEqual([]);
    expect(names("archive", en, new Set())).toEqual([]);
    expect(names("chance", en, new Set<LayerFor>(["live"]))).toEqual([]);
  });
});
