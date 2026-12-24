import { readFileSync } from "node:fs";
import path from "node:path";
import { brotliDecompressSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import { GET as names } from "@/app/api/places/names/route";
import { GET as places } from "@/app/api/places/route";
import { squareOf } from "../place-search/squares";
import { findPlaces, ownPlaceName } from "./place-search";

const NORMAN = { lat: 35.22, lon: -97.44 };
const first = async (q: string, near: typeof NORMAN | null = null) => {
  const [p] = await findPlaces(q, near);
  return p ? `${p.name}, ${p.region || p.country}` : null;
};

describe("our own place search", () => {
  it.each([
    ["Norman OK", "Norman, Oklahoma"],
    ["norman, oklahoma", "Norman, Oklahoma"],
    ["norman oklahoma usa", "Norman, Oklahoma"],
    ["Paris", "Paris, Île-de-France"],
    ["Paris TX", "Paris, Texas"],
    ["St Louis", "St. Louis, Missouri"],
    ["Saint Louis", "St. Louis, Missouri"],
    ["ft worth", "Fort Worth, Texas"],
    ["oklahma city", "Oklahoma City, Oklahoma"],
    ["Philidelphia", "Philadelphia, Pennsylvania"],
    ["Franklin OH", "Franklin, Ohio"],
    ["Franklin TX", "Franklin, Texas"],
    ["Lake Michigan", "Lake Michigan, Michigan"],
    ["West Virginia", "West Virginia, United States"],
    ["NYC", "New York, New York"],
    ["Nueva York", "New York, New York"],
    ["Tuscon", "Tucson, Arizona"],
    ["Chatanooga", "Chattanooga, Tennessee"],
    ["springfi il", "Springfield, Illinois"],
    ["Cañon City", "Cañon City, Colorado"],
    ["canon city", "Cañon City, Colorado"],
    ["Cleveland County OK", "Cleveland County, Oklahoma"],
    ["Lake Texoma", "Lake Texoma, Texas"],
    ["München", "Munich, Bavaria"],
    ["73069", "Norman, Oklahoma"],
    ["73069-1234", "Norman, Oklahoma"],
    ["Condado de Cleveland", "Cleveland County, Oklahoma"],
    ["Aeropuerto de Miami", "Miami International Airport, Florida"],
    ["Condado de Cleveland OK", "Cleveland County, Oklahoma"],
    // Not a county, nor "East Los Angeles" for the "East" near Orange.
    ["La Crosse", "La Crosse, Wisconsin"],
    ["Los Angeles", "Los Angeles, California"],
    ["East Orange", "East Orange, New Jersey"],
    ["Little Ro", "Little Rock, Arkansas"],
    ["Cabo Rojo Puerto Rico", "Cabo Rojo, Puerto Rico"],
    ["Las Piedras Puerto Rico", "Las Piedras, Puerto Rico"],
  ])("finds %s", async (typed, name) => {
    expect(await first(typed)).toBe(name);
  });

  it("puts the one next door first, and a big city far away not behind a hamlet", async () => {
    expect(await first("Moore", NORMAN)).toBe("Moore, Oklahoma");
    expect(await first("Springfield", { lat: 39.8, lon: -89.6 })).toBe("Springfield, Illinois");
    expect(await first("Springfield", { lat: 37.2, lon: -93.3 })).toBe("Springfield, Missouri");
    expect(await first("Chicago", NORMAN)).toBe("Chicago, Illinois");
  });

  it("answers nothing to nonsense, and to whatever is typed without failing", async () => {
    expect(await findPlaces("qqxxzzyyqq", null)).toEqual([]);
    for (const odd of ["...", "🌪️🌪️", "%%%", ", ,", "0", "a".repeat(100), "st", "OK", "saint saint saint saint", "99999"]) await expect(findPlaces(odd, NORMAN)).resolves.toBeInstanceOf(Array);
  });

  it("names nothing twice alike in one list", async () => {
    for (const q of ["Springfield", "Washington", "Riverside", "Lake"]) {
      const rows = (await findPlaces(q, null)).map((p) => `${p.name}|${p.region}|${p.country}`);
      expect(new Set(rows).size).toBe(rows.length);
    }
  });

  it("finds the names of positions", async () => {
    expect(await ownPlaceName(NORMAN)).toBe("Norman, OK");
    expect(await ownPlaceName({ lat: 35.22, lon: -97.25 })).toBe("Lake Thunderbird, OK");
    expect(await ownPlaceName({ lat: 40.65, lon: -73.95 })).toBe("Brooklyn, NY");
    expect(await ownPlaceName({ lat: 48.857, lon: 2.35 })).toBe("Paris, France");
    expect(await ownPlaceName({ lat: 43.653, lon: -79.383 })).toBe("Toronto, ON");
  });
});

describe("the routes", () => {
  it("answer a search, and may be kept for a day", async () => {
    const res = await places(new Request("https://x.test/api/places?q=norman%20ok&near=35,-97.5"));
    expect(res.headers.get("cache-control")).toContain("s-maxage=86400");
    expect((await res.json()).places[0]).toMatchObject({ name: "Norman", region: "Oklahoma", countryCode: "US" });
  });
  it("turn down what isn't a search or a square", async () => {
    expect((await places(new Request("https://x.test/api/places?q=n"))).status).toBe(400);
    expect((await places(new Request(`https://x.test/api/places?q=${"n".repeat(101)}`))).status).toBe(400);
    for (const s of ["", "-1", "259200", "1.5", "x"]) expect((await names(new Request(`https://x.test/api/places/names?square=${s}`))).status).toBe(400);
  });
  it("hand out a square's outlines, small enough for a phone", async () => {
    const res = await names(new Request(`https://x.test/api/places/names?square=${squareOf(40.7, -74.2)}`));
    const text = await res.text();
    expect(JSON.parse(text).towns.length).toBeGreaterThan(100);
    expect(text.length).toBeLessThan(200_000);
  });
  it("write down neither the search nor the place", async () => {
    const said = (["log", "info", "warn", "error"] as const).map((m) => vi.spyOn(console, m));
    await places(new Request("https://x.test/api/places?q=norman&near=35,-97.5"));
    await names(new Request("https://x.test/api/places/names?square=180525"));
    for (const s of said) expect(s).not.toHaveBeenCalled();
  });
});

it("the files stay small enough to be in the repository", () => {
  const dir = path.join(process.cwd(), "src/lib/place-search/data");
  expect(readFileSync(path.join(dir, "search.br")).length).toBeLessThan(12_000_000);
  expect(readFileSync(path.join(dir, "names.bin")).length).toBeLessThan(8_000_000);
  expect(brotliDecompressSync(readFileSync(path.join(dir, "search.br"))).length).toBeLessThan(32 * 1024 * 1024);
});
