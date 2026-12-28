import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToStaticMarkup, renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { qk } from "@/hooks/queries";
import type { WeatherAlert } from "@/lib/api/types";
import { setTimePrefs } from "@/lib/clock";
import { setClock } from "@/lib/feeds/true-time";
import { DEFAULT_LOCATION, useAppStore } from "@/store/app-store";
import { useRadarData, type RadarData } from "./use-radar-data";
import { WarningsTab } from "./warnings-tab";

/** Wednesday 19 April 2023, 7:35 PM in Norman. */
const NOW = Date.parse("2023-04-20T00:35:00Z");
const box = (lat: number, lon: number) => [[lon - 0.3, lat - 0.3], [lon + 0.3, lat - 0.3], [lon + 0.3, lat + 0.3], [lon - 0.3, lat + 0.3], [lon - 0.3, lat - 0.3]];
/** Where it lies alone doesn't tell its zone (lib/zone-by-place). */
const PIERRE = { ...DEFAULT_LOCATION, lat: 44.37, lon: -100.35, name: "Pierre, SD" };
const warning: WeatherAlert = {
  id: "w", event: "Tornado Warning", headline: null, severity: "Extreme", urgency: "Immediate", certainty: "Observed", sent: "2023-04-19T19:21:00-05:00", effective: "2023-04-19T19:21:00-05:00",
  expires: "2023-04-19T20:00:00-05:00", ends: "2023-04-19T20:00:00-05:00", areaDesc: "Cleveland, OK", sender: "NWS Norman OK", description: "", instruction: null, hazards: {}, tags: [], color: "#f00", rank: 120, motion: null,
  geometry: { type: "Polygon", coordinates: [box(PIERRE.lat, PIERRE.lon)] },
};

/** What the list on Radar says, on a device in New York, before the forecast has loaded unless its zone is given. */
function list(source: "gps" | "search", forecast?: string, place = PIERRE) {
  vi.stubEnv("TZ", "America/New_York");
  setTimePrefs({ clock: "24" });
  setTimePrefs({ clock: "auto" });
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  const store = useAppStore.getInitialState();
  store.location = { ...place, source };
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
    expect(list("gps", undefined, { ...PIERRE, lon: -99.9 })).toContain("Until 8:00 PM CDT");
    expect(list("gps", "America/Chicago")).toContain("Until 8:00 PM CDT");
  });
});

/** What the tab says with these lists, the nearby ones or the whole country's, as squares or as a list. */
function said(alerts: { national: object; warningsLoading?: boolean; warningsFailed?: boolean; partial?: boolean; lacking?: boolean; noOutline?: object[] }, view: object) {
  const data = {
    alerts: { warnings: [], noOutline: [], ranked: [], reportsFor: () => ({ reports: [] }), warningsLoading: false, warningsFailed: false, nationalFailed: false, hazardsFailed: false, error: null, ...alerts },
    radar: { warningsView: "squares", warningsScope: "nearby", ...view },
    setRadar: () => {}, now: Date.UTC(2026, 11, 24), warningZone: "America/Chicago", archived: false, radiusKm: 400, placeName: "Norman",
  } as unknown as RadarData;
  return renderToStaticMarkup(createElement(WarningsTab, { data, selectedId: null, onFocus: () => {} }));
}

describe("the Warnings tab with nothing to list", () => {
  const views = [{}, { warningsScope: "all" }, { warningsView: "list" }];

  it("says the warnings are loading until they're here, however long that takes, and never that there are none", () => {
    for (const view of views) {
      const text = said({ national: { data: undefined, isLoading: true }, warningsLoading: true }, view);
      expect(text, JSON.stringify(view)).toContain("Loading NWS warnings");
      expect(text, JSON.stringify(view)).not.toMatch(/No (active |US |storm )*warnings/);
    }
  });

  it("says what's missing instead of none while only the storm warnings could be had", () => {
    for (const view of [{}, { warningsView: "list" }]) {
      const text = said({ national: { data: { alerts: [] }, isLoading: false }, partial: true }, view);
      expect(text).toContain("Watches and county-wide alerts couldn&#x27;t be loaded.");
      expect(text).not.toMatch(/No (active )?(US )?warnings/);
    }
  });

  it("never says none, and that the map may be missing some, with a message nobody can read or a storm's warning without its outline", () => {
    for (const view of views) {
      const text = said({ national: { data: { alerts: [] }, isLoading: false }, lacking: true }, view);
      expect(text, JSON.stringify(view)).toContain("The map may be missing some warnings.");
      expect(text, JSON.stringify(view)).not.toMatch(/No (active |US |storm )*warnings/);
    }
    // In the country's list by its counties, and counted.
    const all = said({ national: { data: { alerts: [] }, isLoading: false }, lacking: true, noOutline: [{ ...warning, id: "bare", geometry: null }] }, { warningsScope: "all" });
    expect(all).toContain("no outline");
    expect(all).toContain("All US (1)");
    expect(all).toContain("The map may be missing some warnings.");
    // Said once when another list couldn't be loaded either.
    const both = said({ national: { data: { alerts: [] }, isLoading: false }, lacking: true, hazardsFailed: true, noOutline: [{ ...warning, id: "bare", geometry: null }] } as never, { warningsScope: "all" });
    expect(both).toContain("the map may be missing them");
    expect(both).not.toContain("The map may be missing some warnings.");
  });

  it("near Canada has both countries' storms under \"all\", counted, and says none of both only by both lists", () => {
    const both = (canada: object | null) => said({ national: { data: { alerts: [] }, isLoading: false }, ...(canada && { canada }) } as never, { warningsScope: "all" });
    const storms = [{ ...warning, id: "ca", source: "eccc", areaDesc: "Toronto" }];
    expect(both({ storms, known: true })).toContain("US and Canada (1)");
    expect(both({ storms, known: true })).toContain("from the US side only");
    expect(both({ storms: [], known: true })).toContain("No storm warnings in the US or Canada");
    expect(both({ storms: [], known: false })).not.toContain("or Canada");
    expect(both(null)).toContain("All US (0)");
  });

  it("says there are none once it knows", () => {
    for (const view of views) {
      const text = said({ national: { data: { alerts: [] }, isLoading: false } }, view);
      expect(text, JSON.stringify(view)).toMatch(/No (US )?storm warnings/);
      expect(text, JSON.stringify(view)).not.toContain("Loading");
    }
  });
});

describe("Radar's list near the border", () => {
  const now = Date.parse("2026-12-24T05:10:00Z");
  afterEach(() => {
    vi.useRealTimers();
    setClock(0, false);
    Object.assign(useAppStore.getInitialState(), { location: DEFAULT_LOCATION });
  });

  const statement = (lat: number, lon: number): WeatherAlert => ({ ...warning, id: "ca", source: "eccc", event: "Special Weather Statement", severity: "Minor", rank: 5, sent: "2026-12-24T01:00:00Z", expires: "2026-12-24T18:00:00Z", ends: "2026-12-25T06:00:00Z", areaDesc: "Metro", geometry: { type: "Polygon", coordinates: [box(lat, lon)] } });
  /** `canada`: Environment Canada's list; "failed" when it couldn't be had. */
  function near(at: { lat: number; lon: number }, canada: WeatherAlert[] | "failed", view: "list" | "squares", covered: boolean, unsure = false) {
    vi.useFakeTimers({ now, toFake: ["Date"] });
    const store = useAppStore.getInitialState();
    store.location = { ...at, name: "Here", source: "search" };
    store.radar = { ...store.radar, warningsView: view };
    const client = new QueryClient();
    const updated = new Date(now).toISOString();
    client.setQueryData(qk.localAlerts(store.location), { alerts: [], updated, covered });
    client.setQueryData(qk.nationalAlerts, { alerts: [], updated });
    client.setQueryData(["hazards", "eccc"], canada === "failed" ? { alerts: [], updated, failed: ["eccc"] } : { alerts: canada, updated, failed: [], ...(unsure && { unsure: true }) });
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
        // One on Canada's list that nobody can read: said beside another, and never "none".
        expect(over).not.toContain("may be missing some");
        expect(near(at, [statement(at.lat, at.lon)], view, covered, true)).toContain("The map may be missing some warnings.");
        const alone = near(at, [], view, covered, true);
        expect(alone).toContain("The map may be missing some warnings.");
        expect(alone).not.toMatch(/No (US )?storm warnings/);
      });
    }
    it(`${view}: a phone whose clock is wrong still counts Canada's list as new`, () => {
      for (const hours of [2, -2]) {
        setClock(hours * 3_600_000, true);
        expect(near(TORONTO, [], view, false), `${hours} h`).toMatch(none);
      }
    });
    it(`${view}: in Bermuda and Berlin, and on both sides of Mexico's border, it only ever speaks for the US`, () => {
      for (const [lat, lon, covered] of [[32.3, -64.78, false], [52.52, 13.4, false], [32.52, -117.03, false], [31.69, -106.42, false], [25.87, -97.5, false], [32.72, -117.16, true]] as const) {
        const said = near({ lat, lon }, [], view, covered);
        expect(said).toMatch(noneUs);
        expect(said).not.toMatch(none);
      }
    });
  }
});
