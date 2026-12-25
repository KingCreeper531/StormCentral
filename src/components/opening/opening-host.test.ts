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
vi.mock("react", async (real) => ({
  ...(await real<typeof import("react")>()),
  useEffect: (run: () => void) => void run(),
  useRef: (init: unknown) => {
    const ref = { current: init === null ? { textContent: "" } : init };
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
  vi.stubGlobal("document", {
    get visibilityState() {
      return visibility;
    },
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

it("says in the quiet region, for a while, that a warning lasts longer", () => {
  visibility = "visible";
  open("c");
  vi.advanceTimersByTime(400);
  regions.length = 0;
  const alarm = open("d", { until: 60, updates: ["c"] });
  vi.advanceTimersByTime(400);
  const [, , calm] = regions;
  expect(alarm.textContent).toBe("");
  expect(calm!.textContent).toMatch(/^Tornado Warning now until /);
  vi.advanceTimersByTime(20_000);
  expect(calm!.textContent).toBe("");
});
