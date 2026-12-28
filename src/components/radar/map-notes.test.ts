import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import "@/lib/i18n/all";
import { translator, type Lang } from "@/lib/i18n/core";
import { MapNotes } from "./map-notes";

const page = vi.hoisted(() => ({ lang: "en", index: 0, frames: [] as object[], loop: {} as object, told: [] as string[], said: {} as object }));
const frame = { time: 1_760_000_000_000, nowcast: true, forecast: true, unknown: 0.2 };
vi.mock("@/lib/i18n/use-t", () => ({ useT: () => translator(page.lang as Lang) }));
vi.mock("@/hooks/radar-queries", () => ({ useIntlTimes: () => [] }));
vi.mock("@/hooks/use-safe-colors", () => ({ useCanRecolor: () => true }));
vi.mock("./loop-context", () => ({ useLoop: () => ({ said: page.said, loop: { frames: page.frames, index: page.index, liveCount: 0, area: "conus", drawn: { frames: [] }, beside: [], without: [], missing: [], ...page.loop } }) }));
// What the region for a screen reader is given at each picture.
vi.mock("../ui/told-once", () => ({ ToldOnce: ({ notes }: { notes: { about: string; text: string }[] }) => (page.told.push(notes.map((n) => `${n.about}: ${n.text}`).join(" ")), null) }));
vi.mock("./ground-note", () => ({ GroundNote: () => null }));
vi.mock("./scan-note", () => ({ ScanNote: () => null }));

const loc = { lat: 35.2, lon: -97.4 };
const data = { loc, bbox: { west: -99, east: -96, south: 34, north: 37 }, placeName: "Norman", layers: { satellite: "off", modelField: "off" }, radar: { snow: "off" }, product: {}, alerts: { all: [] }, now: frame.time };
const notes = (led: boolean) => renderToStaticMarkup(createElement(MapNotes, { data, legends: false, led, onPickDate: () => {} } as unknown as React.ComponentProps<typeof MapNotes>));
beforeEach(() => void Object.assign(page, { lang: "en", index: 0, frames: [frame], loop: {}, told: [], said: {} }));

it("under a warning, the note on the stripes is a few words: eight lines of large text lay over the place", () => {
  expect(notes(false)).toContain("Striped: what moves in there comes from beyond what the radar shows. It may rain.");
  expect(notes(true)).toContain("Striped: unknown. It may rain.");
  expect(notes(true)).not.toContain("beyond");
  page.lang = "es";
  expect(notes(true)).toContain("A rayas: no se sabe. Puede llover.");
});

it("says which satellite picture is on, and when the clouds or the lightning didn't come", () => {
  page.said = { satellite: { text: "GOES-East infrared, 4:00 PM" }, lightning: null };
  expect(notes(false)).toMatch(/<p class="[^"]*">GOES-East infrared, 4:00 PM<\/p>/);
  page.said = { satellite: { text: "No clouds came", failed: true }, lightning: { text: "No bolts came", failed: true } };
  expect(notes(false).match(/<p role="status"[^>]*>.*?<\/p>/g)?.map((p) => p.replace(/<[^>]*>/g, ""))).toEqual(["No clouds came", "No bolts came"]);
});

describe("a loop that plays, for a screen reader", () => {
  const scan = { time: frame.time - 600_000 };
  const model = { time: frame.time + 3_600_000, forecast: true };
  const play = (frames: object[], loop: object = {}) => {
    Object.assign(page, { frames, loop });
    const shown = new Set<string>();
    for (let k = 0; k < 10 * frames.length; k++) {
      page.index = k % frames.length;
      const html = notes(false);
      // What comes and goes with the pictures is seen, and doesn't speak: it was heard again on every pass.
      expect(html).not.toMatch(/role="(status|alert)"|aria-live/);
      shown.add(html.replace(/<[^>]*>/g, ""));
    }
    return shown;
  };
  it("the stripes are told by the whole loop, the same at every picture of ten passes", () => {
    const shown = play([scan, scan, { ...frame, unknown: 0 }, frame]);
    expect(shown.size).toBe(2);
    expect(new Set(page.told).size).toBe(1);
    expect(page.told[0]).toMatch(/^striped \S+: Part of the estimate is unknown\. It may rain there\.$/);
    page.told = [];
    page.lang = "es";
    play([scan, frame]);
    expect(page.told[0]).toContain("Falta una parte de la estimación. Allí puede llover.");
  });
  it("so is what the forecast leaves out, and where it ends", () => {
    play([scan, frame, model], { pastNoaa: true, without: ["alaska"], beside: [{ id: "alaska" }] });
    expect(new Set(page.told).size).toBe(1);
    expect(page.told[0]!.match(/leaves out/g)).toHaveLength(1);
    page.told = [];
    play([scan, model], { pastNoaa: true });
    expect(page.told.every((x) => /^edge \S+: Past the edge/.test(x))).toBe(true);
  });
  it("what the pictures don't change still speaks where it stands", () => {
    Object.assign(page, { loop: { unavailable: "no-archive" } });
    expect(notes(false)).toMatch(/<p role="status"[^>]*>.*The radar archive has the lower 48 states only/);
    expect(page.told.every((x) => x === "")).toBe(true);
  });
});
