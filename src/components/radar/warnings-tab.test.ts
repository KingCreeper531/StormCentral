import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { qk } from "@/hooks/queries";
import type { WeatherAlert } from "@/lib/api/types";
import { setTimePrefs } from "@/lib/clock";
import { DEFAULT_LOCATION, useAppStore } from "@/store/app-store";
import { useRadarData } from "./use-radar-data";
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
  const Page = () => createElement(WarningsTab, { data: useRadarData({ map: null, chasersOpen: false }), selectedId: null, onFocus: () => {} });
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

describe("Radar's list near the border", () => {
  const now = Date.parse("2026-12-24T05:10:00Z");
  afterEach(() => {
    vi.useRealTimers();
    Object.assign(useAppStore.getInitialState(), { location: DEFAULT_LOCATION });
  });

  const statement = (lat: number, lon: number): WeatherAlert => ({ ...warning, id: "ca", source: "eccc", event: "Special Weather Statement", severity: "Minor", rank: 5, sent: "2026-12-24T01:00:00Z", expires: "2026-12-24T18:00:00Z", ends: "2026-12-25T06:00:00Z", areaDesc: "Metro", geometry: { type: "Polygon", coordinates: [box(lat, lon)] } });
  /** `canada`: Environment Canada's list; "failed" when it couldn't be had. */
  function near(at: { lat: number; lon: number }, canada: WeatherAlert[] | "failed", view: "list" | "squares", covered: boolean) {
    vi.useFakeTimers({ now, toFake: ["Date"] });
    const store = useAppStore.getInitialState();
    store.location = { ...at, name: "Here", source: "search" };
    store.radar = { ...store.radar, warningsView: view };
    const client = new QueryClient();
    const updated = new Date(now).toISOString();
    client.setQueryData(qk.localAlerts(store.location), { alerts: [], updated, covered });
    client.setQueryData(qk.nationalAlerts, { alerts: [], updated });
    client.setQueryData(["hazards", "eccc"], canada === "failed" ? { alerts: [], updated, failed: ["eccc"] } : { alerts: canada, updated, failed: [] });
    const Page = () => createElement(WarningsTab, { data: useRadarData({ map: null, chasersOpen: false }), selectedId: null, onFocus: () => {} });
    return renderToString(createElement(QueryClientProvider, { client }, createElement(Page)));
  }
  const TORONTO = { lat: 43.7, lon: -79.4 };
  const BUFFALO = { lat: 42.89, lon: -78.88 };
  const none = /No storm warnings within/;
  const noneUs = /No US storm warnings within/;

  for (const view of ["list", "squares"] as const) {
    for (const [name, at, covered] of [["Toronto", TORONTO, false], ["Buffalo", BUFFALO, true]] as const) {
      it(`${view}: ${name} hears of a mild Canadian alert, and "none" only when Canada's list is here`, () => {
        const over = near(at, [statement(at.lat, at.lon)], view, covered);
        expect(over).toContain("Special Weather Statement");
        expect(over).not.toMatch(none);
        // Beside the place, not over it.
        expect(near(at, [statement(43.3, -80.3)], view, covered)).toContain("Special Weather Statement");
        expect(near(at, [], view, covered)).toMatch(none);
        const failed = near(at, "failed", view, covered);
        expect(failed).toMatch(noneUs);
        expect(failed).not.toMatch(none);
      });
    }
    it(`${view}: across from or in Mexico it only ever speaks for the US`, () => {
      for (const [lat, lon, covered] of [[32.52, -117.03, false], [31.69, -106.42, false], [25.87, -97.5, false], [32.72, -117.16, true]] as const) {
        const said = near({ lat, lon }, [], view, covered);
        expect(said).toMatch(noneUs);
        expect(said).not.toMatch(none);
      }
    });
  }
});
