/* What the device keeps of the warnings when somebody goes from place to place, with the real feeds and slow services. */
import { environmentManager, QueryClient, QueryClientProvider, QueryObserver, type QueryObserverOptions } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import "@/lib/feeds/browser";
import { alertsUnknown } from "@/lib/alerts";
import type { AlertsResponse, WeatherAlert } from "@/lib/api/types";
import { watchClock } from "@/lib/device-clock";
import { keepWarnings, readKeptWarnings } from "@/lib/kept-warnings";
import { useAppStore } from "@/store/app-store";
import { askLocalAlerts, knownAlerts, qk, showKeptWarnings, useLocalAlerts } from "./queries";
import { askSooner } from "./ask-sooner";

// Some modules look once, as they load, whether they're in a browser.
vi.hoisted(() => void ((globalThis as { window?: unknown }).window = { addEventListener() {}, removeEventListener() {}, localStorage: {} }));

let NOW = Date.UTC(2026, 4, 1, 22);
const BOX = { type: "Polygon", coordinates: [[[-98, 35], [-97, 35], [-97, 36], [-98, 36], [-98, 35]]] };
type P = { lat: number; lon: number; name: string; source: "gps" | "search" };
const A: P = { lat: 35.22, lon: -97.44, name: "A", source: "gps" };
const NEAR: P = { lat: 35.24, lon: -97.44, name: "B near", source: "gps" };
const FAR: P = { lat: 41.5, lon: -90.5, name: "B far", source: "search" };

const feature = (id: string, event: string, sent: number, more: object = {}, geometry: unknown = BOX) => ({
  id: `https://api.weather.gov/alerts/${id}`, type: "Feature", geometry,
  properties: { id, event, status: "Actual", messageType: "Alert", severity: "Extreme", urgency: "Immediate", certainty: "Observed", sent: new Date(sent).toISOString(), effective: new Date(sent).toISOString(), onset: new Date(sent).toISOString(), expires: new Date(NOW + 3 * 3_600_000).toISOString(), ends: new Date(NOW + 3 * 3_600_000).toISOString(), areaDesc: "Cleveland, OK", senderName: "NWS Norman OK", headline: event, description: "x", instruction: null, references: [], parameters: {}, geocode: { UGC: ["OKC027"], SAME: ["040027"] }, affectedZones: [], ...more },
});
const raw = (updated: number, ...features: object[]) => ({ type: "FeatureCollection", features, updated: new Date(updated).toISOString() });
const parsed = (updated: number, ...events: string[]) => ({ alerts: events.map((e) => ({ id: e, event: e, source: "nws", tags: [], references: [], description: "", headline: null, hazards: {}, severity: "Extreme", rank: 90, sent: new Date(updated).toISOString(), effective: new Date(updated).toISOString(), expires: new Date(NOW + 3 * 3_600_000).toISOString(), ends: new Date(NOW + 3 * 3_600_000).toISOString(), geometry: BOX }) as unknown as WeatherAlert), updated: new Date(updated).toISOString(), listChanged: new Date(updated).toISOString() });

type Plan = { ms: number; body?: () => unknown; status?: number; fail?: boolean };
let nws: (point: string) => Plan;
let server: (at: string) => Plan;
const storage: Record<string, string> = {};
let client: QueryClient;
let unsub = () => {};
let stopSoon = () => {};

const respond = (p: Plan, signal?: AbortSignal | null) =>
  new Promise<Response>((ok, no) => {
    const t = setTimeout(() => (p.fail ? no(new TypeError("Failed to fetch")) : ok(new Response(JSON.stringify(p.body?.() ?? {}), { status: p.status ?? 200, headers: { "content-type": "application/json" } }))), p.ms);
    signal?.addEventListener("abort", () => (clearTimeout(t), no(signal.reason)));
  });

beforeEach(() => {
  NOW += 86_400_000; // the feeds' own cache lives on from test to test
  vi.useFakeTimers({ now: NOW });
  for (const k of Object.keys(storage)) delete storage[k];
  const on: Record<string, ((e?: unknown) => void)[]> = {};
  const listen = { addEventListener: (t: string, f: () => void) => (on[t] ??= []).push(f), removeEventListener: (t: string, f: () => void) => (on[t] = (on[t] ?? []).filter((x) => x !== f)) };
  vi.stubGlobal("window", { ...listen, localStorage: storage });
  vi.stubGlobal("document", { ...listen, visibilityState: "visible" });
  vi.stubGlobal("navigator", { onLine: true });
  vi.spyOn(AbortSignal, "timeout").mockImplementation((ms: number) => {
    const c = new AbortController();
    setTimeout(() => c.abort(new DOMException("timed out", "TimeoutError")), ms);
    return c.signal;
  });
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const u = new URL(url, "https://stormcentral.app");
    if (u.host === "api.weather.gov") {
      const point = u.searchParams.get("point") ?? "national";
      return respond(nws(point), init?.signal);
    }
    const at = u.searchParams.get("lat") ?? "national";
    return respond(server(at), init?.signal);
  });
  environmentManager.setIsServer(() => false);
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 30 * 60_000 } } });
});
afterEach(async () => {
  unsub();
  stopSoon();
  unsub = stopSoon = () => {};
  client.clear();
  await vi.advanceTimersByTimeAsync(180_000); // what hangs runs out: the feeds share it
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  environmentManager.setIsServer(() => true);
});

/** Opens a place as the page does: one observer, of the open place. */
function open(p: P) {
  unsub();
  useAppStore.setState({ location: p, hydrated: true });
  Object.assign(useAppStore.getInitialState(), { hydrated: true, location: p });
  const Page = () => (useLocalAlerts(), null);
  renderToString(createElement(QueryClientProvider, { client }, createElement(Page)));
  const q = client.getQueryCache().find({ queryKey: qk.localAlerts(p) })!;
  unsub = new QueryObserver(client, q.options as QueryObserverOptions).subscribe(() => {});
}
const run = (s: number) => vi.advanceTimersByTimeAsync(s * 1000);
const names = (a: WeatherAlert[]) => a.map((x) => x.event).sort().join("+") || "-";
const kept = () => {
  const k = storage["stormcentral:warnings"];
  if (!k) return "nothing kept";
  const o = JSON.parse(k) as { key: string; data: AlertsResponse };
  return `${o.key.split(",")[2]}: ${names(o.data.alerts)}`;
};
/** What a page that's opened again without a signal would show for the place. */
const reopened = (p: P) => names(readKeptWarnings(qk.localAlerts(p), p, Date.now())?.data.alerts ?? []);
const shown = (p: P) => names(knownAlerts(client, p).here);

const TOR = () => raw(NOW + 1000, feature("tor", "Tornado Warning", NOW + 500));
const NONE = () => raw(NOW - 60_000);
const failing = () => ({ ms: 50, fail: true });
const oursWith = (...events: string[]) => () => ({ ms: 100, body: () => parsed(NOW - 60_000, ...events) });
/** At home (A) the weather service takes 9 seconds; our server answers for it at 4. Then a look at another place, while home's own answer comes. */
async function lookAway(to: P, there: () => unknown = NONE, home: () => unknown = TOR) {
  nws = (pt) => (pt.startsWith("35.220") ? { ms: 9_000, body: home } : { ms: 200, body: there });
  server = oursWith();
  open(A);
  await run(5);
  stopSoon = askSooner(client);
  open(to);
  await run(6);
}

it("isn't replaced by a late answer for the place left", async () => {
  await lookAway(FAR, () => raw(NOW, feature("ffw", "Flash Flood Warning", NOW - 1000, {}, null)));
  expect([shown(A), shown(FAR)]).toEqual(["Tornado Warning", "Flash Flood Warning"]);
  expect(kept()).toBe("41.5: Flash Flood Warning");
});

it("has home's new tornado warning as soon as somebody is back home, with or without a signal", async () => {
  for (const back of [() => ({ ms: 500, body: TOR }), failing]) {
    await lookAway(FAR);
    nws = back;
    if (back === failing) server = failing;
    open(A);
    await run(0.01);
    expect([shown(A), reopened(A)]).toEqual(["Tornado Warning", "Tornado Warning"]);
    await run(120);
    expect(reopened(A)).toBe("Tornado Warning");
    client.clear();
    stopSoon();
    NOW += 86_400_000;
    vi.setSystemTime(NOW);
  }
});

it("has it again within seconds before the quicker questions' code is there", async () => {
  await lookAway(FAR);
  stopSoon();
  nws = () => ({ ms: 500, body: TOR });
  open(A);
  await run(1);
  expect(reopened(A)).toBe("Tornado Warning");
});

it.each([6, 90])("has the warning home had before, after %d seconds at another place and back without a signal", async (away) => {
  nws = (pt) => ({ ms: 200, body: pt.startsWith("35") ? TOR : NONE });
  server = oursWith();
  open(A);
  await run(5);
  stopSoon = askSooner(client);
  open(FAR);
  await run(away);
  nws = server = failing;
  open(A);
  const at = Date.now();
  await run(1);
  expect(reopened(A)).toBe("Tornado Warning");
  // As old as it is. (Within a minute the feed gives its own copy once more.)
  if (away > 60) expect((JSON.parse(storage["stormcentral:warnings"]!) as { at: number }).at).toBeLessThanOrEqual(at - away * 1000);
  await run(300);
  expect(reopened(A)).toBe("Tornado Warning");
});

it("keeps what the place just left knew of this one: its newer warning holds both", async () => {
  nws = (pt) => ({ ms: 200, body: pt.startsWith("35.220") ? NONE : TOR });
  server = oursWith();
  open(A);
  await run(5);
  stopSoon = askSooner(client);
  open(NEAR);
  await run(6);
  nws = server = failing;
  open(A);
  await run(1);
  expect([shown(A), reopened(A)]).toEqual(["Tornado Warning", "Tornado Warning"]);
});

/** B was open ten minutes ago and its new question hangs; home's own answer comes late, and its warning's outline holds B too. */
async function hangs(quick: boolean, ours: string[], late: () => unknown) {
  nws = () => ({ ms: 200, body: NONE });
  server = oursWith();
  open(NEAR);
  await run(5);
  if (quick) stopSoon = askSooner(client);
  unsub();
  await run(600);
  nws = (pt) => (pt.startsWith("35.220") ? { ms: 9_000, body: late } : { ms: 60_000, fail: true });
  server = (at) => (at.startsWith("35.22") ? { ms: 100, body: () => parsed(NOW + 540_000, ...ours) } : { ms: 60_000, fail: true });
  open(A);
  await run(5);
  open(NEAR);
  await run(6);
}
it.each([true, false])("takes a late answer where the open place has only an old one: with a new warning, and one that's over by it (the quicker questions running: %s)", async (quick) => {
  await hangs(quick, [], () => raw(Date.now(), feature("tor", "Tornado Warning", Date.now() - 500)));
  expect(reopened(NEAR)).toBe("Tornado Warning");
  stopSoon();
  client.clear();
  await run(180);
  NOW += 86_400_000;
  vi.setSystemTime(NOW);
  await hangs(quick, ["Tornado Warning"], () => raw(Date.now()));
  expect(reopened(NEAR)).toBe("-");
});

it("takes one for the same place written with other digits", async () => {
  await lookAway({ ...A, lat: 35.2203 });
  expect(kept()).toBe("35.22: Tornado Warning");
});

it("takes one on the road, where our server's older list for the new spot came first", async () => {
  nws = (pt) => (pt.startsWith("35.220") ? { ms: 9_000, body: TOR } : { ms: 60_000, fail: true });
  server = oursWith();
  open(A);
  await run(5);
  stopSoon = askSooner(client);
  open(NEAR);
  await run(6);
  expect(reopened(NEAR)).toBe("Tornado Warning");
});

it("has a warning within a second, and loses one that's over, however the page got to know", async () => {
  nws = () => ({ ms: 200, body: NONE });
  server = oursWith();
  open(A);
  await run(5);
  stopSoon = askSooner(client);
  await run(1);
  for (const [body, there] of [[TOR, "Tornado Warning"], [() => raw(NOW + 5_000), "-"]] as const) {
    nws = () => ({ ms: 200, body });
    // As the early warnings' and the notifications' own questions do.
    const put = (data: AlertsResponse) => void client.setQueryData(qk.localAlerts(A), data);
    void askLocalAlerts(client, A, { anew: true, late: put }).then(put);
    await run(1);
    expect([shown(A), reopened(A)]).toEqual([there, there]);
    await run(1); // the feed gives the same answer for a second
  }
});

/** The app is closed, and opened again at `p` without a signal, or as `nws` and `server` say by then. */
async function reopen(p: P, seconds: number) {
  unsub();
  stopSoon();
  client.clear();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 30 * 60_000 } } });
  // A new page has kept nothing yet.
  const was = storage["stormcentral:warnings"]!;
  keepWarnings([], 0, { alerts: [], updated: "" });
  storage["stormcentral:warnings"] = was;
  open(p);
  showKeptWarnings(client);
  await run(seconds);
  stopSoon = askSooner(client);
}

/** Closed with a tornado warning at home, and opened again at `p` with a connection, but `nws` and `server` say no, or nothing for long. What the page would say at each change. */
async function refused(p: P, ms: number, laterMs = 180_000) {
  nws = () => ({ ms: 200, body: TOR });
  server = oursWith();
  open(A);
  await run(5);
  unsub();
  client.clear();
  await run(laterMs / 1000);
  nws = server = () => ({ ms, status: 502 });
  client = new QueryClient({ defaultOptions: { queries: { retry: (count) => count < 4, retryDelay: 1000, gcTime: 30 * 60_000 } } });
  const says: string[] = [];
  const look = () => {
    const q = client.getQueryState<AlertsResponse>(qk.localAlerts(p));
    if (!q) return;
    const word = `${shown(p)}${alertsUnknown({ ...q, failureCount: q.fetchFailureCount }, Date.now()) ? ", nobody can check" : ""}`;
    if (word !== says.at(-1)) says.push(word);
  };
  const stop = client.getQueryCache().subscribe(look);
  open(p);
  return { says, stop };
}

it("shows the kept warning at the first refusal, before it says that nobody can check", async () => {
  const { says, stop } = await refused(A, 50);
  await run(1.5);
  expect(says).toEqual(["-", "Tornado Warning"]);
  const { data, dataUpdatedAt } = client.getQueryState<AlertsResponse>(qk.localAlerts(A))!;
  // With its age: it isn't taken for an answer of now.
  expect([data!.old, Date.now() - dataUpdatedAt > 180_000]).toEqual([1, true]);
  await run(60);
  stop();
  // (That it can't be checked comes with the kept one's age, once that is old: alertsUnknown.)
  expect(says.filter((x) => x.startsWith("-"))).toEqual(["-"]);
  expect(shown(A)).toBe("Tornado Warning");
});

it("leaves slow ones their time: nothing is shown before they answer, or the page's three seconds are over", async () => {
  const { says, stop } = await refused(A, 8000);
  await run(2.9);
  stop();
  expect(says).toEqual(["-"]);
});

it("keeps home's county-wide warning on the device through refusals, there and back again", async () => {
  nws = () => ({ ms: 200, body: () => raw(NOW + 1000, feature("tor", "Tornado Warning", NOW + 500), feature("hur", "Hurricane Warning", NOW + 400, {}, null)) });
  server = oursWith();
  open(A);
  await run(5);
  unsub();
  await run(180);
  nws = server = () => ({ ms: 50, status: 502 });
  await reopen(A, 9);
  for (const p of [NEAR, A, NEAR]) {
    open(p);
    await run(9);
    expect(shown(p)).toBe(p === A ? "Hurricane Warning+Tornado Warning" : "Tornado Warning");
  }
  expect(reopened(A)).toBe("Hurricane Warning+Tornado Warning");
});

it("shows none at a refusal that ended meanwhile, nor another place's", async () => {
  const ended = await refused(A, 50, 3.1 * 3_600_000);
  await run(10);
  ended.stop();
  expect(ended.says).toEqual(["-", "-, nobody can check"]);
  client.clear();
  NOW += 86_400_000;
  vi.setSystemTime(NOW);
  const far = await refused(FAR, 50);
  await run(10);
  far.stop();
  expect(far.says).toEqual(["-", "-, nobody can check"]);
});

it.each([false, true])("keeps home's county-wide warnings when the app was opened without a signal somewhere else (which had an answer in between: %s)", async (answered) => {
  nws = () => ({ ms: 200, body: () => raw(NOW + 1000, feature("tor", "Tornado Warning", NOW + 500), feature("hur", "Hurricane Warning", NOW + 400, {}, null)) });
  server = oursWith();
  open(A);
  await run(5);
  nws = server = failing;
  await reopen(NEAR, 8);
  if (answered) nws = (pt) => (pt.startsWith("41") ? { ms: 200, body: NONE } : failing());
  open(FAR);
  await run(1);
  open(NEAR);
  await run(1);
  expect(shown(NEAR)).toBe("Tornado Warning");
  // Once another place has one, home's list is gone anyway: then at least what the page shows.
  expect([reopened(NEAR), reopened(A)]).toEqual(["Tornado Warning", answered ? "Tornado Warning" : "Hurricane Warning+Tornado Warning"]);
});

it("keeps a warning from a nearby place's newer list when our server's list after that is from before it", async () => {
  nws = (pt) => ({ ms: 200, body: pt.startsWith("35.220") ? NONE : () => raw(NOW + 100_000, feature("tor", "Tornado Warning", NOW + 99_000)) });
  server = oursWith();
  open(A);
  await run(5);
  stopSoon = askSooner(client);
  await run(60);
  open(NEAR);
  await run(60);
  nws = server = failing;
  open(A);
  await run(1);
  expect(reopened(A)).toBe("Tornado Warning");
  await reopen(A, 5);
  server = () => ({ ms: 100, body: () => parsed(NOW + 40_000) });
  open(A);
  await run(40);
  expect([shown(A), reopened(A)]).toEqual(["Tornado Warning", "Tornado Warning"]);
});

it.each([1, 5, -5])("has the warning in every minute after a clock %d hours fast is put right", async (hours) => {
  vi.setSystemTime(NOW + hours * 3_600_000);
  nws = (pt) => ({ ms: 200, body: pt.startsWith("35") ? TOR : NONE });
  server = oursWith();
  const clock = watchClock(() => void client.invalidateQueries());
  const looks = setInterval(clock.look, 2000);
  open(FAR);
  await run(8);
  open(A);
  await run(8);
  stopSoon = askSooner(client);
  await run(30);
  vi.setSystemTime(Date.now() - hours * 3_600_000);
  for (let min = 1; min <= 32; min++) {
    await run(60);
    expect([min, shown(A), reopened(A)]).toEqual([min, "Tornado Warning", "Tornado Warning"]);
  }
  clearInterval(looks);
  clock.stop();
});

it.each([1, 5])("doesn't lose a nearby place's newer warning when a clock %d hours fast is put right on the way home, without a signal", async (hours) => {
  vi.setSystemTime(NOW + hours * 3_600_000);
  nws = (pt) => ({ ms: 200, body: pt.startsWith("35.240") ? TOR : NONE });
  server = oursWith();
  const clock = watchClock(() => void client.invalidateQueries());
  const looks = setInterval(clock.look, 2000);
  for (const place of [A, NEAR, FAR]) {
    open(place);
    await run(8);
  }
  stopSoon = askSooner(client);
  nws = server = failing;
  vi.setSystemTime(Date.now() - hours * 3_600_000);
  await run(5);
  open(A);
  for (let min = 1; min <= 25; min++) {
    await run(60);
    expect([min, shown(A), reopened(A)]).toEqual([min, "Tornado Warning", "Tornado Warning"]);
  }
  clearInterval(looks);
  clock.stop();
});
