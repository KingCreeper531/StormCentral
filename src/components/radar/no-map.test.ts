import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { barePage } from "@/hooks/test-page";
import { translator } from "@/lib/i18n/core";
import { loadWords } from "@/lib/i18n/words";
import { MoveButtons } from "../map/move-buttons";
import { Reading } from "./radar-reading";
import { ToolStrip, ZoomPair, type RadarTools } from "./tools";

const device = vi.hoisted(() => ({ draws: false }));
vi.mock("@/lib/map/can-draw", () => ({ useCanDraw: () => device.draws }));
vi.mock("@/hooks/use-radar-reading", () => ({ useRadarReading: () => null }));
vi.mock("./loop-context", () => ({ useLoop: () => ({ loop: {} }) }));
vi.mock("./reading-line", () => ({ setReading: () => {} }));

const SAYS = "This device can't draw the map. Forecasts and warnings still work.";

afterEach(() => {
  device.draws = false;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** The buttons that can't be pressed. */
const off = (...parts: Parameters<typeof renderToStaticMarkup>[0][]) =>
  parts.flatMap((part) => [...renderToStaticMarkup(part).matchAll(/<button([^>]*)>(.*?)<\/button>/g)].filter(([, has]) => / disabled=""/.test(has!)).map(([, has, inside]) => /aria-label="([^"]+)"/.exec(has!)?.[1] ?? inside!.replace(/<[^>]+>/g, "")));
const common = { map: null, early: null, onTouch: () => {} };

it("switches off what only works on a map where there can't be one, and nothing else", () => {
  const parts = () => off(createElement(ToolStrip, { ...common, line: null, tools: {} as RadarTools }), createElement(ZoomPair, common), createElement(MoveButtons, common));
  // The archive has a list of warnings, too.
  expect(parts()).toEqual(["Zoom in", "Zoom out", "3D", "Measure distance and bearing", "Draw on the map", "Export loop", "Zoom in", "Zoom out", "Move the map left", "Move the map up", "Move the map down", "Move the map right"]);
  // A map that is only on its way: nothing flickers. 3D waits for its map anyway.
  device.draws = true;
  expect(parts()).toEqual(["3D", "Export loop"]);
});

/** What a screen reader is told in the page's first minute. */
async function toldBy(warned: boolean) {
  vi.useFakeTimers();
  const page = barePage();
  const told: string[] = [];
  const made = document.createElement.bind(document);
  document.createElement = ((name: string) => Object.defineProperty(made(name), "textContent", { set: (text: string) => void (text && told.push(text)), get: () => "" })) as typeof document.createElement;
  const root = createRoot(page);
  await act(async () => root.render(createElement(Reading, { archived: false, warned, model: { opening: { storm: null }, tracks: [] } as never })));
  await act(async () => void (await vi.advanceTimersByTimeAsync(1000)));
  const early = told.length;
  await act(async () => void (await vi.advanceTimersByTimeAsync(60_000)));
  await act(async () => root.unmount());
  return { early, told };
}

it("tells once that there's no map, after what comes first, also under a warning", async () => {
  expect(await toldBy(false)).toEqual({ early: 0, told: [SAYS] });
  expect(await toldBy(true)).toEqual({ early: 0, told: [SAYS] });
  device.draws = true;
  expect((await toldBy(false)).told).toEqual([]);
});

it("says it in Spanish", async () => {
  await loadWords("es");
  expect(translator("es")(SAYS)).toMatch(/^Este dispositivo no puede dibujar el mapa\./);
});
