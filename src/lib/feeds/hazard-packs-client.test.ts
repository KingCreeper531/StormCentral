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

  it("takes the alerts as they are from a server that has no packs", async () => {
    const whole = { alerts: [alert("w")], updated: "", failed: [] };
    expect(await load("nws", async () => whole)).toBe(whole);
    expect(fetched).not.toHaveBeenCalled();
  });
});
