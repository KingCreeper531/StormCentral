/** One's own town while another is on the screen: a new warning in its list rings within the round that it starts, with the real feeds (hooks/new-alerts). */
import { environmentManager, QueryClient, QueryClientProvider, QueryObserver, type QueryObserverOptions } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import "@/lib/feeds/browser";
import { onNewAlert } from "@/hooks/new-alerts";
import { checkAsks } from "@/lib/alerting/asks";
import { checkWarnings, type EngineIO } from "@/lib/alerting/engine";
import type { AppNotification } from "@/lib/alerting/types";
import { oneAtATime } from "@/lib/alerting/watch";
import { useOwnList } from "./own-list";

vi.hoisted(() => void ((globalThis as { window?: unknown }).window = { addEventListener() {}, removeEventListener() {}, localStorage: {} }));

const START = Date.parse("2026-05-20T21:00:00Z");
const NORMAN = { name: "Norman, OK", lat: 35.2226, lon: -97.4395, country: "US", source: "search", at: 1 } as const;
const TORONTO = { name: "Toronto, ON", lat: 43.6532, lon: -79.3832, country: "CA", source: "search", at: 1 } as const;
const iso = (ms: number) => new Date(ms).toISOString();
const warning = {
  id: "https://api.weather.gov/alerts/t1", type: "Feature", geometry: null,
  properties: { id: "t1", event: "Tornado Warning", status: "Actual", messageType: "Alert", severity: "Extreme", urgency: "Immediate", certainty: "Observed", sent: iso(START), effective: iso(START), onset: iso(START), expires: iso(START + 3_600_000), ends: iso(START + 3_600_000), areaDesc: "Cleveland, OK", senderName: "NWS Norman OK", headline: "x", description: "x", instruction: null, references: [], parameters: {}, geocode: { UGC: [], SAME: [] }, affectedZones: [] },
};
const canada = { id: "c1", event: "Tornado Warning", source: "eccc", severity: "Extreme", sent: iso(START), effective: iso(START), expires: iso(START + 3_600_000), ends: iso(START + 3_600_000), areaDesc: "Toronto", description: "x", headline: null, hazards: {}, tags: [], references: [], rank: 90, geometry: null, said: { lang: "en", name: "Tornado Warning", text: "x" } };
let out = false;
let stop: (() => void)[] = [];

beforeEach(() => {
  out = false;
  vi.useFakeTimers({ now: START });
  const listen = { addEventListener() {}, removeEventListener() {} };
  vi.stubGlobal("window", { ...listen, localStorage: {} });
  vi.stubGlobal("document", { ...listen, visibilityState: "visible" });
  vi.stubGlobal("navigator", { onLine: true, languages: ["en-US"] });
  vi.stubGlobal("fetch", async (url: string) => {
    const u = new URL(url, "https://stormcentral.app");
    const answer = (body: object, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    if (u.host === "api.weather.gov") return u.searchParams.get("point")!.startsWith("43") ? answer({}, 400) : answer({ type: "FeatureCollection", features: out ? [warning] : [], updated: iso(Date.now()) });
    if (u.pathname === "/api/canada-alerts") return answer({ alerts: out ? [canada] : [], updated: iso(Date.now()), listChanged: iso(Date.now()) });
    return answer({}, 503);
  });
  environmentManager.setIsServer(() => false);
});
afterEach(() => {
  stop.forEach((f) => f());
  stop = [];
  environmentManager.setIsServer(() => true);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it.each([NORMAN, TORONTO])("$name", async (own) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const Part = () => (useOwnList(own), null);
  const rang: [string, number][] = [];
  const kv = new Map<string, string>();
  const io = { now: Date.now, ...checkAsks({ canadaLang: () => "en" }).engine, kvGet: (k: string) => kv.get(k) ?? null, kvSet: (k: string, v: string) => void kv.set(k, v), notify: (n: AppNotification) => void rang.push([n.title, Date.now()]) } as unknown as EngineIO;
  const round = oneAtATime(() => checkWarnings({ settings: { enabled: true, level: "warnings", watchCurrent: true }, places: [{ id: "current", ...own }], rules: [], units: { temp: "F", wind: "mph" }, drone: { altitudeM: 120, profileId: "sub250" } }, io));
  // The line begins to ask a moment after the first round: the kept answer that every later round got.
  round();
  const every = setInterval(round, 120_000);
  stop.push(() => clearInterval(every), onNewAlert(client, round));
  await vi.advanceTimersByTimeAsync(2_000);
  renderToString(createElement(QueryClientProvider, { client }, createElement(Part)));
  const query = client.getQueryCache().findAll({ queryKey: ["own-warning"] })[0]!;
  stop.push(new QueryObserver(client, query.options as QueryObserverOptions).subscribe(() => {}));
  await vi.advanceTimersByTimeAsync(68_000);
  out = true;
  await vi.advanceTimersByTimeAsync(61_000);
  expect(rang).toEqual([[`Tornado Warning: ${own.name}`, expect.any(Number)]]);
  // Once, however often it's asked for.
  await vi.advanceTimersByTimeAsync(5 * 60_000);
  expect(rang).toHaveLength(1);
});
