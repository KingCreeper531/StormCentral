import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import type { StormCell } from "@/lib/feeds/storm-cells";
import { destination } from "@/lib/geo";
import { translator } from "@/lib/i18n/core";
import "@/lib/i18n/all";
import { trackingRows, type Speaking } from "@/lib/opening";
import { stormMarks, trackLines } from "@/lib/opening-tracks";
import { incomingStorms } from "@/lib/storm-eta";
import { UNIT_PRESETS } from "@/lib/weather/units";
import { DEFAULT_RADAR, useAppStore } from "@/store/app-store";
import { StormTracking } from "./storm-tracking";

/** No official warning at any storm. */
const NONE = { inside: () => false, clear: () => true };

const PLACE = { name: "Culbertson, NE", lat: 40.229, lon: -100.838 };
const NOW = Date.parse("2019-05-17T22:40:00Z");
const KEY = "Triangle: rotation the radar detected (TVS). Not a warning.";
const OPEN = "Open triangle: the rotation is higher up in the storm (ETVS).";

function page(tvs: StormCell["tvs"], props: Partial<Parameters<typeof StormTracking>[0]> = {}, lang: "en" | "es" = "en"): string {
  const say: Speaking = { t: translator(lang), units: { ...UNIT_PRESETS.imperial }, now: NOW, timeZone: "America/Chicago" };
  const cell = { id: "GLD-N1", radar: "GLD", stormId: "N1", time: "2019-05-17T22:32:00Z", tvs, meso: 9, maxHailIn: 2, severeHailProb: 90, hailProb: 100, maxDbz: 66, motion: { fromDeg: 225, speedKt: 30 }, ...destination(PLACE, 225, 12) } as unknown as StormCell;
  const tracks = trackLines(trackingRows(incomingStorms([cell], PLACE, NOW, NONE), undefined, PLACE, say), PLACE, say);
  const model = { opening: { kind: "warning" }, tracks, marks: stormMarks(tracks, PLACE, NOW), trackNote: null, trackStatus: "ready" } as unknown as Parameters<typeof StormTracking>[0]["model"];
  return renderToString(createElement(StormTracking, { model, ...props })).replace(/<!-- -->/g, "");
}

describe("storm tracking next to a map", () => {
  afterEach(() => void Object.assign(useAppStore.getInitialState(), { radar: DEFAULT_RADAR }));

  it("says what the triangle on the map is, in the column and under a phone's map", () => {
    for (const size of ["column", "compact"] as const) {
      expect(page("TVS", { size })).toContain(KEY);
      expect(page("TVS", { size })).not.toContain(OPEN);
      expect(page("ETVS", { size })).toContain(OPEN);
      expect(page(null, { size })).not.toContain("riangle");
    }
  });
  it("doesn't where there's none: no map, one with a key of its own, or the triangles switched off", () => {
    for (const mapped of [false, "keyed"] as const) expect(page("TVS", { mapped })).not.toContain("riangle");
    useAppStore.getInitialState().radar = { ...DEFAULT_RADAR, showTvs: false };
    expect(page("TVS")).not.toContain("riangle");
  });
  it("says what rotation means and what to do, never that there is a tornado, and points to the official warnings", () => {
    for (const tvs of ["TVS", "ETVS"] as const) {
      expect(page(tvs)).toContain("Radar-detected rotation.");
      expect(page(tvs).replaceAll("&#x27;", "'").match(/[^.>]*tornado[^.<]*/gi)!.map((x) => x.trim())).toEqual(["Most storms like it don't make a tornado", "If a tornado warning covers you, take cover at once"]);
      expect(page(tvs)).toContain("Follow official warnings.");
      expect(page(tvs, {}, "es")).toContain("Rotación detectada por el radar.");
      expect(page(tvs, {}, "es").match(/[^.>]*tornado[^.<]*/gi)!.map((x) => x.trim())).toEqual(["La mayoría de las tormentas así no producen un tornado", "Si un aviso de tornado cubre tu lugar, refúgiate de inmediato"]);
    }
  });
});
