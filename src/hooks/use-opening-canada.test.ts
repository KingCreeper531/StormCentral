import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, createElement, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { WeatherAlert } from "@/lib/api/types";
import { lookAtClock } from "@/lib/device-clock";
import { DEFAULT_LOCATION, useAppStore } from "@/store/app-store";
import { qk } from "./queries";
import { keepZone } from "@/lib/place-zone";
import { barePage } from "./test-page";
import { useOpening, type OpeningModel } from "./use-opening";

const asked: string[] = [];
vi.mock("@/lib/api/http", async (real) => ({ ...(await real<object>()), getJson: (url: string) => (asked.push(url.split("&")[0]!), new Promise(() => {})) }));

const NOW = Date.UTC(2026, 11, 24, 18);
const MIN = 60_000;
const TORONTO = { ...DEFAULT_LOCATION, name: "Toronto", lat: 43.7, lon: -79.4, source: "search" as const };
const tornado = {
  id: "t", source: "eccc", category: "warning", event: "Tornado Warning", headline: null, severity: "Extreme", urgency: "", certainty: "", sent: "2026-12-24T17:30:00Z", effective: "2026-12-24T17:30:00Z", expires: "2026-12-24T19:00:00Z", ends: "2026-12-24T19:00:00Z",
  areaDesc: "Toronto", sender: "Environment and Climate Change Canada", description: "", instruction: null, hazards: {}, tags: [], color: "#f00", rank: 120, motion: null, geometry: { type: "Polygon", coordinates: [[[-80, 43], [-80, 44], [-79, 44], [-79, 43], [-80, 43]]] },
} as unknown as WeatherAlert;

const seen: { model?: OpeningModel } = {};
function Page() {
  const model = useOpening({ estimate: false });
  useEffect(() => void (seen.model = model));
  return null;
}
let root: ReturnType<typeof createRoot>;
let client: QueryClient;
/** `min`: how long ago Canada's list came. `kept`: our server has answered since, without it, and the page kept what it had. */
async function show(min: number, kept = false) {
  client.setQueryData(qk.localAlerts(TORONTO), { alerts: [], updated: "", covered: false });
  const at = NOW - min * MIN;
  client.setQueryData(["hazards", "eccc"], { alerts: [tornado], updated: "", failed: kept ? ["eccc"] : [], ...(kept && { kept: { eccc: at } }) }, { updatedAt: kept ? NOW : at });
  await act(async () => root.render(createElement(QueryClientProvider, { client }, createElement(Page))));
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  lookAtClock();
  const page = barePage();
  Object.assign(document, { visibilityState: "visible" });
  useAppStore.setState({ hydrated: true, location: TORONTO });
  client = new QueryClient();
  root = createRoot(page);
  asked.length = 0;
});
afterEach(async () => {
  await act(async () => root.unmount());
  client.clear();
  useAppStore.setState({ hydrated: false, location: DEFAULT_LOCATION });
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("a Canadian warning that leads says how old its list is, also when our server goes on answering without it", async () => {
  await show(1);
  expect(seen.model!.opening).toMatchObject({ kind: "red", stale: null });
  await show(12);
  expect(seen.model!.opening.stale).toMatch(/12 min ago\. There may be a newer warning we can't see/);
  await show(12, true);
  expect(seen.model!.opening).toMatchObject({ kind: "red", stale: expect.stringMatching(/12 min ago/) as string });
  await show(40, true);
  expect(seen.model!.opening).toMatchObject({ kind: "red", stale: expect.stringMatching(/40 min ago/) as string });
});

it("Try again asks for Canada's list too, and shows that it does", async () => {
  await show(1);
  expect(seen.model!.retrying).toBe(false);
  asked.length = 0;
  await act(async () => {
    seen.model!.retry();
    await vi.advanceTimersByTimeAsync(10);
  });
  expect(asked).toContain("/api/hazards?sources=eccc");
  expect(seen.model!.retrying).toBe(true);
});

it("says beside an alert of Canada's that another may be missing, when its list has one nobody can read or is cut short", async () => {
  const statement = { ...tornado, id: "s", category: "statement", event: "Special Weather Statement", severity: "Minor", rank: 5 } as WeatherAlert;
  const list = async (alerts: WeatherAlert[], unsure: boolean, min = 0) => {
    client.setQueryData(qk.localAlerts(TORONTO), { alerts: [], updated: "", covered: false });
    client.setQueryData(["hazards", "eccc"], { alerts, updated: "", failed: [], ...(unsure && { unsure: true }) }, { updatedAt: NOW - min * MIN });
    await act(async () => root.render(createElement(QueryClientProvider, { client }, createElement(Page))));
    return seen.model!.opening;
  };
  const note = { title: "Check Environment Canada", detail: "There may be another alert that we can't show.", link: { href: "https://weather.gc.ca/" } };
  expect(await list([statement], false)).toMatchObject({ notice: null, rows: [{ name: "Special Weather Statement" }] });
  expect(await list([statement], true)).toMatchObject({ calm: false, noWarnings: null, notice: note, rows: [{ name: "Special Weather Statement" }] });
  // Beside a warning that leads as well; and without any it's the note there was.
  expect(await list([tornado], true)).toMatchObject({ kind: "red", stale: null, notice: note });
  // Once that says how old the list is, one sentence is enough.
  expect(await list([tornado], true, 12)).toMatchObject({ kind: "red", stale: expect.stringMatching(/12 min ago/) as string, notice: null });
  expect(await list([], true)).toMatchObject({ noWarnings: null, notice: { title: "Check Environment Canada", detail: expect.stringMatching(/^We can't tell you/) as string } });
});

it("doesn't say 'none, checked just now' of a list that our server read some minutes ago", async () => {
  const none = async (readMin: number, min: number) => {
    client.setQueryData(qk.localAlerts(TORONTO), { alerts: [], updated: "", covered: false });
    client.setQueryData(["hazards", "eccc"], { alerts: [], updated: "", failed: [], kept: { eccc: NOW - readMin * MIN } }, { updatedAt: NOW - min * MIN });
    await act(async () => root.render(createElement(QueryClientProvider, { client }, createElement(Page))));
    return seen.model!.opening.notice;
  };
  expect(await none(8, 0)).toMatchObject({ title: "Environment Canada lists no warnings for Toronto", detail: expect.stringMatching(/checked 8 min ago/) as string });
  expect((await none(11, 2))!.title).toBe("Check Environment Canada");
});

it("on the U.S. side of the border, a warning of Canada's that holds the place too says its own list's age", async () => {
  const DETROIT = { ...DEFAULT_LOCATION, name: "Detroit", lat: 42.36, lon: -83.07, source: "search" as const };
  useAppStore.setState({ location: DETROIT });
  const over = { ...tornado, geometry: { type: "Polygon", coordinates: [[[-84, 42], [-84, 43], [-83, 43], [-83, 42], [-84, 42]]] } } as unknown as WeatherAlert;
  const at = NOW - 25 * MIN;
  client.setQueryData(qk.localAlerts(DETROIT), { alerts: [], updated: new Date(NOW).toISOString() });
  // Our server answered just now, with what it had of Canada's.
  client.setQueryData(["hazards", "eccc"], { alerts: [over], updated: "", failed: ["eccc"], kept: { eccc: at } }, { updatedAt: NOW });
  await act(async () => root.render(createElement(QueryClientProvider, { client }, createElement(Page))));
  expect(seen.model!.opening).toMatchObject({ kind: "red", stale: expect.stringMatching(/25 min ago/) as string });
});

it("while Canada's list is on its way nobody has answered yet, whatever the American one says of the place", async () => {
  client.setQueryData(qk.localAlerts(TORONTO), { alerts: [], updated: "", covered: false });
  await act(async () => root.render(createElement(QueryClientProvider, { client }, createElement(Page))));
  expect(seen.model!.asking).toBe(true);
  await act(async () => void client.setQueryData(["hazards", "eccc"], { alerts: [], updated: "", failed: [] }));
  await act(async () => void (await vi.advanceTimersByTimeAsync(10)));
  expect(seen.model!.asking).toBe(false);
});

it("a list of Canada's that's old, or that our server can't load, is no answer either", async () => {
  for (const [min, kept] of [[12, false], [12, true]] as const) {
    await show(min, kept);
    client.setQueryData(["hazards", "eccc"], (was: object | undefined) => ({ ...was, alerts: [] }), { updatedAt: kept ? NOW : NOW - min * MIN });
    await act(async () => void (await vi.advanceTimersByTimeAsync(10)));
    expect([seen.model!.asking, seen.model!.unanswered], String(kept)).toEqual([false, true]);
  }
});

/** The NWS was asked and has said nothing: `getJson` here never answers. */
const waiting = async (loc: { name: string; lat: number; lon: number }, zone: string | null, canada?: WeatherAlert[]) => {
  client.clear();
  asked.length = 0;
  if (zone) keepZone(loc, zone);
  useAppStore.setState({ location: { ...DEFAULT_LOCATION, ...loc, source: "search" } });
  if (canada) client.setQueryData(["hazards", "eccc"], { alerts: canada, updated: "", failed: [] }, { updatedAt: NOW });
  await act(async () => {
    root.render(createElement(QueryClientProvider, { client }, createElement(Page)));
    await vi.advanceTimersByTimeAsync(10);
  });
  return seen.model!.opening;
};
/** That it doesn't warn there. */
const answers = (at: { lat: number; lon: number }) =>
  act(async () => {
    client.setQueryData(qk.localAlerts(at), { alerts: [], updated: new Date(NOW).toISOString(), covered: false });
    await vi.advanceTimersByTimeAsync(10);
  });
const CANADAS = "/api/hazards?sources=eccc";

it("asks for Canada's at once, and shows what is out while the NWS hasn't answered", async () => {
  expect(await waiting(TORONTO, "America/Toronto")).toMatchObject({ kind: "checking", calm: false, noWarnings: null });
  expect(asked).toContain(CANADAS);
  expect(await waiting(TORONTO, "America/Toronto", [tornado])).toMatchObject({ kind: "red", calm: false, warning: { name: "Tornado Warning" } });
  // None is no word yet: one of the NWS's can reach over the border.
  expect(await waiting(TORONTO, "America/Toronto", [])).toMatchObject({ kind: "checking", calm: false, noWarnings: null, notice: { about: "checking" }, world: false });
  // Once it has answered, as before.
  await answers(TORONTO);
  expect(seen.model!.opening.notice).toMatchObject({ title: "Environment Canada lists no warnings for Toronto" });
});

it("nor does it wait for one that failed", async () => {
  await waiting(TORONTO, "America/Toronto", [tornado]);
  client.getQueryCache().find({ queryKey: qk.localAlerts(TORONTO) })!.setState({ status: "error", fetchStatus: "idle", error: new Error("503"), errorUpdatedAt: NOW, errorUpdateCount: 1 });
  await act(async () => void (await vi.advanceTimersByTimeAsync(10)));
  expect(seen.model!.opening).toMatchObject({ kind: "red", calm: false });
  expect(asked).not.toContain("/api/world-warnings");
});

it("a place in the US asks nobody abroad, near the border too", async () => {
  for (const [name, lat, lon, zone] of [["Detroit", 42.36, -83.07, "America/Detroit"], ["Bellingham", 48.75, -122.48, "America/Los_Angeles"], ["Norman", 35.22, -97.44, "America/Chicago"], ["El Paso", 31.76, -106.49, "America/Denver"], ["Brownsville", 25.9, -97.5, null], ["Ponce", 18, -66.6, null], ["Hilo", 19.7, -155.1, null], ["Pago Pago", -14.3, -170.7, null]] as const) {
    expect(await waiting({ name, lat, lon }, zone)).toMatchObject({ kind: "checking", calm: false, world: false });
    expect([name, asked.filter((url) => url === CANADAS || url.startsWith("/api/world-warnings"))]).toEqual([name, []]);
  }
});

it("in Mexico, Costa Rica and Ecuador the country's own are looked at meanwhile, and nothing calming is said", async () => {
  for (const [name, lat, lon, zone] of [["Tijuana", 32.51, -117.04, "America/Tijuana"], ["San José", 9.93, -84.08, null], ["Quito", -0.2, -78.5, null], ["Mexico City", 19.4, -99.1, null]] as const) {
    expect(await waiting({ name, lat, lon }, zone)).toMatchObject({ kind: "checking", calm: false, noWarnings: null, notice: { about: "checking" }, world: true });
    await answers({ lat, lon });
    expect(seen.model!.opening).toMatchObject({ kind: "uncovered", calm: false, world: true });
  }
});
