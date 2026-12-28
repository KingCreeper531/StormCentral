import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WeatherAlert } from "../api/types";
import type { HazardsResponse } from "../feeds/hazards";
import { outlineOf } from "../zones/format";
import { sameParts, setParts, together } from "../zones/parts";
import { BY_ZONE, hazardPacker, packBody } from "./hazard-packs";
import { keepZones, zoneBook } from "./zone-shapes";

/**
 * Packs may save bytes, never a warning: whatever happens to one on its way, the browser ends up with exactly the
 * server's full list. The server's own code against the browser's, over many rounds of warnings that come, are
 * shortened, extended, replaced and cancelled.
 */
type Fault = "none" | "missing" | "cut off" | "500" | "500 once" | "another pack" | "never comes" | "no connection" | "out of order";
const FAULTS: Fault[] = ["none", "missing", "cut off", "500", "500 once", "another pack", "never comes", "no connection", "out of order"];

/** Always the same numbers, so a failure can be looked at. */
function dice(seed: number) {
  let s = seed;
  return (n: number) => {
    s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff;
    return Math.floor((s / 0x7fffffff) * n) % n;
  };
}
const HOUR = 3_600_000;
const at = (h: number) => new Date(Date.UTC(2026, 11, 24) + h * HOUR).toISOString();
const warning = (id: string, lon: number, lat: number, ends: number): WeatherAlert => {
  const x = (dx: number) => Math.round((lon + dx) * 1000) / 1000;
  return { id, rank: 90, event: "Tornado Warning", ends: at(ends), source: "nws", geometry: { type: "Polygon", coordinates: [[[x(0), lat], [x(0.317), lat], [x(0.2), lat + 0.25], [x(0), lat]]] } } as unknown as WeatherAlert;
};
/** As the browser puts it together: with the zones' own outlines. */
const forZones = (id: string, zones: number[], ends: number): WeatherAlert => {
  const { build, shapes } = zoneBook()!;
  const a = { id, rank: 14, event: "Wind Advisory", ends: at(ends), source: "nws", area: true, geometry: together(zones.map((z) => outlineOf(shapes, shapes.zones.get(z)!))) } as unknown as WeatherAlert;
  setParts(a, { build, zones, rest: null });
  return a;
};
/** One put together from zones may begin its rings at other corners: then all corners count, whatever their order. */
const corners = (a: WeatherAlert) => (a.event === "Wind Advisory" ? { ...a, geometry: (a.geometry!.coordinates.flat(a.geometry!.type === "Polygon" ? 0 : 1) as number[][][]).map((r) => r.slice(1).map(String).sort().join(" ")).sort() } : a);
const byId = (alerts: WeatherAlert[]) => alerts.map(corners).sort((a, b) => (a.id < b.id ? -1 : 1));

describe.each([["nws", false], ["nws", true], ["eccc", false]] as const)("the hazard map in packs, from %s (by zone: %s)", (source, byZone) => {
  const packing = () => (byZone ? hazardPacker([], BY_ZONE) : hazardPacker());
  /** Every third one is for whole zones, some of them the same. */
  const made = (id: string, lon: number, lat: number, ends: number) => (byZone && lat % 3 === 0 ? forZones(id, [Math.abs(Math.round(lon)) * 7, lat * 11, 4_000], ends) : warning(id, lon, lat, ends));
  let load: (server: (url: string) => Promise<unknown>) => Promise<HazardsResponse>;
  beforeEach(async () => {
    keepZones();
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 24) });
    // Sums and time limits by the test's clock too.
    vi.stubGlobal("crypto", { subtle: { digest: async (_: string, bytes: Uint8Array) => new Uint8Array(createHash("sha1").update(bytes).digest()).buffer } });
    vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
      const late = new AbortController();
      setTimeout(() => late.abort(new DOMException("too long", "TimeoutError")), ms);
      return late.signal;
    });
    vi.resetModules();
    const { setUpstreamTransport } = await import("../feeds/upstream");
    setUpstreamTransport(async () => Promise.reject(new TypeError("Failed to fetch"))); // nobody but our server to ask
    const { browserFeed } = await import("../feeds/browser");
    await import("../feeds/hazard-packs-client"); // it comes in by itself later, which takes real time
    load = (server) => browserFeed<HazardsResponse>(`/api/hazards?sources=${source}`, async (url, begun) => (begun?.(), (await server(url)) as HazardsResponse));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each(FAULTS)("is the server's full list in every round (%s)", async (fault) => {
    const roll = dice(FAULTS.indexOf(fault) + 7);
    const pack = packing();
    const fetched: string[] = [];
    let failing = new Set<string>();
    vi.stubGlobal("fetch", (url: string, { signal }: RequestInit) => {
      const id = url.split("pack=")[1]!;
      const again = fetched.includes(id);
      fetched.push(id);
      const good = () => new Response(packBody(id)!.slice());
      if (!failing.has(id)) return Promise.resolve(good());
      if (fault === "missing") return Promise.resolve(new Response("", { status: 404 }));
      if (fault === "500" || (fault === "500 once" && !again)) return Promise.resolve(new Response("oops", { status: 500 }));
      if (fault === "no connection") return Promise.reject(new TypeError("Failed to fetch"));
      if (fault === "cut off") return Promise.resolve(new Response(packBody(id)!.slice(0, -3)));
      if (fault === "another pack") return Promise.resolve(new Response(new Uint8Array([0, 0, 0, 2, 91, 93])));
      if (fault === "never comes") return new Promise((_, no) => signal!.addEventListener("abort", () => no(signal!.reason)));
      if (fault === "out of order") return new Promise((ok) => setTimeout(() => ok(good()), 50 + roll(3000)));
      return Promise.resolve(good());
    });

    let out = Array.from({ length: 60 }, (_, i) => made(`w${i}`, -120 + roll(50), 28 + roll(20), 6));
    let whole = 0;
    for (let round = 0; round < 120; round++) {
      const i = roll(out.length);
      const old = out[i]!;
      const change = roll(5);
      if (change === 0) out = out.filter((a) => a !== old); // cancelled
      if (change === 1) out = out.map((a) => (a === old ? sameParts(a, { ...a, ends: at(1 + roll(3)) }) : a)); // shortened, or extended, under the same id
      if (change === 2) out = [...out.filter((a) => a !== old), made(`r${round}`, -120 + roll(50), 28 + roll(20), 6)]; // replaced
      if (change === 3) out = out.map((a) => (a === old ? { ...warning(a.id, -100, 35 + roll(5), 6) } : a)); // its outline cut back
      out = [...out, made(`n${round}`, -120 + roll(50), 28 + roll(20), 6)];
      const list: HazardsResponse = { alerts: out, updated: at(0), failed: [] };
      const answer = pack(list);
      failing = new Set(answer.packs.filter(() => roll(2) === 0).map((p) => p.id));
      const from = Date.now();
      let got: HazardsResponse | undefined;
      const asking = load(async (url) => {
        if (/as=(packs|zones)/.test(url)) return JSON.parse(JSON.stringify(answer));
        whole++;
        return JSON.parse(JSON.stringify(list));
      }).then((d) => (got = d));
      while (!got) await vi.advanceTimersByTimeAsync(100);
      await asking;
      expect(byId(got.alerts), `round ${round}`).toEqual(byId(out));
      expect(got.failed).toEqual([]);
      expect(Date.now() - from, "ms until it was there").toBeLessThan(fault === "never comes" ? 11_000 : 4_000);
    }
    if (["none", "500 once", "out of order"].includes(fault)) expect(whole).toBe(0);
    else expect(whole).toBeGreaterThan(5);
  });

  it("says all that the full list says of itself: that it's old, not whole, or anything a later version adds", async () => {
    vi.stubGlobal("fetch", async (url: string) => new Response(packBody(url.split("pack=")[1]!)!.slice()));
    const { hazardsFromPacks } = await import("../feeds/hazard-packs-client");
    const alerts = [warning("a", -100, 35, 6), warning("b", -90, 40, 6)];
    const states: Partial<HazardsResponse>[] = [{ asOf: Date.UTC(2026, 11, 23, 23) }, { failed: ["nws"], missing: ["late"] }, { partial: true, old: 90, listChanged: at(-1) }, { later: "said" } as Partial<HazardsResponse>];
    for (const [n, said] of states.entries()) {
      const list: HazardsResponse = { alerts, updated: at(0), failed: [], made: { run: "a", n }, ...said };
      const answer = packing()(list);
      const asking = hazardsFromPacks(source, async () => JSON.parse(JSON.stringify(answer)));
      await vi.advanceTimersByTimeAsync(100);
      expect(await asking).toEqual({ ...list, packed: true });
    }
  });

  it("never goes back to an older list, of packs or whole, whatever fails and whatever the clock does", async () => {
    const { newestHazards, sameHazards } = await import("../alerts");
    const roll = dice(41);
    const pack = packing();
    let failing = new Set<string>();
    vi.stubGlobal("fetch", async (url: string) => {
      const id = url.split("pack=")[1]!;
      return failing.has(id) ? new Response("", { status: 404 }) : new Response(packBody(id)!.slice());
    });
    let out = Array.from({ length: 40 }, (_, i) => made(`w${i}`, -120 + roll(50), 28 + roll(20), 6));
    const lists: { whole: HazardsResponse; packs: ReturnType<typeof pack> }[] = [];
    let shown: HazardsResponse | undefined;
    let newest = -1;
    let older = 0;
    for (let round = 0; round < 400; round++) {
      out = [...out.filter((_, i) => i !== roll(out.length)), ...(roll(3) ? [made(`n${round}`, -120 + roll(50), 28 + roll(20), 6)] : [])];
      // The server's clock is put back and forth meanwhile.
      const whole: HazardsResponse = { alerts: out, updated: new Date(Date.now() + (roll(5) - 2) * HOUR).toISOString(), failed: [], made: { run: "a", n: round } };
      lists.push({ whole, packs: pack(whole) });
      /** What Cloudflare has kept: up to three lists ago, each kind on its own. */
      const ago = () => Math.max(0, round - roll(4));
      const [a, b] = [ago(), ago()];
      failing = new Set(lists[a]!.packs.packs.filter(() => roll(6) === 0).map((p) => p.id));
      let used = a;
      const asking = load(async (url) => {
        if (/as=(packs|zones)/.test(url)) return JSON.parse(JSON.stringify(lists[a]!.packs));
        used = b;
        return JSON.parse(JSON.stringify(lists[b]!.whole));
      });
      const got = { is: undefined as HazardsResponse | undefined };
      void asking.then((d) => (got.is = d));
      while (!got.is) await vi.advanceTimersByTimeAsync(100);
      if (used < newest) older++;
      newest = Math.max(newest, used);
      shown = sameHazards(shown, newestHazards(got.is, shown));
      expect(byId(shown.alerts), `round ${round}`).toEqual(byId(lists[newest]!.whole.alerts));
    }
    expect(older).toBeGreaterThan(50);
  });
});
