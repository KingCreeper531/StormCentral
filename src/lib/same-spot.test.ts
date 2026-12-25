import { readFileSync } from "node:fs";
import { brotliDecompressSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { KIND, readList } from "./place-search/format";
import { isSameSpot } from "./same-spot";

const NY = { lat: 43.0945, lon: -79.0567, country: "US" };
const ONTARIO = { lat: 43.1001, lon: -79.0657, country: "CA" };
const unsure = ({ lat, lon }: { lat: number; lon: number }) => ({ lat, lon });

describe("two places that count as one", () => {
  // Android has the same answers (WarningRulesTest.java).
  it("are never in two countries", () => {
    expect(isSameSpot(NY, ONTARIO)).toBe(false);
    expect(isSameSpot(NY, { ...NY, country: "CA" })).toBe(false);
    expect(isSameSpot(NY, { ...ONTARIO, country: "US" })).toBe(true);
  });
  it("are closer where a country isn't known", () => {
    expect(isSameSpot(unsure(NY), ONTARIO)).toBe(false);
    expect(isSameSpot(unsure(NY), { ...NY, lat: NY.lat + 0.002 })).toBe(true);
    expect(isSameSpot(NY, { ...NY, lat: NY.lat + 0.01 })).toBe(false);
  });

  it("aren't towns on the two sides of a border, in the whole place list, whether or not their countries are known", async () => {
    const list = await readList(new Uint8Array(brotliDecompressSync(readFileSync("src/lib/place-search/data/search.br"))));
    const near = new Map<string, { name: string; country: string; lat: number; lon: number }[]>();
    const key = (lat: number, lon: number) => `${Math.floor(lat * 50)},${Math.floor(lon * 50)}`;
    for (let cell = 0; cell < 180 * 360; cell++) {
      for (let i = list.cells[cell]!; i < (list.cells[cell + 1] ?? list.count); i++) {
        const country = list.head.regions[list.region(i)]!.cc;
        if (!["US", "CA", "MX"].includes(country) || (list.kind[i] !== KIND.place && list.kind[i] !== KIND.part)) continue;
        const p = { name: list.name(i), country, lat: Math.floor(cell / 360) - 90 + list.lat(i) / 65536, lon: (cell % 360) - 180 + list.lon(i) / 65536 };
        const at = key(p.lat, p.lon);
        near.set(at, [...(near.get(at) ?? []), p]);
      }
    }
    const pairs: string[] = [];
    const taken: string[] = [];
    for (const p of [...near.values()].flat()) {
      if (p.country !== "US") continue;
      for (const y of [-0.02, 0, 0.02]) {
        for (const x of [-0.02, 0, 0.02]) {
          for (const q of near.get(key(p.lat + y, p.lon + x)) ?? []) {
            if (q.country === "US" || Math.abs(p.lat - q.lat) > 0.01 || Math.abs(p.lon - q.lon) > 0.01) continue;
            pairs.push(`${p.name} - ${q.name}`);
            if (isSameSpot(p, q) || isSameSpot(unsure(p), unsure(q))) taken.push(pairs.at(-1)!);
          }
        }
      }
    }
    expect(pairs).toEqual(expect.arrayContaining(["Niagara Falls - Niagara Falls", "Naco - Naco", "Derby Line - Rock Island"]));
    expect(taken).toEqual([]);
  }, 30_000);
});
