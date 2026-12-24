import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import type { WeatherAlert } from "../api/types";
import { encodePack, type HazardPacks } from "../hazard-packs";
import type { HazardsResponse } from "./hazards";

const alert = (id: string, rank = 1) => ({ id, rank, geometry: { type: "Polygon", coordinates: [[[1, 1], [2, 1], [2, 2], [1, 1]]] } }) as unknown as WeatherAlert;
const idOf = (pack: WeatherAlert[]) => createHash("sha1").update(encodePack(pack)).digest("base64url").slice(0, 16);
const OKLAHOMA = [-100, 33, -94, 37] as const;
const MAINE = [-71, 43, -67, 47] as const;

describe("hazardsFromPacks", () => {
  let load: typeof import("./hazard-packs-client").hazardsFromPacks;
  /** What the server has, by id. */
  let there: Map<string, WeatherAlert[]>;
  const fetched = vi.fn();
  const [ok, me] = [[alert("a"), alert("b", 9)], [alert("c", 5)]];
  const list = (packs: [WeatherAlert[], readonly [number, number, number, number], number[]?][]): HazardPacks => ({
    updated: "",
    failed: [],
    packs: packs.map(([pack, box, gone]) => ({ id: idOf(pack), box, ...(gone && { gone }) })),
    count: packs.reduce((n, [pack, , gone]) => n + pack.length - (gone?.length ?? 0), 0),
  });
  beforeEach(async () => {
    vi.resetModules();
    there = new Map([ok, me].map((p) => [idOf(p), p]));
    fetched.mockReset().mockImplementation(async (url: string) => {
      const pack = there.get(url.split("pack=")[1]!);
      return pack ? new Response(encodePack(pack)) : new Response("", { status: 404 });
    });
    vi.stubGlobal("fetch", fetched);
    load = (await import("./hazard-packs-client")).hazardsFromPacks;
  });
  afterEach(() => vi.unstubAllGlobals());

  it("gets each pack once, leaves out what's over, and keeps the same objects", async () => {
    const one = await load("nws", async () => list([[ok, OKLAHOMA], [me, MAINE]]));
    expect(one.alerts.map((a) => a.id)).toEqual(["b", "c", "a"]); // the most dangerous first
    const two = await load("nws", async () => list([[ok, OKLAHOMA, [0]], [me, MAINE]]));
    expect(two.alerts.map((a) => a.id)).toEqual(["b", "c"]);
    expect(two.alerts[0]).toBe(one.alerts[0]);
    expect(fetched).toHaveBeenCalledTimes(2);
  });

  it("shows what's near the place before the rest is asked for", async () => {
    const seen: (HazardsResponse & { asked: number })[] = [];
    const part = (d: HazardsResponse) => void seen.push({ ...d, asked: fetched.mock.calls.length });
    const answer = async () => list([[me, MAINE], [ok, OKLAHOMA]]);
    const all = await load("nws", answer, { near: { lat: 35.5, lon: -97.5 }, part });
    expect(seen).toMatchObject([{ part: true, asked: 1, alerts: [{ id: "b" }, { id: "a" }] }]);
    expect(all.part).toBeUndefined();
    expect(all.alerts).toHaveLength(3);
    await load("nws", answer, { near: { lat: 35.5, lon: -97.5 }, part });
    expect(seen).toHaveLength(1); // it has everything
  });

  it("fails when a pack is gone, and asks for it again the next time", async () => {
    const late = [alert("d")];
    const answer = async () => list([[ok, OKLAHOMA], [late, MAINE]]);
    await expect(load("nws", answer)).rejects.toThrow("404");
    there.set(idOf(late), late);
    expect((await load("nws", answer)).alerts).toHaveLength(3);
  });

  it("fails when another pack comes under the address, or the number doesn't add up", async () => {
    there.set(idOf(ok), me);
    await expect(load("nws", async () => list([[ok, OKLAHOMA]]))).rejects.toThrow("isn't the pack");
    await expect(load("nws", async () => ({ ...list([[me, MAINE]]), count: 2 }))).rejects.toThrow("add up");
  });

  it("waits for packs that come in slowly, and not for one that says nothing while no other does", async () => {
    vi.useFakeTimers();
    try {
      /** A line that brings a few bytes every 4 seconds: a pack takes over a minute. */
      const slowly = (pack: WeatherAlert[]) => {
        const bytes = encodePack(pack);
        let at = 0;
        return new Response(
          new ReadableStream({
            async pull(c) {
              if (at >= bytes.length) return c.close();
              await new Promise((r) => setTimeout(r, 4_000));
              c.enqueue(bytes.slice(at, (at += 12)));
            },
          }),
        );
      };
      vi.stubGlobal("crypto", {}); // sums are made outside this test's time
      const from = Date.now();
      fetched.mockImplementation(async (url: string) => slowly(there.get(url.split("pack=")[1]!)!));
      let all: HazardsResponse | undefined;
      void load("nws", async () => list([[ok, OKLAHOMA], [me, MAINE]])).then((d) => (all = d));
      while (!all && Date.now() - from < 600_000) await vi.advanceTimersByTimeAsync(1_000);
      expect(all?.alerts).toHaveLength(3);
      expect(Date.now() - from).toBeGreaterThan(30_000);

      const late = [alert("d")];
      fetched.mockImplementation((_: string, { signal }: RequestInit) => new Promise((_, no) => signal!.addEventListener("abort", () => no(signal!.reason))));
      let failed: unknown;
      const asked = Date.now();
      void load("nws", async () => list([[ok, OKLAHOMA], [late, MAINE]])).catch((err) => (failed = err));
      while (!failed && Date.now() - asked < 60_000) await vi.advanceTimersByTimeAsync(500);
      expect(failed).toMatchObject({ name: "TimeoutError" });
      expect(Date.now() - asked).toBeLessThanOrEqual(10_500);
    } finally {
      vi.useRealTimers();
    }
  });

  it("gives a silent pack up after 10 seconds, whatever happens to the device's clock meanwhile", async () => {
    vi.useFakeTimers();
    try {
      fetched.mockImplementation((_: string, { signal }: RequestInit) => new Promise((_, no) => signal!.addEventListener("abort", () => no(signal!.reason))));
      for (const hours of [-1, 1]) {
        let failed: unknown;
        void load("nws", async () => list([[ok, OKLAHOMA]])).catch((err) => (failed = err));
        await vi.advanceTimersByTimeAsync(3_000);
        vi.setSystemTime(Date.now() + hours * 3_600_000);
        await vi.advanceTimersByTimeAsync(6_500);
        expect(failed, `${hours} h, after 9.5 s`).toBeUndefined();
        await vi.advanceTimersByTimeAsync(1_000);
        expect(failed, `${hours} h, after 10.5 s`).toMatchObject({ name: "TimeoutError" });
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it("takes the alerts as they are from a server that has no packs", async () => {
    const whole = { alerts: [alert("w")], updated: "", failed: [] };
    expect(await load("nws", async () => whole)).toBe(whole);
    expect(fetched).not.toHaveBeenCalled();
  });
});
