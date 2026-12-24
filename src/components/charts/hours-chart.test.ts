import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { barePage } from "@/hooks/test-page";
import type { Forecast } from "@/lib/api/open-meteo";
import { HoursChart } from "./hours-chart";

vi.mock("../daily/sky-icon", () => ({ SkyIcon: () => null }));

const H = 3600;
const START = Date.parse("2026-12-24T06:00:00Z") / 1000;
const at = (hour: number) => (START + hour * H) * 1000;
/** `from`: hours before midnight the series begins, as sources differ in it. */
function forecast(from = 0): Forecast {
  const time = Array.from({ length: 96 + from }, (_, i) => START + (i - from) * H);
  const all = (v: number) => time.map(() => v);
  return {
    timezone: "America/Chicago", utcOffsetSeconds: -21_600, fetchedAt: at(12), current: { time: START + 12 * H }, lat: 35, lon: -97,
    hourly: { time, temp: all(12), feelsLike: all(12), precipProb: all(0), precip: all(0), snowfall: all(0), code: all(1), isDay: all(1), wind10: all(5), gust10: all(9), dir10: all(180) },
    daily: { time: [0, 1, 2, 3].map((d) => START + d * 24 * H), precipProbMax: [0, 0, 0, 0], code: [1, 1, 1, 1] },
  } as unknown as Forecast;
}

type Props = Record<string, unknown> & { onClick(): void; onFocus(): void; "aria-expanded": boolean };
interface Made { nodeName: string; focus: () => void; isConnected?: boolean }
const props = (el: object) => (el as Record<string, unknown>)[Object.keys(el).find((k) => k.startsWith("__reactProps"))!] as Props;

let made: Made[] = [];
const scrolled = vi.fn();
beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => void vi.unstubAllGlobals());

async function open() {
  made = [];
  scrolled.mockClear();
  const page = barePage();
  const make = document.createElement.bind(document);
  const gone = new Set<object>();
  const focused: unknown[] = [];
  document.createElement = ((name: string) => {
    const el = make(name) as unknown as Record<string, unknown>;
    el.parentElement = { scrollIntoView: scrolled };
    el.focus = () => void focused.push(el);
    el.contains = (x: unknown) => x != null && !gone.has(x as object);
    el.removeChild = (x: object) => (gone.add(x), x);
    // The first hour there is, as the page would find it.
    el.querySelector = () => hours()[0]?.el ?? null;
    made.push(el as unknown as Made);
    return el;
  }) as unknown as typeof document.createElement;
  (document as unknown as Record<string, unknown>).createElementNS = (_: string, name: string) => document.createElement(name);
  const root = createRoot(page);
  let last: React.ComponentProps<typeof HoursChart> = { f: forecast(), now: at(12.5), look: "band", heading: null };
  const draw = async (o: Partial<typeof last> = {}) => {
    last = { ...last, ...o };
    await act(async () => root.render(createElement(HoursChart, last)));
    await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
  };
  const hours = () => made.filter((m) => m.nodeName === "button" && !gone.has(m) && "aria-expanded" in (props(m) ?? {}) && last.f.hourly.time.length > 0).map((el) => ({ el, p: props(el) })).filter(({ el }) => alive(el));
  /** Rows that were taken away take their button along. */
  const alive = (el: object) => {
    let fiber = (el as Record<string, unknown>)[Object.keys(el).find((k) => k.startsWith("__reactFiber"))!] as { return?: unknown; stateNode?: object } | null | undefined;
    while (fiber) {
      if (fiber.stateNode && gone.has(fiber.stateNode)) return false;
      fiber = fiber.return as typeof fiber;
    }
    return true;
  };
  const list = () => props(made.find((m) => m.nodeName === "ol")!) as unknown as { onKeyDown(e: object): void };
  await draw();
  const shown = () => hours().findIndex(({ p }) => p["aria-expanded"]);
  const tap = async (k: number) => {
    await act(async () => hours()[k]!.p.onClick());
    await act(async () => void (await new Promise((r) => setTimeout(r, 20))));
  };
  return { draw, hours, shown, tap, list, focused, close: () => act(async () => root.unmount()) };
}

it("an open hour closes when a warning takes the lead, and can be opened again under it", async () => {
  const c = await open();
  await c.tap(3);
  expect(c.shown()).toBe(3);
  await c.draw({ stern: true });
  expect(c.shown()).toBe(-1);
  await c.tap(3);
  expect(c.shown()).toBe(3);
  // The warning goes: what's open stays.
  await c.draw({ stern: false });
  expect(c.shown()).toBe(3);
  await c.close();
});

it("closes with a second tap, and with Escape", async () => {
  const c = await open();
  await c.tap(3);
  await c.tap(3);
  expect(c.shown()).toBe(-1);
  await c.tap(4);
  await act(async () => c.list().onKeyDown({ key: "Escape", target: { closest: () => null }, preventDefault() {} }));
  expect(c.shown()).toBe(-1);
  await c.close();
});

it("the page scrolls for a tap only: not for another source's hours, a new hour or a minute", async () => {
  const c = await open();
  await c.tap(0);
  expect(scrolled).toHaveBeenCalledTimes(1);
  await c.draw({ f: forecast(24) });
  expect(c.shown()).toBe(0);
  await c.draw({ now: at(12.9) });
  await c.draw({ now: at(13.01) });
  expect(scrolled).toHaveBeenCalledTimes(1);
  await c.tap(2);
  expect(scrolled).toHaveBeenCalledTimes(2);
  await c.close();
});

it("words that come long after the tap don't move the page: somebody may be back at a warning on top", async () => {
  const c = await open();
  const late = performance.now() - 5000;
  await act(async () => {
    vi.spyOn(performance, "now").mockReturnValueOnce(late);
    c.hours()[1]!.p.onClick();
  });
  await act(async () => void (await new Promise((r) => setTimeout(r, 20))));
  expect(c.shown()).toBe(1);
  expect(scrolled).not.toHaveBeenCalled();
  await c.close();
  vi.restoreAllMocks();
});

it("at the full hour the open Now goes on with the new one, and the keyboard with it; another hour stays the same hour", async () => {
  const c = await open();
  await act(async () => c.hours()[0]!.p.onFocus());
  await c.tap(0);
  await c.draw({ now: at(13.01) });
  expect(c.shown()).toBe(0);
  expect(c.focused).toHaveLength(1);
  await c.tap(4);
  await c.draw({ now: at(14.01) });
  expect(c.shown()).toBe(3);
  await c.close();
});
