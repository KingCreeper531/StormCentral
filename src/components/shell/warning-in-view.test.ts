import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { OpeningModel } from "@/hooks/use-opening";
import type { WeatherAlert } from "@/lib/api/types";
import { translator } from "@/lib/i18n/core";
import { barSpot, spotNow, subscribe } from "./bar-spot";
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
  const rect = (box: Box) => ({ ...box, left: 0, right: 400, width: 400, height: box.bottom - box.top });
  /** A screen 800 px high, a slab of 238 px whose largest words are 30 to 70 px down in it and "What to do" 90 to 134, and what lies over it. `sheet`: where a phone's lies without the bar, and by how much it makes way for it; `strip`: the left end of what a finger meets over its handle. */
  const seen = (top: number, cover: Box | null = null, barred = false, heading = true, sheet: { rest: number; lowered: number; strip?: number } | null = null) => {
    const box = { top, bottom: top + 238 };
    const words = { getBoundingClientRect: () => rect({ top: top + 30, bottom: top + 70 }) };
    const block = { getBoundingClientRect: () => rect(box), querySelector: (which: string) => (heading && which.startsWith("[role=heading]") ? words : null), querySelectorAll: () => [{ top: 0, bottom: 0 }, { top: top + 90, bottom: top + 134 }].map((b) => ({ getBoundingClientRect: () => rect(b) })), contains: (e: unknown) => e === block, closest: () => null };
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

it("stands inside Radar's page on a phone, which a swipe on it then moves, but not behind the open panel", () => {
  const page = readFileSync("src/components/modes/severe-mode.tsx", "utf8");
  expect(page).toMatch(/\{!desktop && <div ref=\{barSpot\} className="sticky top-0 [^"]*\bh-0\b[^"]*" \/>\}/);
  // First in what scrolls: beside it, or fixed to the window, a finger on it would move nothing.
  expect(page.indexOf("ref={barSpot}")).toBeGreaterThan(page.indexOf('"overflow-y-auto" : "overflow-y-hidden"'));
  expect(page.indexOf("ref={barSpot}")).toBeLessThan(page.indexOf("data-slab"));
  // The page itself stops behind the panel. A bar that takes no swipe lost the next tap with it, and a pinch.
  expect(page).toContain('!desktop && (detent === "peek" ? "overflow-y-auto" : "overflow-y-hidden")');
  expect(page.slice(page.indexOf("ref={barSpot}")).split("/>")[0]).not.toContain("touch-");
});

describe("where the bar stands on Radar", () => {
  /** `view`: the page it's in, which can fade. */
  const el = (name: string, view: object | null = null) => ({ name, closest: () => view }) as unknown as HTMLElement;

  it("is known the moment it comes or goes: a turned phone was without its bar for half a second", () => {
    const heard: (HTMLElement | null)[] = [];
    const stop = subscribe(() => heard.push(spotNow()));
    const [one, two] = [el("one"), el("two")];
    const leaves = barSpot(one)!;
    expect(spotNow()).toBe(one);
    leaves();
    expect(spotNow()).toBeNull();
    // The next page's can come before the last one goes.
    const first = barSpot(one)!;
    const second = barSpot(two)!;
    first();
    expect(spotNow()).toBe(two);
    second();
    stop();
    barSpot(one)!();
    expect(heard).toEqual([one, null, one, two, null]);
  });

  it("isn't on a page that fades in or goes, or the bar would be faint with it", async () => {
    const page = { leaving: false, fades: [] as { finished: Promise<void> }[], hasAttribute: () => page.leaving, getAnimations: () => page.fades };
    let changed = () => {};
    vi.stubGlobal("MutationObserver", class {
      constructor(f: () => void) {
        changed = f;
      }
      observe() {}
      disconnect() {}
    });
    let done = () => {};
    page.fades = [{ finished: new Promise((ok) => (done = ok)) }];
    const it = el("it", page);
    const leaves = barSpot(it)!;
    expect(spotNow()).toBeNull();
    page.fades = [];
    done();
    await vi.waitFor(() => expect(spotNow()).toBe(it));
    page.leaving = true;
    changed();
    expect(spotNow()).toBeNull();
    leaves();
    vi.unstubAllGlobals();
  });

  it("isn't looked for from time to time, and the bar fades in only when there was none", () => {
    const bar = readFileSync("src/components/shell/warning-in-view.tsx", "utf8");
    expect(bar).not.toContain("starting:");
    expect(bar).toMatch(/el\.current\?\.animate\([^\n]*\n  \}, \[shown\]\);/);
    expect(bar).toContain('const inRadar = spot === "page" && !!holder;');
  });
});
