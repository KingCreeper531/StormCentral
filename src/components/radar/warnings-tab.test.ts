import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToStaticMarkup, renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { qk } from "@/hooks/queries";
import type { WeatherAlert } from "@/lib/api/types";
import { setTimePrefs } from "@/lib/clock";
import { DEFAULT_LOCATION, useAppStore } from "@/store/app-store";
import { useRadarData, type RadarData } from "./use-radar-data";
import { WarningsTab } from "./warnings-tab";

/** Wednesday 19 April 2023, 7:35 PM in Norman. */
const NOW = Date.parse("2023-04-20T00:35:00Z");
const box = (lat: number, lon: number) => [[lon - 0.3, lat - 0.3], [lon + 0.3, lat - 0.3], [lon + 0.3, lat + 0.3], [lon - 0.3, lat + 0.3], [lon - 0.3, lat - 0.3]];
const warning: WeatherAlert = {
  id: "w", event: "Tornado Warning", headline: null, severity: "Extreme", urgency: "Immediate", certainty: "Observed", sent: "2023-04-19T19:21:00-05:00", effective: "2023-04-19T19:21:00-05:00",
  expires: "2023-04-19T20:00:00-05:00", ends: "2023-04-19T20:00:00-05:00", areaDesc: "Cleveland, OK", sender: "NWS Norman OK", description: "", instruction: null, hazards: {}, tags: [], color: "#f00", rank: 120, motion: null,
  geometry: { type: "Polygon", coordinates: [box(DEFAULT_LOCATION.lat, DEFAULT_LOCATION.lon)] },
};

/** What the list on Radar says, on a device in New York, before the forecast has loaded unless its zone is given. */
function list(source: "gps" | "search", forecast?: string) {
  vi.stubEnv("TZ", "America/New_York");
  setTimePrefs({ clock: "24" });
  setTimePrefs({ clock: "auto" });
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  const store = useAppStore.getInitialState();
  store.location = { ...DEFAULT_LOCATION, source };
  store.radar = { ...store.radar, warningsView: "list" };
  const client = new QueryClient();
  const answer = { alerts: [warning], updated: new Date(NOW).toISOString() };
  client.setQueryData(qk.localAlerts(store.location), answer);
  client.setQueryData(qk.nationalAlerts, answer);
  if (forecast) client.setQueryData(qk.forecast(store.location), { timezone: forecast });
  const Page = () => createElement(WarningsTab, { data: useRadarData({ map: null, chasersOpen: false }), uncovered: false, selectedId: null, onFocus: () => {} });
  return renderToString(createElement(QueryClientProvider, { client }, createElement(Page))).replace(/[\u202f\u00a0]/g, " ");
}

describe("Radar's list of warnings", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("has the times the warning on the page has, in the same zone", () => {
    expect(list("search")).toContain("Until 8:00 PM CDT");
    expect(list("gps")).toContain("Until 9:00 PM EDT");
    expect(list("gps", "America/Chicago")).toContain("Until 8:00 PM CDT");
  });
});

/** What the tab says with these lists, the nearby ones or the whole country's, as squares or as a list. */
function said(alerts: { national: object; warningsLoading?: boolean; warningsFailed?: boolean; partial?: boolean }, view: object) {
  const data = {
    alerts: { warnings: [], ranked: [], reportsFor: () => [], warningsLoading: false, warningsFailed: false, nationalFailed: false, hazardsFailed: false, error: null, ...alerts },
    radar: { warningsView: "squares", warningsScope: "nearby", ...view },
    setRadar: () => {}, now: Date.UTC(2026, 11, 24), warningZone: "America/Chicago", archived: false, radiusKm: 400, placeName: "Norman",
  } as unknown as RadarData;
  return renderToStaticMarkup(createElement(WarningsTab, { data, uncovered: false, selectedId: null, onFocus: () => {} }));
}

describe("the Warnings tab with nothing to list", () => {
  const views = [{}, { warningsScope: "all" }, { warningsView: "list" }];

  it("says the warnings are loading until they're here, however long that takes, and never that there are none", () => {
    for (const view of views) {
      const text = said({ national: { data: undefined, isLoading: true }, warningsLoading: true }, view);
      expect(text, JSON.stringify(view)).toContain("Loading NWS warnings");
      expect(text, JSON.stringify(view)).not.toMatch(/No (active )?(US )?warnings/);
    }
  });

  it("says what's missing instead of none while only the storm warnings could be had", () => {
    for (const view of [{}, { warningsView: "list" }]) {
      const text = said({ national: { data: { alerts: [] }, isLoading: false }, partial: true }, view);
      expect(text).toContain("Watches and county-wide alerts couldn&#x27;t be loaded.");
      expect(text).not.toMatch(/No (active )?(US )?warnings/);
    }
  });

  it("says there are none once it knows", () => {
    for (const view of views) {
      const text = said({ national: { data: { alerts: [] }, isLoading: false } }, view);
      expect(text, JSON.stringify(view)).toMatch(/No active warnings/);
      expect(text, JSON.stringify(view)).not.toContain("Loading");
    }
  });
});
