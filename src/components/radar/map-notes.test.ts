import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import "@/lib/i18n/all";
import { translator, type Lang } from "@/lib/i18n/core";
import { saidNote } from "../map/layers/said-note";
import { MapNotes } from "./map-notes";
import { UnseenNote } from "./unseen-note";

const page = vi.hoisted(() => ({ lang: "en", index: 0, frames: [] as object[], loop: {} as object, told: [] as string[], said: {} as object, part: undefined as object | undefined, abroad: undefined as object | undefined, far: "here", temp: null as number | null }));
const frame = { time: 1_760_000_000_000, nowcast: true, forecast: true, unknown: 0.2 };
vi.mock("@/lib/i18n/use-t", () => ({ useT: () => translator(page.lang as Lang) }));
vi.mock("@/hooks/radar-queries", () => ({ useIntlTimes: () => [] }));
vi.mock("@/hooks/use-far-radars", () => ({ useFarRadars: () => page.far }));
vi.mock("@/lib/radar/intl", async (real) => ({ ...(await real<typeof import("@/lib/radar/intl")>()), farState: () => page.far }));
vi.mock("@/hooks/use-safe-colors", () => ({ useCanRecolor: () => true }));
vi.mock("./loop-context", () => ({ useLoop: () => ({ said: page.said, loop: { frames: page.frames, index: page.index, liveCount: 0, area: "conus", drawn: { frames: [] }, beside: [], without: [], missing: [], ...page.loop } }) }));
// What the region for a screen reader is given at each picture.
vi.mock("../ui/told-once", () => ({ ToldOnce: ({ notes }: { notes: { about: string; text: string }[] }) => (page.told.push(notes.map((n) => `${n.about}: ${n.text}`).join(" ")), null) }));
vi.mock("@/hooks/queries", () => ({ useForecast: () => ({ data: page.temp == null ? undefined : { current: { temp: page.temp } } }) }));
vi.mock("../map/layers/layer-part", () => ({ LayerPart: ({ on = true, props, says }: { on?: boolean; props: object; says?: object }) => (on && "past" in props && (page.part = props), on && Object.keys(props).join() === "data" && says && (page.abroad = says), null) }));

const strip = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/&#x27;/g, "'");

const loc = { lat: 35.2, lon: -97.4 };
const data = { loc, zoom: () => 7, bbox: { west: -99, east: -96, south: 34, north: 37 }, placeName: "Norman", layers: { satellite: "off", modelField: "off" }, radar: { snow: "off" }, product: {}, alerts: { all: [] }, now: frame.time };
const notes = (led: boolean) => renderToStaticMarkup(createElement(MapNotes, { data, legends: false, led, onPickDate: () => {} } as unknown as React.ComponentProps<typeof MapNotes>));
beforeEach(() => void Object.assign(page, { lang: "en", index: 0, frames: [frame], loop: {}, told: [], said: {}, far: "here", abroad: undefined }));

it("under a warning, the note on the stripes is a few words: eight lines of large text lay over the place", () => {
  expect(notes(false)).toContain("Striped: what moves in there comes from beyond what the radar shows. It may rain.");
  expect(notes(true)).toContain("Striped: unknown. It may rain.");
  expect(notes(true)).not.toContain("beyond");
  page.lang = "es";
  expect(notes(true)).toContain("A rayas: no se sabe. Puede llover.");
});

it("says which satellite picture is on, and when the clouds or the lightning didn't come", () => {
  page.said = { satellite: saidNote({ text: "GOES-East infrared, 4:00 PM" }), lightning: null };
  expect(notes(false)).toMatch(/<p class="[^"]*">GOES-East infrared, 4:00 PM<\/p>/);
  page.said = { satellite: saidNote({ text: "No clouds came", failed: true }), lightning: saidNote({ text: "No bolts came", failed: true }) };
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

describe("where no radar looks", () => {
  const city = { lat: 19.43, lon: -99.13 };
  const bbox = { west: -104, east: -94, south: 15, north: 24 };
  const nowhere = { area: null, unavailable: "nowhere" };
  const kfws = { icao: "KFWS", lat: 32.57, lon: -97.3 };
  const looking = (over: object = {}, loop: object = nowhere, led = false) => {
    Object.assign(page, { frames: [], loop, part: undefined });
    const at = { ...data, loc: city, bbox, placeName: "Mexico City", ...over, layers: { ...data.layers, intlRadar: true, showLightning: true, ...(over as { layers?: object }).layers } };
    return strip(renderToStaticMarkup(createElement(MapNotes, { data: at, legends: false, led, onPickDate: () => {} } as unknown as React.ComponentProps<typeof MapNotes>)));
  };
  /** The words come with the parts few people need: what those are given is drawn here. */
  const there = (over?: object, loop?: object, temp: number | null = 20) => {
    page.temp = temp;
    looking(over, loop);
    return page.part ? renderToStaticMarkup(createElement(UnseenNote, page.part as React.ComponentProps<typeof UnseenNote>)) : "";
  };
  it("says that an empty map isn't dry weather, in both languages", () => {
    expect(strip(there())).toContain("No radar sees Mexico City. It may rain there all the same.");
    expect(strip(there({ bbox: { west: -100, east: -90, south: 0, north: 10 } }))).toContain("No radar sees this part of the map. It may rain there all the same.");
    page.lang = "es";
    expect(strip(there())).toContain("Ningún radar cubre Mexico City. Puede llover allí de todos modos.");
    expect(strip(there())).toContain("Nubes y rayos");
  });
  it("speaks of snow in the cold, and of a radar that is only switched off", () => {
    expect(strip(there({}, nowhere, -5))).toContain("It may rain or snow there all the same.");
    const berlin = { loc: { lat: 52.5, lon: 13.4 }, placeName: "Berlin", bbox: { west: 10, east: 16, south: 50, north: 55 }, layers: { intlRadar: false } };
    expect(strip(there(berlin))).toMatch(/No radar sees Berlin\. .* Other countries' radar is switched off\./);
    expect(strip(there())).not.toContain("switched off");
  });
  it("goes by the middle of a map that was dragged away, not by a corner with radar", () => {
    const loc = { lat: 32.78, lon: -96.8 };
    const gulf = { west: -96, east: -86, south: 20, north: 29.5 };
    expect(strip(there({ loc, placeName: "Dallas", bbox: gulf }, { area: "conus" }))).toContain("No radar sees the middle of the map.");
    expect(there({ loc, placeName: "Dallas", bbox: { west: -100, east: -94, south: 30, north: 35 } }, { area: "conus" })).toBe("");
  });
  it("one radar that was picked and doesn't reach the place", () => {
    const denver = { loc: { lat: 39.74, lon: -104.99 }, placeName: "Denver", bbox: { west: -107, east: -103, south: 38, north: 41 } };
    expect(strip(there({ ...denver, product: { site: kfws, isSite: true } }, { area: null }))).toContain("The radar KFWS doesn't reach Denver. It may rain there all the same.");
    expect(there({ loc: { lat: 32.78, lon: -96.8 }, bbox: { west: -99, east: -95, south: 31, north: 34 }, product: { site: kfws, isSite: true } }, { area: null })).toBe("");
  });
  it("has a switch for what the satellites see, that stays and says whether it's on", () => {
    const pressed = (layers: object) => /aria-pressed="(\w+)"/.exec(there({ layers }))?.[1];
    expect(pressed({ satellite: "off", showLightning: true })).toBe("false");
    expect(pressed({ satellite: "infrared", showLightning: false })).toBe("false");
    expect(pressed({ satellite: "visible", showLightning: true })).toBe("true");
    expect(there({ loc: { lat: 13.45, lon: 100.5 }, bbox: { west: 98, east: 103, south: 11, north: 16 } })).not.toContain("aria-pressed");
    // Too far from the nearest radar: the map's own note says that, and the switch stands under it.
    const nassau = { loc: { lat: 25.05, lon: -77.35 }, placeName: "Nassau", bbox: { west: -80, east: -75, south: 23, north: 27 } };
    expect(strip(there(nassau, { area: "conus" })).trim()).toBe("Clouds and lightning");
    expect(looking(nassau, { area: "conus" })).toContain("The nearest radar is too far from Nassau");
  });
  it("is a few words under a warning on a phone, and in the archive says only what that lacks", () => {
    expect(looking({}, nowhere, true)).toContain("No radar here. It may rain.");
    expect(page.part).toBeUndefined();
    const past = looking({ archived: true });
    expect(past).toContain("The radar archive has the lower 48 states only.");
    expect(past).not.toContain("It may rain");
    expect(page.part).toBeUndefined();
  });
});

describe("when the file of the radars abroad can't be had", () => {
  // Boston, zoomed out: Newfoundland is on the map, and a corner of Europe's part of the world.
  const boston = { ...data, loc: { lat: 42.36, lon: -71.06 }, placeName: "Boston", bbox: { west: -100, east: -30, south: 20, north: 58 }, layers: { ...data.layers, intlRadar: true } };
  const said = (loop: object, on: object = boston) => {
    Object.assign(page, { frames: [], loop, far: "failed" });
    return strip(renderToStaticMarkup(createElement(MapNotes, { data: on, legends: false, led: false, onPickDate: () => {} } as unknown as React.ComponentProps<typeof MapNotes>)));
  };
  it("nothing is said of the radar here while NOAA's is on the map, only of Canada's own", () => {
    expect(said({ area: "conus" })).not.toMatch(/The radar here|Loading radar|picture couldn't/);
    expect(page.abroad).toMatchObject({ loading: "", failed: "The radar for Canada couldn't be loaded." });
    // One radar's own picture counts as well.
    expect(said({ area: null, frames: [{ time: frame.time }] })).not.toContain("The radar here");
  });
  it("says that others are missing where Canada isn't on the map either", () => {
    // Guam, zoomed out: Japan is on it.
    const guam = { ...boston, loc: { lat: 13.45, lon: 144.75 }, placeName: "Guam", bbox: { west: 118, east: 171, south: -8, north: 34 } };
    expect(said({ area: "guam" }, guam)).toContain("Other countries' radar couldn't be loaded.");
    expect(said({ area: "conus" })).not.toContain("Other countries");
  });
  it("it is said where no other radar is drawn", () => {
    const iceland = { ...boston, loc: { lat: 64, lon: -22 }, bbox: { west: -26, east: -12, south: 62, north: 67 } };
    expect(said({ area: null, unavailable: "unknown" }, iceland)).toContain("The radar here can't be shown right now.");
  });
});
