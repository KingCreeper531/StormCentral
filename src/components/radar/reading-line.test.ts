import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
// Radar has the sums for its own storm cells from there.
import "@/hooks/use-live-cells";
import { PageMode } from "@/hooks/poll-as";
import { qk } from "@/hooks/queries";
import { barePage } from "@/hooks/test-page";
import { useOpening } from "@/hooks/use-opening";
import type { WeatherAlert } from "@/lib/api/types";
import type { StormCell } from "@/lib/feeds/storm-cells";
import { destination } from "@/lib/geo";
import { DEFAULT_LOCATION, useAppStore } from "@/store/app-store";
// Loaded with the first look otherwise.
import "./radar-reading";
import { RadarReading, ReadingLine } from "./reading-line";

const RAIN = "Light rain here now.";
vi.mock("@/lib/map/can-draw", () => ({ useCanDraw: () => true }));
vi.mock("@/hooks/use-radar-reading", () => ({ useRadarReading: () => SAID }));
vi.mock("./loop-context", () => ({ useLoop: () => ({ loop: {} }) }));
const SAID = { text: RAIN, meaning: RAIN, weather: "rain" };

const NOW = Date.parse("2026-12-24T20:00:00Z");
const tornado = {
  id: "w", event: "Tornado Warning", headline: null, severity: "Extreme", urgency: "Immediate", certainty: "Observed", sent: "2026-12-24T19:50:00Z", effective: "2026-12-24T19:50:00Z", expires: "2026-12-24T20:30:00Z", ends: "2026-12-24T20:30:00Z",
  areaDesc: "", sender: "NWS", description: "", instruction: null, hazards: {}, tags: [], color: "#f00", rank: 120, motion: null, geometry: null,
} as WeatherAlert;

/** 20 miles west of the place, coming at 40 knots. */
const storm = { id: "a", radar: "TLX", stormId: "A1", ...destination(DEFAULT_LOCATION, 270, 32), time: "2026-12-24T19:58:00Z", maxHailIn: 1, severeHailProb: 60, maxDbz: 60, tvs: null, meso: null, motion: { fromDeg: 270, speedKt: 40 } } as StormCell;

beforeEach(() => void vi.useFakeTimers({ now: NOW }));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function Radar() {
  const model = useOpening();
  return [createElement(RadarReading, { key: 1, archived: false, model }), createElement(ReadingLine, { key: 2, model })];
}
/** What Radar draws and tells a screen reader of the picture, at the example's place or at somebody's own. */
async function says(source: "default" | "search", { alerts = [], cells = [] }: { alerts?: WeatherAlert[]; cells?: StormCell[] } = {}) {
  const page = barePage();
  Object.assign(document, { visibilityState: "visible" });
  const told: string[] = [];
  const made = document.createElement.bind(document);
  document.createElement = ((name: string) => Object.defineProperty(made(name), "textContent", { set: (text: string) => void (text && told.push(`${name}: ${text}`)), get: () => "" })) as typeof document.createElement;
  useAppStore.setState({ hydrated: false, location: { ...DEFAULT_LOCATION, source } });
  const client = new QueryClient();
  client.setQueryData(qk.localAlerts(DEFAULT_LOCATION), { alerts, updated: "" });
  client.setQueryData(qk.stormCells, { cells, updated: new Date(NOW).toISOString() });
  const root = createRoot(page);
  await act(async () => root.render(createElement(QueryClientProvider, { client }, createElement(PageMode, { value: "severe" }, createElement(Radar)))));
  await act(async () => void (await vi.advanceTimersByTimeAsync(5_000)));
  await act(async () => root.unmount());
  client.clear();
  return told;
}

it("says what the picture shows, but not beside a warning to act on: at the example's place either, where none leads", async () => {
  for (const source of ["search", "default"] as const) {
    expect(await says(source), source).toEqual([`p: ${RAIN}`, `div: ${RAIN}`]);
    expect(await says(source, { alerts: [tornado] }), source).toEqual([]);
  }
});

it("nor with a storm on its way: at the example's place, where its time isn't shown, a screen reader isn't told either", async () => {
  expect(await says("search", { cells: [storm] })).toEqual([`p: ${RAIN}`, `div: ${RAIN}`]);
  expect(await says("default", { cells: [storm] })).toEqual([]);
});

it("nor with a strong storm overhead, whatever the picture has there", async () => {
  expect(await says("search", { cells: [{ ...storm, ...DEFAULT_LOCATION, motion: null } as StormCell] })).toEqual([]);
});

it("nor with one that was on its way when its radar went silent", async () => {
  const stopped = { ...storm, time: new Date(NOW - 22 * 60_000).toISOString() } as StormCell;
  expect(await says("search", { cells: [stopped] })).toEqual([]);
  // Gone by, as far as another radar near the place can see.
  expect(await says("search", { cells: [stopped, { ...storm, id: "b", radar: "INX", ...destination(DEFAULT_LOCATION, 45, 150), motion: { fromDeg: 225, speedKt: 40 } } as StormCell] })).toEqual([`p: ${RAIN}`, `div: ${RAIN}`]);
});
