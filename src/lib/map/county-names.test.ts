import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { COUNTY_NAMES_URL, countyFeatures, fitsFrom, warnedCounties } from "./county-names";

const counties = countyFeatures(JSON.parse(readFileSync(path.join(process.cwd(), "public", COUNTY_NAMES_URL), "utf8")));
const label = (id: number) => counties.features.find((f) => f.properties!.id === id)?.properties!.label;

it("has every county by its number, called as people there and warnings call it", () => {
  expect(counties.features.length).toBeGreaterThan(3150);
  expect([40005, 22079, 2180, 72113, 2110].map(label)).toEqual(["Atoka", "Rapides Parish", "Nome Census Area", "Ponce Municipio", "Juneau City and Borough"]);
  // Warnings name Connecticut's counties, not the Census's planning regions of today; the map has Norfolk, VA as a city.
  expect(label(9001)).toBe("Fairfield");
  expect(counties.features.filter((f) => Math.floor(f.properties!.id / 1000) === 9)).toHaveLength(8);
  expect(label(51710)).toBeUndefined();
});

it("writes each inside its county", () => {
  const at = (id: number) => counties.features.find((f) => f.properties!.id === id)!.geometry.coordinates;
  expect(at(40005)[0]).toBeCloseTo(-96.1, 0);
  // Not in the sea between the islands, nor in the middle of a crescent: the widest place of the largest part.
  expect(at(15009)[0]).toBeGreaterThan(-156.4);
});

it("shows a wide county's name before a narrow one's, and a long name later", () => {
  expect(fitsFrom("Nome Census Area", 700)).toBe(7);
  expect(fitsFrom("Coal", 20)).toBeLessThan(fitsFrom("Pottawatomie", 20));
  expect(fitsFrom("Pottawatomie", 5)).toBe(10);
});

it("knows a warning's counties by its codes, also over a range and in two states, and by its list of areas", () => {
  const of = (text: string, areaDesc = "") => warnedCounties({ areaDesc }, text, counties);
  expect(of("WFUS54 KLIX 152127\nTORLIX\nLAC103-117-MSC109-152200-\n/O.NEW.KLIX")).toEqual([22103, 22117, 28109]);
  expect(of("OKC005>009-029-\n069-192230-\n\nBULLETIN")).toEqual([40005, 40006, 40007, 40008, 40009, 40029, 40069]);
  // Forecast zones have numbers of their own.
  expect(of("OKZ005-029-192230-")).toEqual([]);
  expect(of("", "Atoka, OK; Coal, OK; La Salle, LA").sort()).toEqual([22059, 40005, 40029]);
  expect(of("", "Northern Minnesota")).toEqual([]);
});
