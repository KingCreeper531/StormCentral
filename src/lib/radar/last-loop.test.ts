import { beforeEach, describe, expect, it, vi } from "vitest";
import { keepLoop, KEPT_MS, keptLoop } from "./last-loop";

const store = new Map<string, string>();
vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
const NOW = Date.parse("2026-12-24T02:00:00Z");
const ago = (min: number) => new Date(NOW - min * 60_000).toISOString();
beforeEach(() => store.clear());

describe("the last loop", () => {
  it("is there for the same area, and not for another", () => {
    keepLoop("conus_bref_qcd", [ago(10), ago(4)], NOW);
    expect(keptLoop("conus_bref_qcd", NOW)).toEqual([ago(10), ago(4)]);
    expect(keptLoop("alaska_bref_qcd", NOW)).toBeUndefined();
    keepLoop("alaska_bref_qcd", [ago(3)], NOW);
    expect(keptLoop("conus_bref_qcd", NOW)).toBeUndefined();
  });

  it("keeps the older scans of a longer loop, once each", () => {
    keepLoop("conus_bref_qcd", [ago(80), ago(40), ago(4)], NOW);
    keepLoop("conus_bref_qcd", [ago(40), ago(4), ago(2)], NOW);
    expect(keptLoop("conus_bref_qcd", NOW)).toEqual([ago(80), ago(40), ago(4), ago(2)]);
  });

  it("goes when its pictures are gone, and stays small", () => {
    keepLoop("conus_bref_qcd", [ago(10)], NOW);
    expect(keptLoop("conus_bref_qcd", NOW + KEPT_MS)).toBeUndefined();
    expect(store.size).toBe(0);
    for (let m = 600; m >= 0; m -= 2) keepLoop("conus_bref_qcd", [new Date(NOW - m * 60_000).toISOString()], NOW - m * 60_000);
    expect([...store.values()].join("").length).toBeLessThan(2_600);
  });

  it("puts up with storage that is broken or not there", () => {
    store.set("stormcentral:last-loop", "{nonsense");
    expect(keptLoop("conus_bref_qcd", NOW)).toBeUndefined();
    vi.stubGlobal("localStorage", undefined);
    expect(keptLoop("conus_bref_qcd", NOW)).toBeUndefined();
    expect(() => keepLoop("conus_bref_qcd", [ago(1)], NOW)).not.toThrow();
  });
});
