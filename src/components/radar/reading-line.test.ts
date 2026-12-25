import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PageMode } from "@/hooks/poll-as";
import { qk } from "@/hooks/queries";
import { barePage } from "@/hooks/test-page";
import { useOpening } from "@/hooks/use-opening";
import type { WeatherAlert } from "@/lib/api/types";
import { DEFAULT_LOCATION, useAppStore } from "@/store/app-store";
// Loaded with the first look otherwise.
import "./radar-reading";
import { RadarReading, ReadingLine } from "./reading-line";

const RAIN = "Light rain here now.";
vi.mock("@/hooks/use-radar-reading", () => ({ useRadarReading: () => SAID }));
vi.mock("./loop-context", () => ({ useLoop: () => ({ loop: {} }) }));
const SAID = { text: RAIN, meaning: RAIN, weather: "rain" };

const NOW = Date.parse("2026-12-24T20:00:00Z");
const tornado = {
  id: "w", event: "Tornado Warning", headline: null, severity: "Extreme", urgency: "Immediate", certainty: "Observed", sent: "2026-12-24T19:50:00Z", effective: "2026-12-24T19:50:00Z", expires: "2026-12-24T20:30:00Z", ends: "2026-12-24T20:30:00Z",
  areaDesc: "", sender: "NWS", description: "", instruction: null, hazards: {}, tags: [], color: "#f00", rank: 120, motion: null, geometry: null,
} as WeatherAlert;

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
async function says(source: "default" | "search", { alerts = [] as WeatherAlert[] } = {}) {
  const page = barePage();
  Object.assign(document, { visibilityState: "visible" });
  const told: string[] = [];
  const made = document.createElement.bind(document);
  document.createElement = ((name: string) => Object.defineProperty(made(name), "textContent", { set: (text: string) => void (text && told.push(`${name}: ${text}`)), get: () => "" })) as typeof document.createElement;
  useAppStore.setState({ hydrated: false, location: { ...DEFAULT_LOCATION, source } });
  const client = new QueryClient();
  client.setQueryData(qk.localAlerts(DEFAULT_LOCATION), { alerts, updated: "" });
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
