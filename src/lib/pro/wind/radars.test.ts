import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { pointInRing } from "@/lib/geo";
import { getSite } from "@/lib/radar/site-utils";
import { isSlowPattern } from "../nexrad/slow-patterns";
import { choosePair, crossingDeg, isPair, windPairs, type WindPair } from "./radars";

const BEAUREGARD = { lat: 32.51, lon: -85.33 };
const names = (p: WindPair) => p.radars.map((r) => r.icao).join("-");

/** The lower 48 as rings, without the detail a 10 km grid can't tell. */
function lower48() {
  const require = createRequire(import.meta.url);
  type States = { features: { id: string; geometry: { type: string; coordinates: number[][][] | number[][][][] } }[] };
  const { feature } = require("topojson-client") as { feature: (topology: unknown, object: unknown) => States };
  const topo = JSON.parse(readFileSync(require.resolve("us-atlas/states-10m.json"), "utf8")) as { objects: { states: unknown } };
  const states = feature(topo, topo.objects.states);
  // Not Alaska and Hawaii, nor the territories.
  const rings = states.features.filter((f) => f.id !== "02" && f.id !== "15" && Number(f.id) < 57).flatMap((f) => (f.geometry.type === "Polygon" ? [f.geometry.coordinates as number[][][]] : (f.geometry.coordinates as number[][][][])).flat());
  return rings.map((ring) => {
    const [lon, lat] = [ring.map((c) => c[0]!), ring.map((c) => c[1]!)];
    return { ring, west: Math.min(...lon), east: Math.max(...lon), south: Math.min(...lat), north: Math.max(...lat) };
  });
}

describe("two radars for the wind inside a storm", () => {
  it("takes the pair that crosses best near Beauregard, Alabama", () => {
    const pairs = windPairs(BEAUREGARD) as WindPair[];
    expect(pairs.map(names)).toEqual(expect.arrayContaining(["KMXX-KEOX", "KMXX-KFFC"]));
    expect(pairs[0]!.radars[0].icao).toBe("KMXX");
    expect(pairs[0]!.radars[0].km).toBeCloseTo(43, 0);
    for (const p of pairs) {
      expect(p.crossingDeg).toBeGreaterThanOrEqual(30);
      expect(p.crossingDeg).toBeLessThanOrEqual(150);
      expect(p.radars[0].km).toBeLessThanOrEqual(p.radars[1].km);
      expect(p.coarse).toBe(p.radars[1].km > 120);
    }
    // Rising air first, whatever the angle.
    expect(pairs.map((p) => p.coarse)).toEqual([...pairs.map((p) => p.coarse)].sort());
  });

  it("refuses the storm between Paducah and Fort Campbell (December 11, 2021, 03:59 UTC)", () => {
    const [pah, hpx] = [getSite("KPAH")!, getSite("KHPX")!];
    // On the line between them, 50 km from Paducah and 87 km from Fort Campbell.
    const p = { lat: pah.lat + (hpx.lat - pah.lat) * (50 / 137), lon: pah.lon + (hpx.lon - pah.lon) * (50 / 137) };
    const no = windPairs(p);
    expect(no).toMatchObject({ why: "opposite", radars: [{ icao: "KPAH" }, { icao: "KHPX" }] });
    if (Array.isArray(no)) throw new Error("a pair");
    expect(no.radars[0].km).toBeCloseTo(50, 0);
    expect(no.radars[1].km).toBeCloseTo(87, 0);
  });

  it("says so when only one radar is near enough, or both are on the same side", () => {
    // Western Kansas: Goodland, and nothing else within 150 km.
    expect(windPairs({ lat: 39.6, lon: -101.2 })).toMatchObject({ why: "far", radars: [{ icao: "KGLD" }, {}] });
    const sites = [{ icao: "KAAA", lat: 35, lon: -98 }, { icao: "KBBB", lat: 35.1, lon: -98.3 }];
    expect(windPairs({ lat: 35, lon: -97 }, sites)).toMatchObject({ why: "same-side" });
  });

  it("covers the parts of the lower 48 it was planned for", { timeout: 30_000 }, () => {
    const states = lower48();
    const pairs = new Set<string>();
    let all = 0, covered = 0;
    for (let lat = 24.05; lat < 49.6; lat += 0.1)
      for (let lon = -124.95; lon < -66.8; lon += 0.1) {
        let inside = false;
        for (const s of states) if (lon > s.west && lon < s.east && lat > s.south && lat < s.north && pointInRing(lon, lat, s.ring)) inside = !inside;
        if (!inside) continue;
        const area = Math.cos((lat * Math.PI) / 180);
        all += area;
        const got = windPairs({ lat, lon });
        const full = Array.isArray(got) ? got.filter((p) => !p.coarse) : [];
        for (const p of full) pairs.add(p.radars.map((r) => r.icao).sort().join());
        if (full.length) covered += area;
      }
    // Counted on a grid, so a few pairs that share only a sliver come and go with its steps.
    expect(pairs.size).toBeGreaterThan(120);
    expect(pairs.size).toBeLessThan(140);
    expect(covered / all).toBeGreaterThan(0.06);
    expect(covered / all).toBeLessThan(0.07);
  });

  it("goes to the next pair when a radar has stopped sending, and says which one if there's none", () => {
    const pairs = windPairs(BEAUREGARD) as WindPair[];
    expect(pairs.map(names)).toEqual(["KMXX-KEOX", "KMXX-KFFC", "KEOX-KFFC"]);
    const at = Date.UTC(2019, 2, 3, 20, 5);
    const from = (ago: number) => at - ago * 60_000;
    const choose = (ago: Record<string, number>) => {
      const got = choosePair(pairs, at, (icao) => (icao in ago ? from(ago[icao]!) : null));
      return isPair(got) ? names(got) : got;
    };
    expect(choose({ KMXX: 1, KEOX: 4, KFFC: 7 })).toBe("KMXX-KEOX");
    expect(choose({ KMXX: 1, KEOX: 40, KFFC: 7 })).toBe("KMXX-KFFC");
    // Both are near enough to the echo in time, but 9 minutes from each other: a storm changes too much in between.
    expect(choose({ KMXX: 1, KEOX: 10, KFFC: 7 })).toBe("KMXX-KFFC");
    expect(choose({ KMXX: 1, KEOX: 10 })).toMatchObject({ why: "silent", icao: "KEOX", last: from(10) });
    expect(choose({ KMXX: 41, KEOX: 4, KFFC: 7 })).toBe("KEOX-KFFC");
    expect(choose({ KMXX: 41, KEOX: 4 })).toMatchObject({ why: "silent", icao: "KMXX", last: from(41) });
    expect(choose({ KMXX: 1 })).toMatchObject({ why: "silent", icao: "KEOX", last: null });
  });

  it("leaves out a radar that scans slowly, and says so when there's no other", () => {
    const pairs = windPairs(BEAUREGARD) as WindPair[];
    const at = Date.UTC(2026, 11, 24, 0, 31);
    const choose = (has: string[], slow: string[]) => {
      const got = choosePair(pairs, at, (icao) => (has.includes(icao) ? at : null), (icao) => slow.includes(icao));
      return isPair(got) ? names(got) : got;
    };
    expect(choose(["KMXX", "KEOX", "KFFC"], [])).toBe("KMXX-KEOX");
    expect(choose(["KMXX", "KEOX", "KFFC"], ["KEOX"])).toBe("KMXX-KFFC");
    expect(choose(["KMXX", "KEOX"], ["KEOX"])).toMatchObject({ why: "slow", icao: "KEOX" });
    expect(choose(["KMXX", "KEOX", "KFFC"], ["KMXX", "KEOX", "KFFC"])).toMatchObject({ why: "slow", icao: "KMXX" });
    // One that has sent nothing is still just silent.
    expect(choose(["KMXX"], ["KMXX"])).toMatchObject({ why: "silent" });
    expect([31, 34, 32, 35, 212, 215, 12, null].map(isSlowPattern)).toEqual([true, true, false, false, false, false, false, false]);
  });

  it("measures the angle between the beams", () => {
    const p = { lat: 40, lon: -100 };
    expect(crossingDeg(p, { lat: 41, lon: -100 }, { lat: 40, lon: -99 })).toBeCloseTo(90, 0);
    expect(crossingDeg(p, { lat: 41, lon: -100 }, { lat: 39, lon: -100 })).toBeCloseTo(180, 5);
    expect(crossingDeg(p, { lat: 41, lon: -100 }, { lat: 41, lon: -100 })).toBeCloseTo(0, 5);
  });
});
