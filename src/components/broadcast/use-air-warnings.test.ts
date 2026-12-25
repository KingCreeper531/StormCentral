import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, createElement, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { barePage } from "@/hooks/test-page";
import type { WeatherAlert } from "@/lib/api/types";
import { lookAtClock } from "@/lib/device-clock";
import { loadOutline } from "@/lib/us-outline";
import { DEFAULT_LOCATION, useAppStore } from "@/store/app-store";
import { useAirWarnings, type AirWarnings } from "./use-air-warnings";

vi.mock("@/lib/api/http", async (real) => ({ ...(await real<object>()), getJson: () => new Promise(() => {}) }));

const MIN = 60_000;
const NOW = Date.UTC(2026, 11, 24, 18);
const windsor = {
  id: "eccc-ON-t", source: "eccc", category: "warning", event: "Tornado Warning", severity: "Extreme", sent: "2026-12-24T17:00:00Z", effective: "2026-12-24T17:00:00Z", expires: "2026-12-24T20:00:00Z", ends: "2026-12-24T20:00:00Z",
  areaDesc: "Windsor", description: "", hazards: {}, tags: [], color: "#dc2626", rank: 120, geometry: { type: "Polygon", coordinates: [[[-83, 42], [-83, 42.3], [-82.6, 42.3], [-82.6, 42], [-83, 42]]] },
} as unknown as WeatherAlert;

it("beside a U.S. place, a warning of Canada's is only given while its list is new, however often our server answers", async () => {
  await loadOutline();
  vi.useFakeTimers({ now: NOW });
  lookAtClock();
  const page = barePage();
  useAppStore.setState({ hydrated: true, location: { ...DEFAULT_LOCATION, name: "Detroit", lat: 42.36, lon: -83.07, source: "search" as const } });
  const client = new QueryClient();
  const root = createRoot(page);
  const seen: { air?: AirWarnings } = {};
  function Page() {
    const air = useAirWarnings();
    useEffect(() => void (seen.air = air));
    return null;
  }
  const after = async (min: number, kept: boolean) => {
    const at = NOW - min * MIN;
    client.setQueryData(["hazards", "eccc"], { alerts: [windsor], updated: "", failed: kept ? ["eccc"] : [], ...(kept && { kept: { eccc: at } }) }, { updatedAt: kept ? NOW : at });
    await act(async () => root.render(createElement(QueryClientProvider, { client }, createElement(Page))));
    return seen.air!.across!.map((a) => a.id);
  };
  expect(await after(0, false)).toEqual(["eccc-ON-t"]);
  expect(await after(5, true)).toEqual(["eccc-ON-t"]);
  expect(await after(25, true)).toEqual([]);
  expect(await after(25, false)).toEqual([]);
  expect(await after(0, false)).toEqual(["eccc-ON-t"]);
  await act(async () => root.unmount());
  client.clear();
  useAppStore.setState({ hydrated: false, location: DEFAULT_LOCATION });
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
