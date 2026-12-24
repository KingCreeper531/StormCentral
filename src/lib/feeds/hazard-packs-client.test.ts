import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WeatherAlert } from "../api/types";
import { encodePack, type HazardPacks } from "../hazard-packs";
import type { HazardsResponse } from "./hazards";

const alert = (id: string, rank = 1) => ({ id, rank, geometry: { type: "Polygon", coordinates: [[[1, 1], [2, 1], [2, 2], [1, 1]]] } }) as unknown as WeatherAlert;
const index = (...packs: HazardPacks["packs"]): HazardPacks => ({ updated: "", failed: [], packs });
const OKLAHOMA = [-100, 33, -94, 37] as const;
const MAINE = [-71, 43, -67, 47] as const;

describe("hazardsFromPacks", () => {
  let load: typeof import("./hazard-packs-client").hazardsFromPacks;
  let packs: Record<string, WeatherAlert[]>;
  const fetched = vi.fn();
  beforeEach(async () => {
    vi.resetModules();
    packs = { ok: [alert("a"), alert("b", 9)], me: [alert("c", 5)] };
    fetched.mockReset().mockImplementation(async (url: string) => {
      const pack = packs[url.split("pack=")[1]!];
      return pack ? new Response(encodePack(pack)) : new Response("", { status: 404 });
    });
    vi.stubGlobal("fetch", fetched);
    load = (await import("./hazard-packs-client")).hazardsFromPacks;
  });
  afterEach(() => vi.unstubAllGlobals());

  it("gets each pack once, leaves out what's over, and keeps the same objects", async () => {
    const one = await load("nws", async () => index({ id: "ok", box: OKLAHOMA }, { id: "me", box: MAINE }));
    expect(one.alerts.map((a) => a.id)).toEqual(["b", "c", "a"]); // the most dangerous first
    const two = await load("nws", async () => index({ id: "ok", box: OKLAHOMA, gone: [0] }, { id: "me", box: MAINE }));
    expect(two.alerts.map((a) => a.id)).toEqual(["b", "c"]);
    expect(two.alerts[0]).toBe(one.alerts[0]);
    expect(fetched).toHaveBeenCalledTimes(2);
  });

  it("shows what's near the place before the rest is asked for", async () => {
    const seen: (HazardsResponse & { asked: number })[] = [];
    const part = (d: HazardsResponse) => void seen.push({ ...d, asked: fetched.mock.calls.length });
    const answer = async () => index({ id: "me", box: MAINE }, { id: "ok", box: OKLAHOMA });
    const all = await load("nws", answer, { near: { lat: 35.5, lon: -97.5 }, part });
    expect(seen).toMatchObject([{ part: true, asked: 1, alerts: [{ id: "b" }, { id: "a" }] }]);
    expect(all.part).toBeUndefined();
    expect(all.alerts).toHaveLength(3);
    await load("nws", answer, { near: { lat: 35.5, lon: -97.5 }, part });
    expect(seen).toHaveLength(1); // it has everything
  });

  it("fails when a pack is gone, and asks for it again the next time", async () => {
    const answer = async () => index({ id: "ok", box: OKLAHOMA }, { id: "late", box: MAINE });
    await expect(load("nws", answer)).rejects.toThrow("404");
    packs.late = [alert("d")];
    expect((await load("nws", answer)).alerts).toHaveLength(3);
  });

  it("takes the alerts as they are from a server that has no packs", async () => {
    const whole = { alerts: [alert("w")], updated: "", failed: [] };
    expect(await load("nws", async () => whole)).toBe(whole);
    expect(fetched).not.toHaveBeenCalled();
  });
});
