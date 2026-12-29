/** What's said of one's own town where the weather service doesn't warn: by its own answer alone, with the real feeds. */
import { environmentManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import "@/lib/feeds/browser";
import type { SavedPlace } from "@/lib/alerting/types";
import { useAlertsStore } from "@/store/alerts-store";
import { useAppStore } from "@/store/app-store";
import { useMyPlaceStore } from "@/store/my-place-store";
import { useWarned } from "./use-warned";

vi.hoisted(() => void ((globalThis as { window?: unknown }).window = { addEventListener() {}, removeEventListener() {}, localStorage: {} }));

const HOME = { name: "Gray's Reef", lat: 31.4, lon: -79.2, source: "search" as const, at: 1 };
const MOORE: SavedPlace = { id: "m", name: "Moore, OK", lat: 35.34, lon: -97.49, country: "US" };
const BOSTON = { name: "Boston, MA", lat: 42.36, lon: -71.06, country: "US", source: "search" as const };
const before = [useAlertsStore, useAppStore, useMyPlaceStore].map((s) => ({ state: s.getInitialState() as object, was: { ...s.getInitialState() } }));

let service: "doesn't warn there" | "is down" | "has nothing";
let client: QueryClient;

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse("2026-05-20T21:00:00Z") });
  const listen = { addEventListener() {}, removeEventListener() {} };
  vi.stubGlobal("window", { ...listen, localStorage: {} });
  vi.stubGlobal("document", { ...listen, visibilityState: "visible" });
  vi.stubGlobal("navigator", { onLine: true, languages: ["en-US"] });
  vi.stubGlobal("fetch", async (url: string) => {
    const answer = (body: object, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    if (service === "is down" || !url.includes("api.weather.gov")) return answer({}, 503);
    return service === "has nothing" ? answer({ type: "FeatureCollection", features: [], updated: new Date().toISOString() }) : answer({}, 400);
  });
  environmentManager.setIsServer(() => false);
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  Object.assign(useAppStore.getInitialState(), { location: BOSTON });
  Object.assign(useMyPlaceStore.getInitialState(), { home: HOME, follow: false });
});
afterEach(() => {
  for (const { state, was } of before) Object.assign(state, was);
  environmentManager.setIsServer(() => true);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const watched = (...places: SavedPlace[]) =>
  Object.assign(useAlertsStore.getInitialState(), { hydrated: true, places, settings: { ...useAlertsStore.getInitialState().settings, enabled: true, watchCurrent: true } });
/** The sentence as it stands. */
function said() {
  let text: string | null = null;
  const Part = () => ((text = useWarned().text), null);
  renderToString(createElement(QueryClientProvider, { client }, createElement(Part)));
  return text;
}
/** A few minutes on, the question has been asked again. */
async function asked() {
  said();
  await vi.advanceTimersByTimeAsync(5 * 60_000);
  const query = client.getQueryCache().findAll({ queryKey: ["own-warning"] })[0]!;
  const done = query.fetch().catch(() => {});
  await vi.advanceTimersByTimeAsync(60_000);
  await done;
  return query.state.status;
}
const NONE = "come for Gray's Reef: the National Weather Service says that it doesn't warn there.";

it("alone: that none come, and an outage after that answer changes nothing", async () => {
  watched();
  service = "doesn't warn there";
  expect(await asked()).toBe("success");
  expect(said()).toBe(`No warnings ${NONE}`);
  service = "is down";
  expect(await asked()).toBe("error");
  expect(said()).toBe(`No warnings ${NONE}`);
});

it("with another place: that one's warnings come, and none for one's own, also in an outage after it", async () => {
  watched(MOORE);
  service = "doesn't warn there";
  await asked();
  const both = `Warnings come for Moore, OK wherever you look. But none ${NONE}`;
  expect(said()).toBe(both);
  service = "is down";
  expect(await asked()).toBe("error");
  expect(said()).toBe(both);
});

it("an outage alone never says that none come, nor an empty list; and a service that warns there again is believed", async () => {
  watched();
  service = "is down";
  expect(await asked()).toBe("error");
  expect(said()).toMatch(/^Warnings come for Gray's Reef wherever you look\. But the warnings for Gray's Reef can't be checked right now/);
  service = "doesn't warn there";
  await asked();
  expect(said()).toMatch(/^No warnings come/);
  service = "has nothing";
  await asked();
  expect(said()).toBe("Warnings come for Gray's Reef wherever you look.");
});
