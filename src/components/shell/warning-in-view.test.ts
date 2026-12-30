import { readFileSync } from "node:fs";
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

/** What Radar's closed panel names. */
const panel = vi.hoisted(() => ({ names: "" }));
vi.mock("./brief-bar", async (real) => ({ ...(await real<object>()), namedByPanel: (name: string) => (name === panel.names ? {} : undefined) }));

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
  const rect = (box: Box) => ({ ...box, left: 0, right: 400, width: 400, height: box.bottom - box.top });
  /** A screen 800 px high, a slab of 238 px whose largest words are 30 to 70 px down in it and "What to do" 90 to 134, and what lies over it. `sheet`: where a phone's lies without the bar, and by how much it makes way for it; `strip`: the left end of what a finger meets over its handle. */
  const seen = (top: number, cover: Box | null = null, barred = false, heading = true, sheet: { rest: number; lowered: number; strip?: number } | null = null, tall = 40, { named, holds, phone = true, column = false }: { named?: Box; holds?: Box; phone?: boolean; column?: boolean } = {}) => {
    const box = { top, bottom: top + 198 + tall };
    const words = { getBoundingClientRect: () => rect({ top: top + 30, bottom: top + 30 + tall }) };
    const block = { getBoundingClientRect: () => rect(box), querySelector: (which: string) => {
        if (which.startsWith("[role=heading]")) return heading ? words : null;
        const line = which === "[data-named]" ? named : which === "[data-holds]" ? holds : undefined;
        return line ? { dataset: { holds: "Rain warning" }, getBoundingClientRect: () => rect(line) } : null;
      }, querySelectorAll: () => [{ top: 0, bottom: 0 }, { top: top + 90, bottom: top + 134 }].map((b) => ({ getBoundingClientRect: () => rect(b) })), contains: (e: unknown) => e === block, closest: (which: string) => ((phone && which === "[data-slab]") || (column && which === "[data-names-first]") ? {} : null) };
    const over = { closest: () => null };
    vi.stubGlobal("window", { innerHeight: 800, innerWidth: 400 });
    const under = sheet && { firstElementChild: { getBoundingClientRect: () => ({ left: sheet.strip ?? 120, right: (sheet.strip ?? 120) + 160, height: 16 }) }, dataset: { sheet: "700" }, offsetHeight: 700 - sheet.lowered, getBoundingClientRect: () => rect({ top: sheet.rest + sheet.lowered, bottom: 900 }) };
    vi.stubGlobal("document", { querySelector: () => under, elementsFromPoint: (_: number, y: number) => [...(cover && y >= cover.top && y < cover.bottom ? [over] : []), ...(y >= box.top && y < box.bottom ? [block] : [])] });
    return blockSeen([block] as unknown as Element[], barred);
  };
  /** The phone's top bar. */
  const topBar = { top: 0, bottom: 52 };

  it("where its largest words are", () => {
    expect(seen(52, topBar)).toBe(true);
    expect(seen(30, topBar)).toBe(true);
  });

  it("by its beginning where its words are taller than a phone, in very large letters", () => {
    expect(seen(100, topBar, true, true, null, 700)).toBe(true);
    expect(seen(-60, topBar, true, true, null, 700)).toBe(false);
    // Most of the screen lies under something.
    expect(seen(100, { top: 300, bottom: 800 }, true, true, null, 700)).toBe(false);
  });

  it("and then only with our own line above them", () => {
    expect(seen(100, topBar, true, true, null, 760, { named: { top: 104, bottom: 126 } })).toBe(true);
    expect(seen(30, topBar, true, true, null, 760, { named: { top: 34, bottom: 56 } })).toBe(false);
  });

  it("on a phone's Radar with what holds already under a graver one that is still to come: the bar says both", () => {
    const [half, holds] = [{ rest: 200, lowered: 0 }, { top: 190, bottom: 230 }];
    expect(seen(52, topBar, false, true, { rest: 240, lowered: 0 }, 40, { holds })).toBe(true);
    expect(seen(52, topBar, false, true, half, 40, { holds })).toBe(false);
    // The same with the bar there, which the panel makes way for.
    expect(seen(52, topBar, true, true, { rest: 200, lowered: 80 }, 40, { holds })).toBe(false);
    // Only heard, while the panel names it.
    expect(seen(52, topBar, false, true, half, 40, { holds: { top: 190, bottom: 191 } })).toBe(true);
    // Nor while the closed panel names it.
    panel.names = "Rain warning";
    expect(seen(52, topBar, false, true, half, 40, { holds })).toBe(true);
    panel.names = "";
    // Only on a phone's Radar: other pages scroll to it, and over Radar's column the bar kept its buttons from being pressed, for good.
    expect(seen(52, topBar, false, true, half, 40, { holds, phone: false })).toBe(true);
    expect(seen(52, { top: 200, bottom: 800 }, false, true, null, 40, { holds })).toBe(true);
  });

  it("in Radar's column by the names, which come first there: the bar would lie over the way into the panel", () => {
    const low = { top: 74, bottom: 800 };
    expect(seen(52, low, false, true, null, 40, { named: { top: 52, bottom: 73 } })).toBe(false);
    expect(seen(52, low, false, true, null, 40, { named: { top: 52, bottom: 73 }, column: true })).toBe(true);
    expect(seen(-60, null, false, true, null, 40, { named: { top: -58, bottom: -37 }, column: true })).toBe(false);
  });

  it("not once only its buttons are left, which don't say of what", () => {
    expect(seen(-20, topBar)).toBe(false);
    expect(seen(-150, topBar)).toBe(false);
    expect(seen(-300, topBar)).toBe(false);
  });

  it("not under a sheet or a dialog, nor below the screen", () => {
    expect(seen(52, { top: 64, bottom: 800 })).toBe(false);
    expect(seen(52, { top: 0, bottom: 800 })).toBe(false);
    expect(seen(900)).toBe(false);
  });

  it("not again by the bit that a sheet lets be seen as it makes way for the bar", () => {
    expect(seen(52, { top: 108, bottom: 800 }, true)).toBe(false);
    expect(seen(52, null, true)).toBe(true);
  });

  it("not where a phone's sheet lies over What to do at rest: then the bar is there to be pressed", () => {
    expect(seen(52, topBar, false, true, { rest: 200, lowered: 0 })).toBe(true);
    expect(seen(52, topBar, false, true, { rest: 150, lowered: 0 })).toBe(false);
  });

  it("nor where only the unseen strip over the sheet's handle lies on it: a finger meets that first", () => {
    expect(seen(52, topBar, false, true, { rest: 185, lowered: 0 })).toBe(false);
    // Beside the button it takes nothing from it.
    expect(seen(52, topBar, false, true, { rest: 185, lowered: 0, strip: 420 })).toBe(true);
  });

  it("never by a line of the sheet's own: with two tornado warnings, one beside and one far off, it can name the far one", () => {
    const [near, far] = [alert("Tornado Warning", { id: "near", geometry: east(1) }), alert("Tornado Warning", { id: "far", geometry: east(60), tags: ["pds"] })];
    expect(barOf(model([far, near]))).toMatchObject({ id: "near", name: "Tornado Warning" });
    expect(seen(560, null, false, false, { rest: 540, lowered: 0 })).toBe(false);
    expect(seen(560, null, true, false, { rest: 540, lowered: 0 })).toBe(false);
  });

  it("goes by where the sheet lies without the bar, or the two would come and go forever", () => {
    expect(seen(52, topBar, false, true, { rest: 90, lowered: 0 })).toBe(false);
    expect(seen(52, topBar, true, true, { rest: 90, lowered: 120 })).toBe(false);
  });

  it("without such words, by a good part of it", () => {
    expect(seen(52, topBar, false, false)).toBe(true);
    expect(seen(-200, topBar, false, false)).toBe(false);
  });
});

it("never leaves its place: fixed to the window on every page, and fades in only when there was none", () => {
  const bar = readFileSync("src/components/shell/warning-in-view.tsx", "utf8");
  expect(bar).toContain('"fixed right-0 print:hidden');
  expect(bar).toContain("createPortal(drawn, spot instanceof HTMLElement ? spot : document.body)");
  expect(bar).not.toContain("starting:");
  expect(bar).toMatch(/el\.current\?\.animate\([^\n]*\n  \}, \[shown\]\);/);
  // Radar's page follows a swipe on it only while its panel is closed (./bar-swipe).
  expect(readFileSync("src/components/modes/severe-mode.tsx", "utf8")).toContain('data-bar-moves={(!desktop && detent === "peek") || undefined}');
});
