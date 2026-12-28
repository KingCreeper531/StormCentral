import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it } from "vitest";
import { loadOutline } from "@/lib/us-outline";
import { DEFAULT_RADAR, type RadarSettings } from "@/store/app-store";
import { RadarControls } from "./radar-controls";
import { warningsDrawn } from "./use-radar-data";

/** What the switches say they wait for. */
function notes(patch: Partial<RadarSettings>, onAir: boolean) {
  const controls = createElement(RadarControls, { settings: { ...DEFAULT_RADAR, ...patch }, onChange: () => {}, site: null, available: null, location: { lat: 40.2, lon: -100.8 }, archived: false, onAir });
  const html = renderToStaticMarkup(createElement(QueryClientProvider, { client: new QueryClient() }, controls));
  return [...html.matchAll(/Waiting for NWS warnings: ([^<]+)/g)].map((m) => m[1]);
}
const OFF = { showWarnings: false, showTracks: true, showSpotterWarnings: true };

describe("with NWS warnings switched off", () => {
  it("the radar keeps the spotters' warnings, and the storm tracks wait", () => {
    expect(warningsDrawn({ ...DEFAULT_RADAR, ...OFF }, false)).toBe(true);
    expect(notes(OFF, false)).toEqual(["the paths are drawn with them."]);
  });

  it("only the leading warning is on air: the spotters' wait, and its path is still drawn", () => {
    expect(warningsDrawn({ ...DEFAULT_RADAR, ...OFF }, true)).toBe(false);
    expect(notes(OFF, true)).toEqual(["on air, spotter warnings are drawn with them."]);
  });

  it("nothing waits for them once they're on", () => {
    for (const onAir of [true, false]) {
      expect(warningsDrawn(DEFAULT_RADAR, onAir)).toBe(true);
      expect(notes({}, onAir)).toEqual([]);
    }
  });
});

describe("layers that end at the lower 48", () => {
  beforeAll(loadOutline);
  const ON: Partial<RadarSettings> = { future: true, showLightning: true, showOutlook: true, showAutoOutlook: true, snow: "day1" };
  const says = (lat: number, lon: number) => {
    const controls = createElement(RadarControls, { settings: { ...DEFAULT_RADAR, ...ON }, onChange: () => {}, site: null, available: null, location: { lat, lon }, archived: false });
    const html = renderToStaticMarkup(createElement(QueryClientProvider, { client: new QueryClient() }, controls));
    const count = (s: string) => html.split(s).length - 1;
    return { states: count("Covers the lower 48 states only."), model: count("This forecast doesn&#x27;t reach your place."), lightning: count("No bolts there doesn&#x27;t mean no lightning.") };
  };

  it("say so where they stay empty", () => {
    // The outlooks (the official one and ours) and the snow map.
    expect(says(21.31, -157.86), "Honolulu").toEqual({ states: 3, model: 1, lightning: 0 });
    expect(says(18.47, -66.11), "San Juan").toEqual({ states: 3, model: 1, lightning: 0 });
    expect(says(13.47, 144.75), "Guam").toEqual({ states: 3, model: 1, lightning: 1 });
    expect(says(61.22, -149.9), "Anchorage").toEqual({ states: 3, model: 1, lightning: 1 });
  });
  it("the model goes a little past the border", () => {
    for (const [lat, lon] of [[42.31, -83.04], [49.28, -123.12], [32.52, -117.03], [31.69, -106.42]] as const) expect(says(lat, lon), `${lat}`).toEqual({ states: 3, model: 0, lightning: 0 });
  });
  it("say nothing in the lower 48", () => {
    expect(says(40.2, -100.8)).toEqual({ states: 0, model: 0, lightning: 0 });
  });
});

describe("the chance for the next hour", () => {
  const shown = (list: unknown, showNextHour: boolean, onAir = false) => {
    const client = new QueryClient();
    if (list !== undefined) client.setQueryData(["next-hour"], list);
    const controls = createElement(RadarControls, { settings: { ...DEFAULT_RADAR, showNextHour }, onChange: () => {}, site: null, available: null, location: { lat: 40.2, lon: -100.8 }, archived: false, onAir });
    return renderToStaticMarkup(createElement(QueryClientProvider, { client }, controls)).includes("Chance of rain in the next hour (Experiment)");
  };
  it("has no switch where the server doesn't make it, or before that's known", () => {
    const list = { v: 1, time: 1798152235000, file: "1798152235000.bin" };
    expect([shown(list, false), shown(null, false), shown(undefined, false), shown(list, false, true)]).toEqual([true, false, false, false]);
    // Whoever had it on can turn it off.
    expect(shown(null, true)).toBe(true);
  });
});

describe("a phone's list", () => {
  const list = (patch: Partial<RadarSettings> = {}) => {
    const first = { kind: "KIND", look: "LOOK" };
    const controls = createElement(RadarControls, { first, settings: { ...DEFAULT_RADAR, ...patch }, onChange: () => {}, site: null, available: null, location: { lat: 40.2, lon: -100.8 }, archived: false });
    return renderToStaticMarkup(createElement(QueryClientProvider, { client: new QueryClient() }, controls));
  };
  it("begins with what a storm needs, and has the rest in groups that are closed", () => {
    const html = list();
    const order = ["KIND", "Projected storm tracks", "Lightning (last 15 min)", "NWS storm reports", "LOOK", "Color-blind safe colors", "Radar source"].map((x) => html.indexOf(x));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order[0]).toBeGreaterThan(-1);
    expect(html).not.toContain("Range rings");
    expect(html.split('aria-expanded="false"').length - 1).toBeGreaterThan(5);
  });
  it("says on a closed group how much in it is on", () => {
    const count = (html: string) => Number(/Satellite and snow<\/span><span[^>]*>(\d+) on/.exec(html)?.[1] ?? 0);
    expect(count(list({ satellite: "off", satelliteMap: false, snow: "off" }))).toBe(0);
    expect(count(list({ satellite: "infrared", satelliteMap: true, snow: "off" }))).toBe(2);
  });
});
