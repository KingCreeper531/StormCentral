import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { qk } from "@/hooks/queries";
import type { Forecast } from "@/lib/api/open-meteo";
import type { WeatherAlert } from "@/lib/api/types";
import { DEFAULT_LOCATION } from "@/store/app-store";
import { RainfallPanel } from "./rainfall-panel";

const NOW = Date.parse("2026-12-24T18:14:00Z");
const flood = (event: string, ends: string): WeatherAlert => ({
  id: event, event, headline: null, severity: "Severe", urgency: "Immediate", certainty: "Likely", sent: "2026-12-24T17:00:00Z", effective: "2026-12-24T17:00:00Z", expires: ends, ends,
  areaDesc: "", sender: "NWS", description: "", instruction: null, hazards: {}, tags: [], color: "#8b0000", rank: 90, motion: null, geometry: null,
});

afterEach(() => void vi.useRealTimers());

it("a flood warning that has ended isn't in it any more, also while no newer list comes in", () => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  const client = new QueryClient();
  client.setQueryData(qk.localAlerts(DEFAULT_LOCATION), { alerts: [flood("Flash Flood Warning", "2026-12-24T18:10:00Z"), flood("Flood Watch", "2026-12-25T06:00:00Z")], updated: "" });
  const f = { timezone: "America/Chicago", hourly: { time: [], precip: [] }, daily: { time: [], precip: [], precipSum: [] } } as unknown as Forecast;
  const html = renderToString(createElement(QueryClientProvider, { client }, createElement(RainfallPanel, { f, now: NOW })));
  expect(html).toContain("Flood Watch");
  expect(html).not.toContain("Flash Flood Warning");
});
