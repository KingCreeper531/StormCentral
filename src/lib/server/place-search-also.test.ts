import { brotliDecompressSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { haversineKm } from "../geo";
import type { AlsoFile } from "../place-search/also";
import { cornerOf, SQUARE, SQUARE_STEPS, squareOf } from "../place-search/squares";
import { findPlaces, outlinesOf } from "./place-search";

/** Morris County, New Jersey, and Norman, Oklahoma, as the browser rounds them. */
const NJ = { lat: 41, lon: -74.5 };
const OK = { lat: 35, lon: -97.5 };
const names = async (q: string, near: typeof NJ | null = NJ) => (await findPlaces(q, near)).map((p) => `${p.name}, ${p.region}`);

describe("rivers", () => {
  it("are found at places on them, the nearest first, and further on in other states", async () => {
    expect((await names("rockaway river"))[0]).toMatch(/^Rockaway River at \w+, New Jersey$/);
    expect(await names("rockaway river")).toContain("Rockaway River at Boonton, New Jersey");
    const mississippi = (await findPlaces("mississippi river", OK)).filter((p) => p.id.startsWith("river-"));
    expect(mississippi).toHaveLength(4);
    expect(new Set(mississippi.map((p) => p.region)).size).toBeGreaterThan(2);
    // Nobody lives on "Colorado River" 900 miles away.
    expect(haversineKm((await findPlaces("colorado river", OK))[0]!, OK)).toBeLessThan(600);
  });

  it("with the state or a town on it, half typed, in Spanish, with a slip, and as asked for in a flood", async () => {
    for (const [typed, first] of [
      ["passaic river little falls", /^Passaic River at Little Falls, New Jersey$/],
      ["passaic river at little falls nj", /^Passaic River at Little Falls, New Jersey$/],
      ["passaic riv", /^Passaic River .*, New Jersey$/],
      ["rio passaic", /^Passaic River .*, New Jersey$/],
      ["passaic river level", /^Passaic River .*, New Jersey$/],
      ["pasaic river", /^Passaic River .*, New Jersey$/],
      ["colorado river arizona", /^Colorado River .*, Arizona$/],
      ["red river tx", /^Red River .*, Texas$/],
    ] as const)
      expect((await names(typed))[0], typed).toMatch(first);
  });

  it("leave a town of the name where it was", async () => {
    for (const [typed, first] of [["fall river", "Fall River, Massachusetts"], ["toms river", "Toms River, New Jersey"], ["hood river", "Hood River, Oregon"], ["passaic", "Passaic, New Jersey"], ["mississippi", "Mississippi, "]] as const) expect((await names(typed))[0], typed).toContain(first);
    expect((await names("green river wy"))[0]).toBe("Green River, Wyoming");
    // A village as well, with its state or for people nearby.
    expect((await names("rock creek oh", null))[0]).toBe("Rock Creek, Ohio");
    expect((await names("locust fork al", OK))[0]).toBe("Locust Fork, Alabama");
    expect((await names("locust fork", { lat: 34, lon: -86.5 }))[0]).toBe("Locust Fork, Alabama");
  });
});

describe("well-known sights", () => {
  it.each([
    ["metlife stadium", 40.813, -74.074], ["at&t stadium", 32.748, -97.093], ["golden gate bridge", 37.82, -122.48], ["ucla", 34.07, -118.445], ["penn state", 40.8, -77.86],
    ["jersey shore", 39.94, -74.07], ["norfolk naval base", 36.95, -76.3], ["smoky mountains", 35.6, -83.5], ["west point", 41.39, -73.96], ["lake lanier", 34.2, -84.05],
  ])("%s", async (typed, lat, lon) => expect(haversineKm((await findPlaces(typed, OK))[0]!, { lat, lon })).toBeLessThan(10));

  it("far from the mainland", async () => {
    for (const [typed, first] of [["agana", /^Hagåtña/], ["st thomas", /Virgin Islands/], ["rota", /Mariana/], ["tijuana bc", /^Tijuana, Baja California$/], ["vancouver bc", /^Vancouver, British Columbia$/], ["metlife", /^MetLife Stadium/]] as const) expect((await names(typed))[0], typed).toMatch(first);
    expect((await names("st thomas", { lat: 43.5, lon: -80 }))[0]).toMatch(/Ontario/);
  });

  it("give way to somebody's own town", async () => {
    expect((await names("west point", { lat: 33.5, lon: -88.5 }))[0]).toBe("West Point, Mississippi");
    expect((await names("breckenridge", { lat: 39.5, lon: -106 }))[0]).toBe("Breckenridge, Colorado");
    for (const [typed, first] of [["norman", "Norman, Oklahoma"], ["boston", "Boston, Massachusetts"], ["golden", "Golden, Colorado"], ["stanford ky", "Stanford, Kentucky"], ["hope ar", "Hope, Arkansas"], ["delta co", "Delta, Colorado"], ["warwick ri", "Warwick, Rhode Island"]] as const) expect((await names(typed, OK))[0], typed).toBe(first);
  });
});

it("a ZIP code with four more figures behind a space", async () => expect(await names("73069 1234")).toEqual(["Norman, Oklahoma"]));

it("a place at a river is in its own state, by our outlines, also where the river is the border", async () => {
  const file = JSON.parse(brotliDecompressSync(readFileSync("src/lib/place-search/data/also.br")).toString("utf8")) as AlsoFile;
  const points = file.rivers.split("\n").flatMap((l) => l.split("\t").slice(1).map((p) => ({ river: l.slice(0, l.indexOf("\t")), p: p.split("|") as [string, string, string, string] })));
  const borders = /^(?:Mississippi|Ohio|Delaware|Savannah|Big Sioux|Connecticut|Missouri|Snake|Columbia|Potomac|Chattahoochee|Sabine|Red|Wabash|St\.? Croix) River$/;
  const looked = points.filter(({ river }, i) => borders.test(river) || i % 40 === 0);
  expect(looked.length).toBeGreaterThan(500);
  const wrong: string[] = [];
  for (const { river, p: [where, state, y, x] } of looked) {
    const [lat, lon] = [Number(y), Number(x)];
    const square = squareOf(lat, lon);
    const corner = cornerOf(square);
    const [px, py] = [((lon - corner.lon) / SQUARE) * SQUARE_STEPS, ((lat - corner.lat) / SQUARE) * SQUARE_STEPS];
    const at = (await outlinesOf(square)).counties.find(([, , rings]) => {
      let odd = false;
      for (const r of rings) {
        const line: [number, number][] = [];
        for (let i = 0; i < r.length; i += 2) line.push([(line.at(-1)?.[0] ?? 0) + r[i]!, (line.at(-1)?.[1] ?? 0) + r[i + 1]!]);
        line.forEach(([ax, ay], i) => {
          const [bx, by] = line[(i || line.length) - 1]!;
          if (ay > py !== by > py && px < ((bx - ax) * (py - ay)) / (by - ay) + ax) odd = !odd;
        });
      }
      return odd;
    });
    if (at && at[1] !== state) wrong.push(`${river} ${where}, ${state}: ${at[0]}, ${at[1]}`);
  }
  expect(wrong).toEqual([]);
});

it("every line of the list can be read, and is in the United States", () => {
  const file = JSON.parse(brotliDecompressSync(readFileSync("src/lib/place-search/data/also.br")).toString("utf8")) as AlsoFile;
  const points = [...file.rivers.split("\n").flatMap((l) => l.split("\t").slice(1).map((p) => p.split("|"))), ...file.sights.split("\n").map((l) => l.split("|"))];
  expect(points.length).toBeGreaterThan(14_000);
  expect(points.filter(([name, state, lat, lon]) => !name || name !== name.trim() || !/^[A-Z]{2}$/.test(state!) || !(Number(lat) > 12 && Number(lat) < 72) || !(Number(lon) < -64 || Number(lon) > 144))).toEqual([]);
});
