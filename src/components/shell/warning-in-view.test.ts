import { afterEach, describe, expect, it, vi } from "vitest";
import type { OpeningModel } from "@/hooks/use-opening";
import type { WeatherAlert } from "@/lib/api/types";
import { translator } from "@/lib/i18n/core";
import { barOf, blockSeen, tornadoBeside } from "./warning-in-view";

const NOW = Date.UTC(2026, 4, 1, 22);
const PLACE = { name: "Wichita, KS", lat: 37.69, lon: -97.33 };
const at = (min: number) => new Date(NOW + min * 60_000).toISOString();
/** A square whose western edge is this many km east of the place. */
const east = (km: number) => {
  const w = PLACE.lon + km / 88;
  return { type: "Polygon", coordinates: [[[w, 37.5], [w + 0.4, 37.5], [w + 0.4, 37.9], [w, 37.9], [w, 37.5]]] };
};
const alert = (event: string, more: object = {}) =>
  ({ id: event, event, tags: [], rank: 100, hazards: {}, source: "nws", severity: "Extreme", headline: null, areaDesc: "", description: "", instruction: null, sent: at(-10), effective: at(-10), expires: at(30), ends: at(30), references: [], motion: null, geometry: null, ...more }) as unknown as WeatherAlert;
const model = (around: WeatherAlert[], opening: object = {}) => ({ around, opening: { alerts: [], warning: null, example: null, ...opening }, place: PLACE, say: { t: translator("en"), now: NOW, timeZone: "America/Chicago" } }) as unknown as OpeningModel;

describe("what the slim bar tells of", () => {
  it("the warning that leads: what to do, its name and until when", () => {
    const w = { alert: alert("Tornado Warning"), level: "red", name: "Tornado Warning", action: "Take cover now", until: "until 5:30 PM" };
    expect(barOf(model([], { warning: w }))).toMatchObject({ level: "red", title: "Take cover now", words: "Tornado Warning until 5:30 PM" });
  });

  it("a tornado warning right beside the place, without telling anybody to take cover", () => {
    expect(barOf(model([alert("Tornado Warning", { geometry: east(1) })]))).toMatchObject({ level: null, title: "Tornado Warning right beside Wichita" });
  });

  it("nothing farther off, over, replaced, of another kind, or beside the example's place", () => {
    expect(tornadoBeside(model([alert("Tornado Warning", { geometry: east(4) })]))).toBeNull();
    expect(tornadoBeside(model([alert("Severe Thunderstorm Warning", { geometry: east(1) })]))).toBeNull();
    expect(tornadoBeside(model([alert("Tornado Warning", { geometry: east(1), ends: at(-1), expires: at(-1) })]))).toBeNull();
    expect(tornadoBeside(model([alert("Tornado Warning", { geometry: east(1) }), alert("Tornado Warning", { id: "next", references: ["Tornado Warning"] })]))).toBeNull();
    expect(tornadoBeside(model([alert("Tornado Warning", { geometry: east(1) })], { example: "Norman, OK" }))).toBeNull();
  });
});

describe("whether the warning's own block is in sight", () => {
  afterEach(() => vi.unstubAllGlobals());
  type Box = { top: number; bottom: number };
  /** A screen 800 px high, a block, and what lies over it. */
  const seen = (box: Box, cover: Box | null = null, over = 0) => {
    const block = { getBoundingClientRect: () => ({ ...box, left: 0, width: 400, height: box.bottom - box.top }), contains: (e: unknown) => e === block, closest: () => null };
    const top = { closest: () => null };
    vi.stubGlobal("window", { innerHeight: 800, innerWidth: 400 });
    vi.stubGlobal("document", { elementsFromPoint: (_: number, y: number) => [...(cover && y >= cover.top && y < cover.bottom ? [top] : []), ...(y >= box.top && y < box.bottom ? [block] : [])] });
    return blockSeen([block] as unknown as Element[], over);
  };

  it("on top of the page, and partly scrolled away", () => {
    expect(seen({ top: 52, bottom: 290 })).toBe(true);
    expect(seen({ top: -150, bottom: 88 })).toBe(true);
  });

  it("not when it's scrolled away, but for a rest", () => {
    expect(seen({ top: -300, bottom: -62 })).toBe(false);
    expect(seen({ top: -218, bottom: 20 })).toBe(false);
  });

  it("not under a sheet or behind a bar at the top", () => {
    expect(seen({ top: 52, bottom: 150 }, { top: 64, bottom: 800 })).toBe(false);
    expect(seen({ top: -180, bottom: 58 }, { top: 0, bottom: 52 })).toBe(false);
  });

  it("not again by the bit that a sheet lets be seen as it makes way for the bar", () => {
    expect(seen({ top: 52, bottom: 160 }, { top: 108, bottom: 800 }, 44)).toBe(false);
    expect(seen({ top: 52, bottom: 160 }, null, 44)).toBe(true);
  });
});
