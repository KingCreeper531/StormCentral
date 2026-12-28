import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { setClock } from "@/lib/feeds/true-time";
import { useAppStore } from "@/store/app-store";
import { PageMode } from "./poll-as";
import { qk } from "./queries";
import { barePage } from "./test-page";
import "./use-live-cells";
import { useOpening, type OpeningModel } from "./use-opening";

const NOW = Date.parse("2026-12-24T20:00:00Z");
const HERE = useAppStore.getState().location;

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  setClock(0, true);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("on Radar what is rain or snow by our server is a storm again once the page's own newer list says more", async () => {
  useAppStore.setState((s) => ({ location: { ...HERE, source: "search" }, hydrated: false, radar: { ...s.radar, showCells: true } }));
  const client = new QueryClient();
  const root = createRoot(barePage());
  let m!: OpeningModel;
  const Page = () => ((m = useOpening()), null);
  const iso = new Date(NOW).toISOString();
  const cell = { id: "TLX-B1", radar: "TLX", stormId: "B1", lat: HERE.lat, lon: HERE.lon - 0.25, time: iso, hailProb: 0, severeHailProb: 0, maxHailIn: 0, meso: null, tvs: null, vil: 3, maxDbz: 52, topKft: 12, motion: { fromDeg: 270, speedKt: 30 } };
  let over = {};
  const title = async (...cells: object[]) => {
    client.setQueryData(qk.localAlerts(HERE), { alerts: [], updated: iso });
    client.setQueryData(qk.nationalAlerts, { alerts: [], updated: iso });
    client.setQueryData(["stormCells"], { cells, updated: iso });
    client.setQueryData(["stormEta", Math.round(HERE.lat * 100) / 100, Math.round(HERE.lon * 100) / 100], { storms: [{ id: "TLX-B1", etaMin: 24, onlyRain: true, echo: true }], passing: [], turning: [], updated: iso, ...over });
    await act(async () => root.render(createElement(QueryClientProvider, { client }, createElement(PageMode, { value: "severe" }, createElement(Page)))));
    await act(async () => void (await vi.advanceTimersByTimeAsync(0)));
    return m.opening.storm?.title ?? m.trackNote;
  };
  expect(await title(cell)).toMatch(/^Rain or snow near you/);
  expect(await title({ ...cell, vil: 40, maxDbz: 63, topKft: 38 })).not.toMatch(/Rain or snow/);
  expect(await title(cell)).toMatch(/^Rain or snow near you/);
  // Another radar's entry joins that the server didn't have: by its numbers.
  const other = { ...cell, id: "INX-K1", radar: "INX", stormId: "K1" };
  expect(await title(cell, { ...other, vil: 45, maxDbz: 64 })).not.toMatch(/Rain or snow/);
  expect(await title(cell, { ...other, maxHailIn: null })).not.toMatch(/Rain or snow/);
  expect(await title(cell, other)).toMatch(/^Rain or snow near you/);
  // Nor with hail in its own numbers now, whatever the liquid says.
  for (const hail of [{ severeHailProb: 40 }, { maxHailIn: 0.5 }]) expect(await title({ ...cell, ...hail }), JSON.stringify(hail)).not.toMatch(/Rain or snow/);
  // The same for one overhead.
  over = { storms: [], over: NOW, overRain: true };
  const here = { ...cell, lat: HERE.lat, lon: HERE.lon, motion: null };
  expect(await title(here)).toBe("Rain or snow may be over you now, by the radar.");
  for (const more of [{ maxHailIn: 1, topKft: 14 }, { topKft: 30 }, { severeHailProb: null }]) expect(await title({ ...here, ...more }), JSON.stringify(more)).not.toMatch(/Rain or snow/);
  await act(async () => root.unmount());
  client.clear();
});
