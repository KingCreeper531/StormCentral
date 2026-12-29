import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { StormCell } from "@/lib/feeds/storm-cells";
import { destination } from "@/lib/geo";
import { ownTracks } from "@/lib/own-tracks";
import { useAppStore } from "@/store/app-store";
import { PageMode } from "./poll-as";
import { qk } from "./queries";
import { useLiveCells } from "./use-live-cells";

const NOW = Date.parse("2026-12-25T03:00:00Z");
const MIN = 60_000;
const initial = useAppStore.getInitialState();
beforeEach(() => void vi.useFakeTimers({ now: NOW, toFake: ["Date"] }));
afterEach(() => {
  vi.useRealTimers();
  initial.archiveAt = null;
});

/** What a map gets of a list that came `came` minutes ago and was made `made` minutes ago: drawn, and known. */
let old: number | null = null;
function cells(came: number, made = came, shown = true, list = [{ id: "TLX-A1" }]): [drawn: number, known: number] {
  const client = new QueryClient();
  client.setQueryData(qk.stormCells, { cells: list, updated: new Date(NOW - made * MIN).toISOString() }, { updatedAt: NOW - came * MIN });
  let out: [number, number] = [0, 0];
  const Map = () => {
    const c = useLiveCells(shown);
    out = [c.cells.length, c.known.length];
    old = c.old && (NOW - c.old) / MIN;
    return null;
  };
  renderToString(createElement(QueryClientProvider, { client }, createElement(PageMode, { value: "severe" }, createElement(Map))));
  return out;
}

it("draws no storms from a list over 20 minutes old: after a phone has slept they'd stand there as if they were now", () => {
  expect(cells(1)).toEqual([1, 1]);
  expect(cells(19)).toEqual([1, 1]);
  // A card that is open still finds its storm, and says itself when that was last seen.
  expect(cells(21)).toEqual([0, 1]);
  expect(cells(120)).toEqual([0, 1]);
  // Our server handing out an old one makes it no newer.
  expect(cells(1, 30)).toEqual([0, 1]);
});

it("has none for a map that doesn't show them, nor beside an old storm", () => {
  expect(cells(1, 1, false)).toEqual([0, 0]);
  initial.archiveAt = NOW - 1000 * MIN;
  expect(cells(1)).toEqual([0, 0]);
});

it("tells the map how old the list is that it doesn't draw, also an empty one: no storms on it would pass for none", () => {
  const says = (...x: Parameters<typeof cells>) => (cells(...x), old);
  expect(says(1)).toBeNull();
  expect(says(21)).toBe(21);
  expect(says(1, 30)).toBe(30);
  expect(says(21, 21, true, [])).toBe(21);
  expect(says(21, 21, false)).toBeNull();
});

it("leaves out the storm of a radar whose feed has stopped, in a list that is new", () => {
  const seen = (minutes: number) => ({ id: `TLX-${minutes}`, time: new Date(NOW - minutes * MIN).toISOString() });
  expect(cells(1, 1, true, [seen(3), seen(40)])).toEqual([1, 2]);
  expect(old).toBeNull();
});

it("Radar's own sums, too, never hide a strong storm behind five weak ones", () => {
  const HOME = { lat: 44.48, lon: -73.21 };
  const one = (k: number, o: object = {}) => ({ id: `CXX-W${k}`, stormId: `W${k}`, radar: "CXX", time: new Date(NOW - MIN).toISOString(), ...destination(HOME, 270, 10 + 6 * k), motion: { fromDeg: 270, speedKt: 26 }, tvs: null, meso: 3, maxHailIn: 0, severeHailProb: 0, hailProb: 0, maxDbz: 48, vil: 3, topKft: 11, ...o }) as unknown as StormCell;
  const five = [0, 1, 2, 3, 4].map((k) => one(k));
  const listed = (last: StormCell) => ownTracks.of!([...five, last], HOME, NOW, { inside: () => false, clear: () => true }).storms.map((s) => [s.id.slice(4), !!s.echo]);
  for (const strong of [{ maxDbz: 60, meso: null, vil: 35 }, { vil: 30 }]) expect(listed(one(5, strong)), JSON.stringify(strong)).toContainEqual(["W5", false]);
  expect(listed(one(5))).toHaveLength(5);
});
