import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { barePage } from "@/hooks/test-page";
import { hazardColor } from "@/lib/alerts";
import type { WeatherAlert } from "@/lib/api/types";
import { DEFAULT_LOCATION, DEFAULT_RADAR } from "@/store/app-store";
import * as allWarnings from "./all-warnings";
import type { RadarData } from "./use-radar-data";
import { allWarningsCode, WarningsTab } from "./warnings-tab";

/**
 * Radar's warnings under a finger: nothing that can be tapped moves from the press to its click, and still no new
 * warning waits for long, however often somebody taps or scrolls. Elements without a layout: that rows keep their place
 * in pixels when the words above them change is only seen in a browser, here that the words' box is held at its height.
 */
const START = Date.parse("2026-12-28T12:00:00Z");
const HIGH = 96;
const iso = (min: number) => new Date(START + min * 60_000).toISOString();
const alert = (event: string, areaDesc: string, lat: number, lon: number, rank: number) =>
  ({ id: event + lat, event, headline: null, severity: "Severe", urgency: "Immediate", certainty: "Likely", sent: iso(-5), effective: iso(-5), expires: iso(300), ends: iso(300), areaDesc, sender: "NWS", description: "", instruction: null, hazards: {}, tags: [], color: hazardColor(event), rank, motion: null, category: "warning", geometry: { type: "Polygon", coordinates: [[[lon - 0.3, lat - 0.3], [lon + 0.3, lat - 0.3], [lon + 0.3, lat + 0.3], [lon - 0.3, lat + 0.3], [lon - 0.3, lat - 0.3]]] } }) as unknown as WeatherAlert;
const tornado = alert("Tornado Warning", "Cleveland, OK", 35.2, -97.4, 90);
const storm = alert("Severe Thunderstorm Warning", "Yazoo, MS", 33, -90, 65);
const wind = [alert("High Wind Warning", "", 37.5, -78.5, 36), alert("High Wind Warning", "", 42.8, -75.5, 36)];

/** What Radar has with these warnings of the storms' list and of the hazard map's. */
function data(storms: WeatherAlert[], listed: WeatherAlert[], view: object): RadarData {
  const answer = { alerts: listed, updated: "", failed: [] };
  return {
    radar: { ...DEFAULT_RADAR, warningsScope: "all", ...view }, setRadar: () => {}, now: Date.now(), warningZone: "America/New_York", archived: false, radiusKm: 160, placeName: "Pierre, SD", loc: DEFAULT_LOCATION,
    alerts: {
      national: { data: { alerts: storms, updated: "" }, isLoading: false }, warnings: storms, holding: storms, noOutline: [], lacking: false, listed, isOver: () => false, canada: null, reportsFor: () => ({ reports: [] }), warningsLoading: false, warningsFailed: false, nationalFailed: false, hazardsFailed: false, allAsked: true, error: null,
      ranked: storms.map((a) => ({ alert: a, distanceKm: 50, inside: false })),
      list: { data: { ...answer, answers: [answer] }, sources: [{ data: answer, dataUpdatedAt: Date.now(), error: null, errorUpdateCount: 0, fetchStatus: "idle" }] },
    },
  } as unknown as RadarData;
}

type Props = { onClick?: () => void; onPointerDown?: (e: object) => void };
interface Drawn { nodeName: string; nodeValue?: string; textContent: string; style: { cssText?: string }; kids: Drawn[]; marks: Record<string, unknown> }
let client: QueryClient;
let at: Drawn;
let root: ReturnType<typeof createRoot>;
let win: EventTarget;
let picked: string[];
const props = (el: Drawn) => Object.entries(el).find(([k]) => k.startsWith("__reactProps$"))?.[1] as Props;
const inside = (el: Drawn): Drawn[] => el.kids.flatMap((kid) => [kid, ...inside(kid)]);
const read = (el: Drawn): string => el.nodeValue ?? (el.textContent || el.kids.map(read).join(""));
/** The squares and rows, by their words. */
const rows = () => inside(at).filter((el) => el.nodeName === "li").flatMap(inside).filter((el) => el.nodeName === "button");
const row = (name: string) => rows().find((el) => read(el).includes(name));
const names = () => rows().map((el) => /^\D+?Warning/.exec(read(el))?.[0] ?? read(el));
const boxes = () => inside(at).filter((el) => "data-words" in el.marks);
/** What stands above them: the switches with the number, and the sentence. */
const above = () => read(boxes()[0]!);

beforeEach(() => {
  vi.useFakeTimers({ now: START, toFake: ["setTimeout", "clearTimeout", "Date"] });
  const page = barePage() as unknown as Drawn;
  win = new EventTarget();
  const grow = (el: Drawn) => {
    const leave = (kid: Drawn) => void (el.kids = el.kids.filter((k) => k !== kid));
    const add = (kid: Drawn, before?: Drawn) => (leave(kid), el.kids.splice(before ? el.kids.indexOf(before) : el.kids.length, 0, kid));
    return Object.assign(el, { kids: [], marks: {}, offsetHeight: HIGH, appendChild: (kid: Drawn) => add(kid), insertBefore: add, removeChild: leave, setAttribute: (k: string, v: unknown) => void (el.marks[k] = v), removeAttribute: (k: string) => void delete el.marks[k], querySelectorAll: () => inside(el).filter((kid) => "data-words" in kid.marks) });
  };
  const make = document.createElement.bind(document) as unknown as (name: string) => Drawn;
  Object.assign(document, { createElement: (name: string) => grow(make(name)), createElementNS: (_: string, name: string) => grow(make(name)), createTextNode: (text: string) => Object.assign(grow(make("#text")), { nodeValue: text }) });
  vi.stubGlobal("addEventListener", win.addEventListener.bind(win));
  // (Node's own takes a bare `true` for no capture.)
  vi.stubGlobal("removeEventListener", (name: string, hears: EventListener, capture: boolean) => win.removeEventListener(name, hears, { capture }));
  at = grow(page);
  root = createRoot(at as unknown as Element);
  client = new QueryClient();
  client.setQueryData(allWarningsCode.queryKey, allWarnings);
  picked = [];
});
afterEach(async () => {
  await act(async () => root.unmount());
  client.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const show = (storms: WeatherAlert[], listed: WeatherAlert[] = wind, view: object = {}) =>
  act(async () => root.render(createElement(QueryClientProvider, { client }, createElement(WarningsTab, { data: data(storms, listed, view), selectedId: null, onFocus: (a: WeatherAlert) => void picked.push(a.id) }))));
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
/** On a square or a row. */
const press = () => act(async () => props(inside(at).find((el) => props(el)?.onPointerDown)!).onPointerDown!({ target: { closest: () => ({}) } }));
const happens = (name: string) => act(async () => void win.dispatchEvent(new Event(name)));
/** The finger is lifted from this row. */
const click = async (el: Drawn) => {
  await act(async () => props(el).onClick!());
  await happens("click");
};
const taps = async () => {
  await press();
  await wait(100);
  await click(rows()[0]!);
};
const scrolls = async () => {
  await press();
  await wait(80);
  await happens("pointercancel");
  await happens("scroll");
};

describe("a new tornado warning is there within two seconds, and the words tell of it at once", () => {
  // The gestures of a minute, each with how long until the next one.
  const minutes: [name: string, gesture: () => Promise<unknown>, every: number][] = [
    ["taps every second", taps, 1000],
    ["presses every second that no click ends", press, 1000],
    ["presses five times a second", press, 200],
    ["short scrolling touches every 1.2 s", scrolls, 1200],
    ["a finger left lying there", () => (vi.getMockedSystemTime()!.getTime() < START + 100 ? press() : Promise.resolve()), 1000],
  ];
  it.each(minutes)("%s", async (_, gesture, every) => {
    // It comes at any point between two of them.
    for (const comes of [5600, 20_050, 41_990]) {
      await show([]);
      await wait(3000);
      expect(above()).toContain("All US (2)No tornado, severe thunderstorm or flash flood warnings in the US right now.");
      const start = Date.now();
      let came = 0;
      let seen = 0;
      while (Date.now() - start < 60_000 && !seen) {
        const next = Date.now() + every;
        await gesture();
        while (Date.now() < next && !seen) {
          if (!came && Date.now() - start >= comes) {
            await show([tornado]);
            came = Date.now();
            expect(above()).toContain("All US (3)");
            expect(above()).not.toContain("No tornado");
            // Its own square says it, or the sentence until that is there.
            if (!row("Tornado Warning")) expect(above()).toMatch(/Tornado Warning: Cleveland, OK$/);
          }
          if (came && row("Tornado Warning")) seen = Date.now();
          else await wait(10);
        }
      }
      expect(seen - came, `at ${comes}`).toBeLessThanOrEqual(2100);
      expect(seen, `at ${comes}`).toBeGreaterThan(0);
    }
  });
});

describe("from the press to its click", () => {
  it("squares and rows keep their order, and the tap reaches the one that was pressed", async () => {
    await show([storm]);
    await act(async () => props(row("High Wind Warning")!).onClick!());
    const before = names();
    expect(before.slice(0, 2)).toEqual(["Severe Thunderstorm Warning", "High Wind Warning"]);
    const area = rows()[2]!;
    await press();
    await show([tornado, storm], [alert("Blizzard Warning", "", 44, -100, 58), ...wind]);
    expect(names()).toEqual(before);
    expect(above()).toContain("All US (5)");
    await click(area);
    expect(picked).toEqual([wind[0]!.id]);
    expect(names().slice(0, 4)).toEqual(["Tornado Warning", "Severe Thunderstorm Warning", "Blizzard Warning", "High Wind Warning"]);
  });
  it("so does the plain list", async () => {
    await show([storm], [], { warningsView: "list" });
    await press();
    await show([tornado, storm], [], { warningsView: "list" });
    expect(names()).toEqual(["Severe Thunderstorm Warning"]);
    await click(rows()[0]!);
    expect(picked).toEqual([storm.id]);
    expect(names()).toEqual(["Tornado Warning", "Severe Thunderstorm Warning"]);
  });
  it("the words above have the room they had, and only so long", async () => {
    await show([]);
    expect(boxes()).toHaveLength(2);
    await press();
    expect(boxes().map((el) => el.style.cssText)).toEqual(boxes().map(() => `height:${HIGH}px;overflow:hidden`));
    await click(rows()[0]!);
    expect(boxes().map((el) => el.style.cssText)).toEqual(["", ""]);
  });
  it("another kind's warning, a tsunami's, takes nothing back: there's still no tornado", async () => {
    await show([]);
    await press();
    await show([], [alert("Tsunami Warning", "", 41.4, -120.2, 88), ...wind]);
    expect(above()).toContain("All US (3)No tornado");
    expect(row("Tsunami Warning")).toBeUndefined();
    await wait(2000);
    expect(row("Tsunami Warning")).toBeDefined();
  });
});
