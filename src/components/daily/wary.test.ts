import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { qk } from "@/hooks/queries";
import { useOpening, type OpeningModel } from "@/hooks/use-opening";
import type { WeatherAlert } from "@/lib/api/types";
import { setClock } from "@/lib/feeds/true-time";
import { DEFAULT_LOCATION, useAppStore } from "@/store/app-store";
import { wary } from "./stage";

const NOW = Date.parse("2026-12-24T20:00:00Z");
const TORONTO = { ...DEFAULT_LOCATION, name: "Toronto", lat: 43.65, lon: -79.38 };
const alert = (event: string, o: Partial<WeatherAlert> = {}): WeatherAlert => ({
  id: event, event, headline: null, severity: "Moderate", urgency: "Expected", certainty: "Likely", sent: "2026-12-24T18:00:00Z", effective: "2026-12-24T18:00:00Z", expires: "2026-12-25T06:00:00Z", ends: "2026-12-25T06:00:00Z",
  areaDesc: "", sender: "NWS", description: "", instruction: null, hazards: {}, tags: [], color: "#888", rank: 30, motion: null, geometry: null, ...o,
});
afterEach(() => {
  vi.useRealTimers();
  useAppStore.getInitialState().location = DEFAULT_LOCATION;
  setClock(0, false);
});

/** What the page makes of these answers about the place's warnings. */
function model(answer?: object, { at = DEFAULT_LOCATION, canada }: { at?: typeof DEFAULT_LOCATION; canada?: WeatherAlert[] } = {}): OpeningModel {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  setClock(0, true);
  useAppStore.getInitialState().location = at;
  const client = new QueryClient();
  if (answer) client.setQueryData(qk.localAlerts(at), { updated: new Date(NOW).toISOString(), ...answer });
  if (canada) client.setQueryData(["hazards", "eccc"], { alerts: canada, failed: [], updated: new Date(NOW).toISOString() });
  let m: OpeningModel | undefined;
  const Page = () => ((m = useOpening({ estimate: false })), null);
  renderToString(createElement(QueryClientProvider, { client }, createElement(Page)));
  return m!;
}

it("says how hard it rains only when the place's warnings are known, and none is about it", () => {
  expect(wary(model({ alerts: [] }))).toBe(false);
  expect(wary(model({ alerts: [alert("Heat Advisory")] }))).toBe(false);
  for (const event of ["Winter Storm Warning", "Flood Watch", "Special Weather Statement", "Freezing Rain Advisory", "Typhoon Watch"]) expect(wary(model({ alerts: [alert(event)] })), event).toBe(true);
});

it("no answer yet, or one with the storm warnings only, isn't no warning", () => {
  expect(wary(model())).toBe(true);
  expect(wary(model({ alerts: [], partial: true }))).toBe(true);
});

it("in Canada its own weather service's list counts", () => {
  const abroad = { alerts: [], covered: false };
  expect(wary(model(abroad, { at: TORONTO }))).toBe(true); // not here yet
  expect(wary(model(abroad, { at: TORONTO, canada: [] }))).toBe(false);
  const geometry = { type: "Polygon", coordinates: [[[-81, 42], [-77, 42], [-77, 45], [-81, 45], [-81, 42]]] } as WeatherAlert["geometry"];
  expect(wary(model(abroad, { at: TORONTO, canada: [alert("Freezing Rain Warning", { source: "eccc", geometry })] }))).toBe(true);
});
