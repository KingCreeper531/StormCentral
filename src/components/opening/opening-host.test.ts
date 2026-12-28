import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { OpeningModel } from "@/hooks/use-opening";
import type { WeatherAlert } from "@/lib/api/types";
import { translator } from "@/lib/i18n/core";
import { useAppStore } from "@/store/app-store";
import { Announcer } from "./opening-host";

// Drawn without a browser: effects run right away, and each region is an object with its words.
const regions = vi.hoisted(() => [] as { textContent: string }[]);
let dialogs: unknown[] = [];
const region = vi.hoisted(() => () => ({ textContent: "", cloneNode: () => ({ textContent: "", isConnected: true, remove(this: { isConnected: boolean }) { this.isConnected = false; } }) }));
vi.mock("react", async (real) => ({
  ...(await real<typeof import("react")>()),
  useEffect: (run: () => void) => void run(),
  useRef: (init: unknown) => {
    const ref = { current: init === null ? region() : init };
    if (init === null) regions.push(ref.current as { textContent: string });
    return ref;
  },
}));

let visibility: string;
let looked: (() => void)[];
const see = (state: string) => {
  visibility = state;
  for (const f of [...looked]) f();
};
beforeEach(() => {
  vi.useFakeTimers();
  regions.length = 0;
  looked = [];
  dialogs = [];
  vi.stubGlobal("document", {
    get visibilityState() {
      return visibility;
    },
    querySelectorAll: () => dialogs,
    addEventListener: (_: string, f: () => void) => looked.push(f),
    removeEventListener: (_: string, f: () => void) => (looked = looked.filter((x) => x !== f)),
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function open(id: string, { until = 30, updates = [] as string[] } = {}) {
  const now = Date.now();
  const at = (min: number) => new Date(now + min * 60_000).toISOString();
  const alert = { id, event: "Tornado Warning", tags: [], rank: 100, hazards: {}, source: "nws", severity: "Extreme", headline: null, areaDesc: "Cleveland, OK", description: "", instruction: null, sent: at(-10), effective: at(-10), expires: at(until), ends: at(until), references: updates, motion: null, geometry: null } as unknown as WeatherAlert;
  const model = { opening: { alerts: [alert], warning: { level: "red" }, kind: "red", notice: null }, place: { name: "Norman, OK", lat: 35.2, lon: -97.4 }, say: { t: translator("en"), units: useAppStore.getState().units, now, timeZone: "America/Chicago" } } as unknown as OpeningModel;
  renderToStaticMarkup(createElement(Announcer, { model }));
  return regions[0]!;
}

it("reads a new warning out a moment after the page is there", () => {
  visibility = "visible";
  const alarm = open("a");
  vi.advanceTimersByTime(400);
  expect(alarm.textContent).toContain("Tornado Warning");
});

it("keeps it for when somebody looks, on a page opened in the background", () => {
  visibility = "hidden";
  const alarm = open("b");
  vi.advanceTimersByTime(60_000);
  expect(alarm.textContent).toBe("");
  // Only glanced at: not said, and not lost.
  see("visible");
  vi.advanceTimersByTime(100);
  see("hidden");
  vi.advanceTimersByTime(60_000);
  expect(alarm.textContent).toBe("");
  see("visible");
  vi.advanceTimersByTime(400);
  expect(alarm.textContent).toContain("Tornado Warning");
});

it("speaks in a dialog that is open, which hides the page's own region from a screen reader", () => {
  visibility = "visible";
  const put: { textContent: string; isConnected: boolean; remove: () => void }[] = [];
  const dialog = (marked = "") => ({ matches: (which: string) => !!marked && which.includes(marked), appendChild: (x: (typeof put)[0]) => (put.push(x), x) });
  dialogs = [dialog()];
  const alarm = open("in-dialog");
  const words = () => put.map((x) => x.textContent);
  vi.advanceTimersByTime(300);
  // The region first, then its words: ones that come with it aren't read out.
  expect(words()).toEqual([""]);
  vi.advanceTimersByTime(200);
  expect(words()[0]).toContain("Tornado Warning");
  expect(alarm.textContent).toBe("");
  vi.advanceTimersByTime(20_000);
  expect(put[0]!.isConnected).toBe(false);
  // The practice isn't told of a real one: it would pass for a part of it.
  // And the notice that takes its place says all of it itself.
  for (const marked of ["data-practice", "data-real-warning"]) {
    dialogs = [dialog(marked)];
    regions.length = 0;
    const own = open(`in ${marked}`);
    vi.advanceTimersByTime(600);
    expect(own.textContent).toContain("Tornado Warning");
    expect(put).toHaveLength(1);
  }
});
