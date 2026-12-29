import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "@/lib/api/http";
import type { AlertsResponse, WeatherAlert } from "@/lib/api/types";
// The page has it by then: loading it here takes real time, and the clock in these tests runs on meanwhile.
import "@/lib/feeds/browser";
import { useAppStore } from "@/store/app-store";
import { askSooner, FIRST_MS, REST_MS, SLOW_REST_MS, SOON_MS, stormNear } from "./ask-sooner";
import { onNewAlert } from "./new-alerts";
import { qk, r2 } from "./queries";

const service = vi.hoisted(() => ({ asked: [] as number[], ms: 200, answer: (): unknown => ({ alerts: [] }) }));
vi.mock("@/lib/feeds/alerts", () => ({
  alertsFeed: {
    load: async (sp: URLSearchParams) => {
      expect(sp.get("now")).toBe("1");
      service.asked.push(Date.now());
      await new Promise((r) => setTimeout(r, service.ms));
      return service.answer();
    },
  },
}));

const START = Date.UTC(2026, 4, 1, 22);
const HOME = { lat: 35.22, lon: -97.44, name: "Norman, OK", source: "search" as const };
const alert = (event: string, more: object = {}) => ({ id: event, event, source: "nws", tags: [], references: [], description: "", headline: null, sent: new Date(START).toISOString(), expires: new Date(START + 3_600_000).toISOString(), ends: new Date(START + 3_600_000).toISOString(), geometry: null, ...more }) as unknown as WeatherAlert;
const list = (...alerts: WeatherAlert[]): AlertsResponse => ({ alerts, updated: new Date().toISOString() });
const WATCH = alert("Tornado Watch");

let client: QueryClient;
let stop = () => {};
const page = { visibilityState: "visible", on: {} as Record<string, () => void> };
const own = (data: AlertsResponse) => client.setQueryData(qk.localAlerts(HOME), data);
const run = (ms: number) => vi.advanceTimersByTimeAsync(ms);
/** Seconds between the questions, the first from the page's own answer. */
const gaps = () => service.asked.map((at, i) => (at - (service.asked[i - 1] ?? START)) / 1000);
const see = (visible: boolean) => {
  page.visibilityState = visible ? "visible" : "hidden";
  page.on.visibilitychange!();
};

beforeEach(() => {
  vi.useFakeTimers({ now: START });
  const listen = { addEventListener: (type: string, f: () => void) => (page.on[type] = f), removeEventListener: (type: string) => delete page.on[type] };
  page.visibilityState = "visible";
  vi.stubGlobal("document", Object.assign(page, listen));
  vi.stubGlobal("window", listen);
  vi.stubGlobal("navigator", { onLine: true });
  Object.assign(service, { asked: [], ms: 200, answer: () => list() });
  useAppStore.setState({ location: HOME, hydrated: true });
  client = new QueryClient();
});
afterEach(() => {
  stop();
  stop = () => {};
  client.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the place's warnings are asked for", () => {
  it("once more, 15 seconds after the first answer, and then when the page's own next question would have been", async () => {
    own(list());
    stop = askSooner(client);
    await run(10 * 60_000);
    // From then on the page asks by itself again (not in this test).
    expect(service.asked).toHaveLength(2);
    expect((service.asked[1]! - START) / 1000).toBe(60);
    expect(gaps()[0]).toBeGreaterThanOrEqual(FIRST_MS / 1000);
    expect(gaps()[0]).toBeLessThanOrEqual((FIRST_MS / 1000) * 1.25);
  });

  it("every 20 seconds under a watch, never faster, and not all at the same moment", async () => {
    own(list(WATCH));
    service.answer = () => list(WATCH);
    stop = askSooner(client);
    await run(10 * 60_000);
    const [, ...rest] = gaps();
    expect(rest.length).toBeGreaterThan(20);
    expect(Math.min(...rest)).toBeGreaterThanOrEqual(SOON_MS / 1000);
    expect(Math.max(...rest)).toBeLessThanOrEqual((SOON_MS / 1000) * 1.25 + 1);
    expect(new Set(rest).size).toBeGreaterThan(5);
  });

  it("until the watch is over, and with a storm on its way by the radar", async () => {
    own(list());
    stop = askSooner(client);
    await run(60_000);
    client.setQueryData(["stormEta", r2(HOME.lat), r2(HOME.lon)], { storms: [{ id: "a" }], updated: "" });
    await run(60_000);
    expect(service.asked.length).toBeGreaterThanOrEqual(3);
    client.setQueryData(["stormEta", r2(HOME.lat), r2(HOME.lon)], { storms: [], updated: "" });
    const n = service.asked.length;
    await run(5 * 60_000);
    expect(service.asked.length).toBeLessThanOrEqual(n + 1);
  });

  it("goes on after an answer from before the page's own list, which takes no warning away", async () => {
    const at = (sec: number) => new Date(START + sec * 1000).toISOString();
    const warned = { ...list(alert("Tornado Warning")), listChanged: at(0) };
    own(warned);
    service.answer = () => ({ ...list(), listChanged: at(-30) });
    stop = askSooner(client);
    await run(30_000);
    expect(service.asked).toHaveLength(1);
    expect(client.getQueryData<AlertsResponse>(qk.localAlerts(HOME))!.alerts).toHaveLength(1);
    await run(60_000);
    expect(service.asked.length).toBeGreaterThanOrEqual(3);
    expect(client.getQueryData<AlertsResponse>(qk.localAlerts(HOME))!.alerts).toHaveLength(1);
  });

  it("not sooner for a while after the service failed, refused or was slow, but each minute all the same", async () => {
    for (const [bad, ms] of [[{ answer: () => Promise.reject(new HttpError("Upstream 429", 429)) }, REST_MS], [{ ms: 5_000 }, SLOW_REST_MS]] as const) {
      vi.setSystemTime(START);
      client.clear();
      Object.assign(service, { asked: [], ms: 200, answer: (): unknown => list(WATCH) }, bad);
      own(list(WATCH));
      stop = askSooner(client);
      await run(ms);
      const [, ...rest] = gaps();
      for (const gap of rest) expect(gap).toBeGreaterThanOrEqual(35);
      expect(rest.length).toBeLessThanOrEqual(ms / 60_000 + 1);
      stop();
    }
  });

  describe("after a moment without a signal", () => {
    const failed = () => Promise.reject(new TypeError("Failed to fetch"));
    /** The page's own question, as it ends without a line; every minute it's asked again. */
    const pageFails = (err: Error) => client.fetchQuery({ queryKey: qk.localAlerts(HOME), queryFn: () => Promise.reject(err), staleTime: 0, retry: false }).catch(() => {});
    const quickAgain = async (ms: number) => {
      const n = service.asked.length;
      service.answer = () => list(WATCH);
      await run(ms);
      return service.asked.length - n;
    };
    beforeEach(async () => {
      own(list(WATCH));
      service.answer = failed;
      stop = askSooner(client);
      await run(25_000);
      expect(service.asked).toHaveLength(1);
    });

    it("again within a minute or so, and every 20 seconds from then on", async () => {
      expect(await quickAgain(3 * 60_000)).toBeGreaterThanOrEqual(5);
    });

    it("not again for five minutes when the next one gets no answer either: that may be the service", async () => {
      await run(75_000);
      expect(service.asked.length).toBeLessThanOrEqual(3);
      expect(await quickAgain(3 * 60_000)).toBeLessThanOrEqual(4);
    });

    it("as soon as the device says that it's back, but not sooner than 20 seconds after the last, however often it says so", async () => {
      service.answer = () => list(WATCH);
      page.on.online!();
      await run(20_000);
      expect(service.asked).toHaveLength(2);
      expect(gaps()[1]).toBeLessThanOrEqual(21);
      service.answer = failed;
      for (let i = 0; i < 150; i++) {
        page.on.online!();
        await run(2_000);
      }
      // The page's own, once a minute, may come in between.
      expect(service.asked.length).toBeLessThanOrEqual(2 + 300 / 20 + 2);
    });

    it("five minutes after the first that got no answer, not after the second", async () => {
      // Our server answers for the page's own.
      vi.stubGlobal("fetch", async () => Response.json(list(WATCH)));
      const first = service.asked[0]!;
      await run(75_000);
      service.answer = () => list(WATCH);
      await run(first + REST_MS + 60_000 - Date.now());
      // From then on more than the page's own, one a minute.
      expect(service.asked.filter((at) => at > first + 2 * 60_000 && at < first + REST_MS - 1_000).length).toBeLessThanOrEqual(4);
      expect(service.asked.filter((at) => at >= first + REST_MS - 1_000).length).toBeGreaterThanOrEqual(2);
    });

    it("not because the country's question failed: our server may still answer for the place", async () => {
      await client.fetchQuery({ queryKey: qk.nationalAlerts, queryFn: () => Promise.reject(new TypeError("Failed to fetch")), retry: false }).catch(() => {});
      await run(30_000);
      expect(service.asked).toHaveLength(1);
    });

    it("as soon as the page has its warnings again, where not even our server was reached", async () => {
      await run(75_000);
      await pageFails(new TypeError("Failed to fetch"));
      own(list(WATCH));
      expect(await quickAgain(60_000)).toBeGreaterThanOrEqual(2);
    });
  });

  it("not sooner for five minutes after a refusal, also when the device was without a signal since", async () => {
    own(list(WATCH));
    service.answer = () => Promise.reject(new HttpError("Upstream 429", 429));
    stop = askSooner(client);
    await run(25_000);
    expect(service.asked).toHaveLength(1);
    service.answer = () => list(WATCH);
    page.on.online!();
    await run(4 * 60_000);
    const [, ...rest] = gaps();
    for (const gap of rest) expect(gap).toBeGreaterThanOrEqual(35);
  });

  it("no later than each minute after a slow answer or one from an older copy of the list", async () => {
    const at = (sec: number) => new Date(START + sec * 1000).toISOString();
    for (const answer of [{ ms: 5_000 }, { answer: () => ({ ...list(), listChanged: at(-30) }) }]) {
      vi.setSystemTime(START);
      client.clear();
      Object.assign(service, { asked: [], ms: 200, ...answer });
      own({ ...list(), listChanged: at(0) });
      stop = askSooner(client);
      await run(70_000);
      expect(service.asked.some((t) => t - START >= 55_000 && t - START <= 61_000)).toBe(true);
      stop();
    }
  });

  it("not while the page is out of sight, and at once when it comes back", async () => {
    own(list(WATCH));
    service.answer = () => list(WATCH);
    stop = askSooner(client);
    see(false);
    await run(5 * 60_000);
    expect(service.asked).toEqual([]);
    see(true);
    await run(10);
    expect(service.asked).toHaveLength(1);
    // Looked away for a moment only.
    await run(1_000);
    see(false);
    see(true);
    await run(5_000);
    expect(service.asked).toHaveLength(1);
  });

  it("not without a connection, for the example, abroad, or where our server's old list stands in", async () => {
    stop = askSooner(client);
    vi.stubGlobal("navigator", { onLine: false });
    own(list(WATCH));
    await run(60_000);
    vi.stubGlobal("navigator", { onLine: true });
    for (const more of [{ covered: false as const }, { old: 200 }, { from: "iem" as const }]) {
      own({ ...list(WATCH), ...more });
      await run(60_000);
    }
    useAppStore.setState({ location: useAppStore.getInitialState().location });
    client.setQueryData(qk.localAlerts(useAppStore.getState().location), list(WATCH));
    await run(60_000);
    expect(service.asked).toEqual([]);
  });

  it("and a new warning is told to the notifications once", async () => {
    const tell = vi.fn();
    const off = onNewAlert(client, tell);
    own(list(WATCH));
    service.answer = () => list(WATCH, alert("Tornado Warning"));
    stop = askSooner(client);
    await run(3 * 60_000);
    expect(service.asked.length).toBeGreaterThan(3);
    expect(tell).toHaveBeenCalledOnce();
    expect(client.getQueryData<AlertsResponse>(qk.localAlerts(HOME))!.alerts).toHaveLength(2);
    off();
  });
});

it("knows where a storm may be near", () => {
  vi.unstubAllGlobals(); // a page that nobody has told the time lets nothing end (true-time)
  const near = (...alerts: WeatherAlert[]) => stormNear(list(...alerts), undefined, START);
  for (const event of ["Tornado Watch", "Severe Thunderstorm Watch", "Flash Flood Watch", "Tornado Warning", "Severe Thunderstorm Warning", "Flash Flood Warning"]) expect(near(alert(event)), event).toBe(true);
  expect(near(alert("Flood Watch", { description: "Flash flooding caused by excessive rainfall is possible." }))).toBe(true);
  for (const event of ["Flood Watch", "Winter Storm Watch", "Wind Advisory", "Winter Storm Warning", "Flood Warning"]) expect(near(alert(event)), event).toBe(false);
  expect(near(alert("Tornado Watch", { ends: new Date(START - 86_400_000).toISOString(), expires: new Date(START - 86_400_000).toISOString() }))).toBe(false);
  vi.useFakeTimers({ now: START });
  const storms = { data: { storms: [{}] as never }, dataUpdatedAt: START };
  expect(stormNear(list(), storms, START)).toBe(true);
  expect(stormNear(list(), { ...storms, dataUpdatedAt: START - 11 * 60_000 }, START)).toBe(false);
  vi.useRealTimers();
});
