import { describe, expect, it } from "vitest";
import { translator } from "../i18n";
import "../i18n/all";
import { tvsClipNote } from "./clip-note";
import { creditLines, drawCaption, EXPORT_CREDIT } from "./export-loop";

const ZONE = "America/Chicago";
const en = translator("en");

/** A canvas that only remembers its words, and how tall the bar is. */
function caption(note?: string, credits: string[] = []) {
  const said: { text: string; y: number }[] = [];
  let bar = 0;
  const ctx = {
    save() {},
    restore() {},
    measureText: (s: string) => ({ width: s.length * 5.6 }),
    fillRect: (x: number, _y: number, _w: number, h: number) => (bar = x === 0 ? Math.max(bar, h) : bar),
    fillText: (text: string, _x: number, y: number) => said.push({ text, y }),
  };
  drawCaption(ctx as unknown as CanvasRenderingContext2D, 480, 400, { time: "4:40 PM", date: "May 17, 2019", title: "NEXRAD mosaic, reflectivity", subtitle: "Culbertson, NE", note, credits, position: 0.1, fontFamily: "sans-serif" });
  return { said, bar };
}

describe("a clip's words about its rotation triangles", () => {
  it("say when the radar found them, since they stand on earlier frames too", () => {
    const note = tvsClipNote(["2019-05-17T22:32:10Z", "2019-05-17T22:32:40Z"], ZONE, en);
    expect(note).toMatch(/^Triangle: rotation the radar detected at 5:32\sPM.* \(TVS\)\. Not a warning$/);
    expect(tvsClipNote(["2019-05-17T22:28:00Z", "2019-05-17T22:32:40Z"], ZONE, en)).toMatch(/^Triangles: rotation the radar detected from 5:28\sPM.* to 5:32\sPM/);
    expect(tvsClipNote(["2019-05-17T22:32:10Z"], ZONE, translator("es"))).toMatch(/^Triángulo: rotación que detectó el radar a las 5:32/);
  });
  it("are left out without a triangle in the picture", () => {
    expect(tvsClipNote([], ZONE, en)).toBeUndefined();
  });
  it("get a line of their own in the caption, whole and inside its bar", () => {
    const note = tvsClipNote(["2019-05-17T22:32:10Z"], ZONE, en)!;
    const plain = caption();
    const { said, bar } = caption(note);
    const line = said.find((s) => s.text === note)!;
    expect(bar).toBeGreaterThan(plain.bar);
    expect(line.y).toBeLessThan(400);
    expect(line.y - Math.max(...said.filter((s) => s !== line).map((s) => s.y))).toBeGreaterThan(12);
  });
});

describe("a clip's credits", () => {
  const IEM = "NEXRAD via Iowa Environmental Mesonet";
  const ON_SCREEN: Record<string, string[]> = {
    "CARTO's map": ["© OpenStreetMap contributors © CARTO"],
    "MapTiler's map": ["© MapTiler © OpenStreetMap contributors"],
    "our own map": ["© OpenStreetMap contributors", "© Overture Maps Foundation"],
    "satellite pictures": [
      "© OpenStreetMap contributors © CARTO",
      "Imagery: Sentinel-2 cloudless 2016 by EOX (contains modified Copernicus Sentinel data 2016), CC BY 4.0",
      "US, 2012-2021: USDA, USGS The National Map: Orthoimagery; U.S. Geological Survey, National Geospatial Program",
    ],
  };
  it.each(Object.entries(ON_SCREEN))("name everyone the screen names, whole and on the map above the bar: %s", (_, credits) => {
    for (const note of [undefined, "Two\nlines"]) {
      const { said, bar } = caption(note, [IEM, ...credits]);
      const top = 400 - bar;
      const above = said.filter((s) => s.y < top);
      expect(above.map((s) => s.text).join(" ")).toBe(credits.join(" | "));
      for (const line of above) expect(line.text.length * 5.6).toBeLessThanOrEqual(470);
      expect(Math.min(...above.map((s) => s.y))).toBeGreaterThan(top - 60);
      // The radar's source and the place stay in the bar, and the source isn't said twice.
      expect(said.find((s) => s.text === EXPORT_CREDIT)!.y).toBeGreaterThan(top);
      expect(said.some((s) => s.text === "Culbertson, NE")).toBe(true);
    }
  });
  it("draw nothing on a map without any", () => {
    expect(creditLines([IEM], 470, (s) => s.length)).toEqual([]);
    expect(caption(undefined, [IEM]).said).toHaveLength(caption().said.length);
  });
});
