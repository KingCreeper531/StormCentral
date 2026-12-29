import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { setClock } from "@/lib/feeds/true-time";
import { officialNow } from "@/lib/opening";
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

it("Radar asks our server about weak rain on its way, whatever its liquid, and not on a day with nothing or about a strong storm", async () => {
  useAppStore.setState((s) => ({ location: { ...HERE, source: "search" }, hydrated: true, radar: { ...s.radar, showCells: true } }));
  const iso = new Date(NOW).toISOString();
  const cell = { id: "TLX-B1", radar: "TLX", stormId: "B1", lat: HERE.lat, lon: HERE.lon - 0.25, time: iso, hailProb: 0, severeHailProb: 0, maxHailIn: 0, meso: 1, tvs: null, vil: 7, maxDbz: 42, topKft: 12, motion: { fromDeg: 270, speedKt: 30 } };
  const asks = async (...cells: object[]) => {
    const urls: string[] = [];
    vi.stubGlobal("fetch", (url: RequestInfo | URL) => (urls.push(String(url)), new Promise(() => {})));
    const client = new QueryClient();
    client.setQueryData(["stormCells"], { cells, updated: iso });
    const root = createRoot(barePage());
    const Page = () => (useOpening(), null);
    await act(async () => root.render(createElement(QueryClientProvider, { client }, createElement(PageMode, { value: "severe" }, createElement(Page)))));
    await act(async () => void (await vi.advanceTimersByTimeAsync(0)));
    await act(async () => root.unmount());
    client.clear();
    return urls.filter((u) => u.includes("storm-eta")).length;
  };
  expect(await asks(cell)).toBe(1);
  expect(await asks()).toBe(0);
  expect(await asks({ ...cell, meso: null, vil: 40, maxDbz: 57 })).toBe(0);
  useAppStore.setState({ hydrated: false });
});

it("weak rain on its way leaves out that a warning can come any minute on Daily and Radar alike, but not by warnings kept for a place nearby", async () => {
  useAppStore.setState((s) => ({ location: { ...HERE, source: "search" }, hydrated: false, radar: { ...s.radar, showCells: true } }));
  const iso = new Date(NOW).toISOString();
  const cell = { id: "TLX-B1", radar: "TLX", stormId: "B1", lat: HERE.lat, lon: HERE.lon - 0.25, time: iso, hailProb: 0, severeHailProb: 0, maxHailIn: 0, meso: 1, tvs: null, vil: 7, maxDbz: 42, topKft: 12, motion: { fromDeg: 270, speedKt: 30 } };
  const storm = { id: "TLX-B1", etaMin: 24, arrivesAt: NOW + 24 * 60_000, level: 1, maxDbz: 42, maxHailIn: 0, tvs: null, meso: 1, lat: cell.lat, lon: cell.lon, headingDeg: 90, speedKt: 30, distanceKm: 23, onlyRain: true };
  // With nothing in it a list for a place nearby is no answer at all; with a watch in it the storm leads.
  const watch = { id: "f", event: "Flood Watch", headline: null, severity: "Severe", urgency: "Future", certainty: "Possible", sent: iso, effective: iso, expires: new Date(NOW + 6 * 3_600_000).toISOString(), ends: new Date(NOW + 6 * 3_600_000).toISOString(), areaDesc: "", sender: "NWS", description: "", instruction: null, hazards: {}, tags: [], color: "#2e8b57", rank: 40, motion: null, geometry: null };
  const says = async (mode: "daily" | "severe", elsewhere?: true) => {
    const client = new QueryClient();
    client.setQueryData(qk.localAlerts(HERE), { alerts: [watch], updated: iso, ...(elsewhere && { elsewhere }) });
    client.setQueryData(qk.nationalAlerts, { alerts: [], updated: iso });
    client.setQueryData(["stormCells"], { cells: [cell], updated: iso });
    client.setQueryData(["stormEta", Math.round(HERE.lat * 100) / 100, Math.round(HERE.lon * 100) / 100], { storms: [storm], passing: [], turning: [], weak: true, updated: iso });
    const root = createRoot(barePage());
    let m!: OpeningModel;
    const Page = () => ((m = useOpening()), null);
    await act(async () => root.render(createElement(QueryClientProvider, { client }, createElement(PageMode, { value: mode }, createElement(Page)))));
    await act(async () => void (await vi.advanceTimersByTimeAsync(0)));
    const now = officialNow(m.opening, m.place, m.say)?.now;
    await act(async () => root.unmount());
    client.clear();
    return now;
  };
  for (const mode of ["daily", "severe"] as const) {
    expect(await says(mode), mode).toMatch(/^No warning is out for .* right now\.$/);
    expect(await says(mode, true), mode).toMatch(/^An official warning can come any minute\./);
  }
});
