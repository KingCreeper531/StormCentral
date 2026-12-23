import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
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
