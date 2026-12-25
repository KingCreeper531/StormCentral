import { beforeAll, expect, it } from "vitest";
import { knownAbroad } from "../abroad-words";
import { warnsAt } from "../feeds/everything";
import { outsideUs } from "../outside-us";
import { KIND } from "../place-search/format";
import { inUsWater } from "../us-lakes";
import { in48, loadOutline } from "../us-outline";
import { placeData } from "./place-search";

interface Town {
  name: string;
  region: string;
  cc: string;
  lat: number;
  lon: number;
}
const towns: Town[] = [];
beforeAll(async () => {
  await loadOutline();
  const { places } = await placeData();
  const kinds: number[] = [KIND.place, KIND.part, KIND.airport];
  for (let c = 0; c < places.cells.length; c++)
    for (let i = places.cells[c]!; i < (places.cells[c + 1] ?? places.count); i++) {
      if (!kinds.includes(places.kind[i]!)) continue;
      const { cc, name: region } = places.head.regions[places.region(i)]!;
      towns.push({ name: places.name(i), region, cc, lat: Math.floor(c / 360) - 90 + places.lat(i) / 65536, lon: (c % 360) - 180 + places.lon(i) / 65536 });
    }
}, 60_000);
const named = (list: Town[]) => list.map((t) => `${t.name}, ${t.region || t.cc} (${t.lat.toFixed(3)}, ${t.lon.toFixed(3)})`);

it("every town, settlement and airfield of the U.S. in the list places are searched in counts as one the National Weather Service warns for", async () => {
  // It said itself on December 25, 2026 that it has no point there.
  const ours = towns.filter((t) => ["US", "PR", "VI", "GU", "MP", "AS"].includes(t.cc) && !/^(Midway|Wake) Island/.test(t.region));
  expect(ours.length).toBeGreaterThan(190_000);
  expect(named(ours.filter(outsideUs))).toEqual([]);
  const wrong: Town[] = [];
  for (const t of ours) if ((await knownAbroad(t)) || !(await warnsAt(t))) wrong.push(t);
  expect(named(wrong)).toEqual([]);
}, 60_000);

it("no town of a neighbour does", async () => {
  const theirs = towns.filter((t) => ["CA", "MX", "BS", "CU", "VG", "BM"].includes(t.cc));
  expect(theirs.length).toBeGreaterThan(5000);
  expect(named(theirs.filter((t) => in48(t.lat, t.lon) !== false || inUsWater(t)))).toEqual([]);
  expect(named(theirs.filter((t) => t.cc !== "BM" && !outsideUs(t)))).toEqual([]);
}, 60_000);
