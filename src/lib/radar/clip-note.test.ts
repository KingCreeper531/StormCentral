import { describe, expect, it } from "vitest";
import { translator } from "../i18n";
import "../i18n/all";
import { tvsClipNote } from "./clip-note";
import { drawCaption } from "./export-loop";

const ZONE = "America/Chicago";
const en = translator("en");

/** A canvas that only remembers its words, and how tall the bar is. */
function caption(note?: string) {
  const said: { text: string; y: number }[] = [];
  let bar = 0;
  const ctx = {
    save() {},
    restore() {},
    measureText: (s: string) => ({ width: s.length * 5.6 }),
    fillRect: (_x: number, _y: number, _w: number, h: number) => (bar = Math.max(bar, h)),
    fillText: (text: string, _x: number, y: number) => said.push({ text, y }),
  };
  drawCaption(ctx as unknown as CanvasRenderingContext2D, 480, 400, { time: "4:40 PM", date: "May 17, 2019", title: "NEXRAD mosaic, reflectivity", subtitle: "Culbertson, NE", note, position: 0.1, fontFamily: "sans-serif" });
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
