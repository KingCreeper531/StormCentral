import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { qk } from "@/hooks/queries";
import type { StormCell } from "@/lib/feeds/storm-cells";
import { DEFAULT_RADAR, useAppStore, type RadarSettings } from "@/store/app-store";
import { useRadarData, type RadarData } from "./use-radar-data";

const cell = (id: string, tvs: StormCell["tvs"]): StormCell => ({ id, radar: "GLD", stormId: id, time: "2019-05-17T22:32:00Z", lat: 40.17, lon: -100.89, tvs, meso: null, severeHailProb: null, hailProb: null, maxHailIn: null, vil: null, maxDbz: 60, topKft: null, motion: null, rangeKm: null }) as StormCell;

/** The radar page's data with today's storm cells loaded already, as they are after a first look at the map. */
function data(settings: Partial<RadarSettings>, archiveAt: number | null = null): RadarData {
  // What a page rendered on the server starts with.
  Object.assign(useAppStore.getInitialState(), { radar: { ...DEFAULT_RADAR, ...settings }, archiveAt });
  const client = new QueryClient();
  client.setQueryData(qk.stormCells, { cells: [cell("GLD-N1", "TVS"), cell("GLD-Q9", null)] });
  let d: RadarData | undefined;
  const Page = () => {
    d = useRadarData({ map: null, chasersOpen: false });
    return null;
  };
  renderToString(createElement(QueryClientProvider, { client }, createElement(Page)));
  return d!;
}
const ids = (d: RadarData) => d.cellList.map((c) => c.id);

describe("the storm cells the radar page works with", () => {
  afterEach(() => void Object.assign(useAppStore.getInitialState(), { radar: DEFAULT_RADAR, archiveAt: null }));

  it("are the ones the map shows: every cell, or only the detected rotations, or none", () => {
    expect(ids(data({ showCells: true, showTvs: true }))).toEqual(["GLD-N1", "GLD-Q9"]);
    expect(ids(data({ showCells: true, showTvs: false }))).toEqual(["GLD-N1", "GLD-Q9"]);
    // The measuring tool took its speed from storms nobody could see.
    expect(ids(data({ showCells: false, showTvs: true }))).toEqual(["GLD-N1"]);
    expect(ids(data({ showCells: false, showTvs: false }))).toEqual([]);
  });

  it("aren't today's while an old storm is replayed, though they're still loaded", () => {
    expect(ids(data({}, Date.parse("2018-06-01T23:00:00Z")))).toEqual([]);
  });
});
