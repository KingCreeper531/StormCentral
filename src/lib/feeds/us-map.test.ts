import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { keepFailedSources } from "../hazards-kept";
import { joinHazards } from "../join-hazards";
import { hazardsIncomplete } from "../hazards-incomplete";
import type { HazardsResponse } from "./hazards";

/**
 * The US map from the Weather Service to the screen: the server's copy, the browser's or phone's own, and what the
 * screen keeps when neither works, with their real timing.
 */
const NOW = Date.UTC(2026, 11, 22, 23);
const MIN = 60_000;
const URL_ = "/api/hazards?sources=nws";

/** The Weather Service with these zone alerts out. `down`: the map service fails; "empty" is what it answers while it reloads. */
const nws = { out: [] as string[], down: false as false | "busy" | "empty" };
async function transport(url: string) {
  if (url.startsWith("https://api.weather.gov/")) return { features: [] };
  if (nws.down === "busy") throw new DOMException("too slow", "TimeoutError");
  const p = (id: string) => ({ cap_id: id, prod_type: "Wind Advisory", issuance: "2026-12-22T22:00:00Z", expiration: "2026-12-23T09:00:00Z" });
  const out = nws.down ? [] : nws.out;
  return { features: out.map((id) => (url.includes("returnGeometry=false") ? { attributes: p(id) } : { properties: p(id), geometry: { type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] } })) };
}

/** A process of its own: the server, a browser or a phone. */
async function run(where: "server" | "client") {
  vi.resetModules();
  vi.unstubAllGlobals();
  if (where === "client") vi.stubGlobal("window", {});
  (await import("./upstream")).setUpstreamTransport(transport);
  const { hazardsFeed } = await import("./hazards");
  const { browserFeed } = await import("./browser");
  return { load: () => hazardsFeed.load(new URLSearchParams("sources=nws")) as Promise<HazardsResponse>, browserFeed };
}

/** What useHazards does: polls, and keeps what a failed answer lacks. */
function screen(poll: () => Promise<HazardsResponse>, everyMs: number) {
  let data: HazardsResponse | undefined;
  let at = 0;
  return {
    ids: () => data!.alerts.map((a) => a.id).sort(),
    says: () => hazardsIncomplete(joinHazards([{ data, error: null, errorUpdateCount: 0, fetchStatus: "idle", dataUpdatedAt: at }]), Date.now()),
    async poll() {
      let done = false;
      const p = poll().finally(() => (done = true));
      while (!done) await vi.advanceTimersByTimeAsync(100);
      data = keepFailedSources(await p, data, at);
      at = Date.now();
    },
    async watch(ms: number, seen: () => void) {
      for (const end = Date.now() + ms; Date.now() < end; seen()) {
        await vi.advanceTimersByTimeAsync(data!.failed.includes("nws") || data!.asOf ? 10_000 : everyMs);
        await this.poll();
      }
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  Object.assign(nws, { out: ["urn:old"], down: false });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the US map while the map service is down", () => {
  for (const down of ["busy", "empty"] as const)
    for (const where of ["web", "phone"] as const)
      it(`says so after ten minutes and takes the old map down after fifteen (${where}, ${down})`, async () => {
        const server = where === "web" ? await run("server") : null;
        const client = await run("client");
        const s = screen(server ? () => client.browserFeed<HazardsResponse>(URL_, server.load) : client.load, server ? MIN : 5 * MIN);
        await s.poll();
        expect(s.ids()).toEqual(["urn:old"]);
        expect(s.says()).toBe(false);
        nws.down = down;
        const since: { said?: number; gone?: number } = {};
        await s.watch(17 * MIN, () => {
          const min = (Date.now() - NOW) / MIN;
          if (s.says()) since.said ??= min;
          if (!s.ids().length) since.gone ??= min;
        });
        expect(since.said).toBeGreaterThan(9);
        expect(since.said).toBeLessThan(12);
        expect(since.gone).toBeGreaterThan(14);
        expect(since.gone).toBeLessThan(16);
        expect(s.says()).toBe(true);

        nws.down = false;
        nws.out = ["urn:new"];
        await s.watch(2 * MIN, () => {});
        expect(s.ids()).toEqual(["urn:new"]);
        expect(s.says()).toBe(false);
      });
});

it("doesn't lose a new watch to an older copy in the browser when the server goes away", async () => {
  const server = await run("server");
  const client = await run("client");
  let up = false;
  const s = screen(() => client.browserFeed<HazardsResponse>(URL_, () => (up ? server.load() : Promise.reject(new Error("502")))), MIN);
  await s.poll(); // loaded by the browser itself
  expect(s.ids()).toEqual(["urn:old"]);
  up = true;
  nws.out = ["urn:old", "urn:watch"];
  await s.watch(2 * MIN, () => {});
  expect(s.ids()).toEqual(["urn:old", "urn:watch"]);
  up = false;
  nws.down = "empty";
  await s.watch(3 * MIN, () => expect(s.ids()).toEqual(["urn:old", "urn:watch"]));
});
