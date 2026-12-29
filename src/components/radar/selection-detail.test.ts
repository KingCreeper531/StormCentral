import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { expect, it } from "vitest";
import type { StormCell } from "@/lib/feeds/storm-cells";
import { destination } from "@/lib/geo";
import { SelectionBody } from "./selection-detail";

const NOW = Date.parse("2019-05-17T22:40:00Z");
const loc = { lat: 40.229, lon: -100.838, name: "Culbertson, NE" };
const storm = (id: string, km: number, ago: number) =>
  ({ id, radar: id.slice(0, 3), stormId: "N1", ...destination(loc, 225, km), time: new Date(NOW - ago * 60_000).toISOString(), topKft: 45, maxDbz: 60, tvs: null, meso: null, maxHailIn: null, severeHailProb: null, hailProb: null, vil: null, motion: null, rangeKm: 80 }) as StormCell;

it("sends nobody to a window for a storm far off while one was overhead when its radar stopped", () => {
  const far = storm("GLD-N1", 40, 4);
  const card = (allCells: StormCell[]) => {
    const alerts = { ranked: [], holding: [], warningsFailed: false, warningsLoading: false, warningsOld: false };
    const data = { now: NOW, timeZone: "America/Chicago", loc, archived: false, alerts, cells: { data: undefined }, lsrList: [], posts: [], cellList: [far], allCells };
    return renderToString(createElement(SelectionBody, { active: { kind: "cell", id: far.id, cell: far }, data, opening: {} } as unknown as React.ComponentProps<typeof SelectionBody>));
  };
  expect(card([far])).toContain("From a window in Culbertson");
  // Too old to be drawn.
  expect(card([far, storm("UEX-C3", 1, 24)])).not.toContain("From a window");
});

it("keeps a storm's minutes while the warnings aren't known", () => {
  const cell = { ...storm("GLD-N1", 30, 4), motion: { fromDeg: 225, speedKt: 30 } } as StormCell;
  const card = (warningsLoading: boolean) => {
    const alerts = { ranked: [], holding: [], warningsFailed: false, warningsLoading, warningsOld: false };
    const data = { now: NOW, timeZone: "America/Chicago", loc, archived: false, alerts, cells: { data: undefined }, lsrList: [], posts: [], cellList: [cell], allCells: [cell] };
    return renderToString(createElement(SelectionBody, { active: { kind: "cell", id: cell.id, cell }, data, opening: {} } as unknown as React.ComponentProps<typeof SelectionBody>)).replace(/<[^>]+>/g, "");
  };
  expect(card(true)).toMatch(/reaches Culbertson, NE in about \d+ min/);
  expect(card(false)).toMatch(/comes near Culbertson, NE within the hour, maybe soon, if it holds its course\./);
});

it("says why a rotation's triangle is small only where the map draws it so", () => {
  const cell = { ...storm("GLD-N1", 30, 4), tvs: "TVS", small: true } as StormCell;
  const card = (made: number, lsrList: object[] = [], opening: object = {}) => {
    const alerts = { ranked: [], holding: [], all: [], warningsFailed: false, warningsLoading: false, warningsOld: false };
    const data = { now: NOW, timeZone: "America/Chicago", loc, archived: false, alerts, cells: { data: { updated: new Date(NOW - made * 60_000).toISOString() } }, lsrList, posts: [], cellList: [cell], allCells: [cell] };
    return renderToString(createElement(SelectionBody, { active: { kind: "cell", id: cell.id, cell }, data, opening } as unknown as React.ComponentProps<typeof SelectionBody>));
  };
  expect(card(1)).toContain("ProbSevere sees no sign");
  expect(card(17)).not.toContain("ProbSevere");
  // The page speaks of that storm.
  expect(card(1, [], { tracks: [{ storm: { id: cell.id } }] })).not.toContain("ProbSevere");
  expect(card(1, [{ kind: "tornado", time: cell.time, lat: cell.lat, lon: cell.lon }])).not.toContain("ProbSevere");
});
