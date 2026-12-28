import { expect, it, vi } from "vitest";
import { GET } from "@/app/api/places/named/route";
import { boxAround, type Candidate, namedTowns, townsOnMap, WIDEST, wholeTown } from "./warned-towns";
import { placesNamed } from "./server/place-search";

vi.mock("server-only", () => ({}));

/** Real wordings: NWS Norman, Jackson MS, Nashville and Paducah, 2025. */
const LISTED = "* Locations impacted include...\n  Atoka, Coalgate, Wapanucka, Mc Curtain, Lake Atoka State Park and\n  Port St. Joe.\n\nThis includes Interstate 35 between mile markers 1 and 9.";
const NEAR = "* The tornado will be near...\n  Collins and Lone Star around 135 PM CDT.\n  Mount Olive around 140 PM CDT.\n  Mize around noon CDT.\n\nPRECAUTIONARY";
const OTHER = "* This dangerous storm will be near...\n  Murfreesboro around 330 PM CDT.\n\nOther locations impacted by this tornadic thunderstorm include\nLascassas, Christiana, and St. Clair.\n\nThis includes Interstate 24.";

it("reads the towns a warning names, from each of the lists the offices write", () => {
  expect(namedTowns(LISTED)).toEqual(["Atoka", "Coalgate", "Wapanucka", "Mc Curtain", "Port St. Joe"]);
  expect(namedTowns(NEAR)).toEqual(["Collins", "Lone Star", "Mount Olive", "Mize"]);
  expect(namedTowns(OTHER)).toEqual(["Murfreesboro", "Lascassas", "Christiana", "St. Clair"]);
  expect(namedTowns("* Some locations that will experience flash flooding include...\n  Tulsa and rural areas of Creek County.")).toEqual(["Tulsa"]);
});

it("names none where a warning lists none", () => {
  for (const text of ["", "* WHAT...Heavy snow expected.\n\n* WHERE...Portions of northeast Minnesota.", "Low-lying areas that flood first include the usual ones.", "* This tornadic storm will remain over mainly rural areas of\n  southeastern Osage County."]) expect(namedTowns(text), text).toEqual([]);
});

it("takes a part of a town for the town", () => {
  expect(["Southeastern Moore", "Downtown Tulsa", "Pickens in White County", "Mc Curtain", "North Little Rock"].map(wholeTown)).toEqual(["Moore", "Tulsa", "Pickens", "McCurtain", "North Little Rock"]);
});

const AREA = { type: "Polygon" as const, coordinates: [[[-97, 34], [-96, 34], [-96, 35], [-97, 35], [-97, 34]]] };
const at = (name: string, lat: number, lon: number, weight = 60): Candidate => ({ name, lat, lon, weight });

it("shows a town only in or at the warned area, the largest first", () => {
  const found = { Small: [at("Small", 34.5, -96.5, 50)], Big: [at("Big", 34.4, -96.4, 120)], Edge: [at("Edge", 34.5, -95.93, 130)], Away: [at("Away", 34.5, -95.93, 60)] };
  expect(townsOnMap(["Small", "Big", "Edge", "Away", "Unknown"], found, AREA).map((t) => t.name)).toEqual(["Edge", "Big", "Small"]);
});

it("guesses at none of two by the same name, unless one is plainly the larger, and names each once", () => {
  const two = (a: number, b: number) => ({ Fairview: [at("Fairview", 34.2, -96.8, a), at("Fairview", 34.8, -96.2, b)] });
  expect(townsOnMap(["Fairview"], two(35, 40), AREA)).toEqual([]);
  expect(townsOnMap(["Fairview"], two(35, 90), AREA)).toMatchObject([{ lat: 34.8 }]);
  // One in the area and one beside it: the one in it. The same one as a town and as a part of one: that one.
  expect(townsOnMap(["Union"], { Union: [at("Union", 34.5, -96.5, 40), at("Union", 34.5, -95.99, 50)] }, AREA)).toMatchObject([{ lon: -96.5 }]);
  expect(townsOnMap(["Moore", "Southern Moore"], { Moore: [at("Moore", 34.5, -96.5, 140), at("Moore", 34.51, -96.5, 130)], "Southern Moore": [at("Moore", 34.5, -96.5, 140)] }, AREA)).toHaveLength(1);
});

it("leaves a name out where a plainly larger place of that name lies just outside", async () => {
  // NWS St. Louis, April 27, 2026, 2:01 PM: O'Fallon, IL is a kilometer outside, a neighborhood of that name is within.
  const area = { type: "Polygon" as const, coordinates: [[[-90.19, 38.75], [-89.97, 38.84], [-89.86, 38.6], [-90.3, 38.6], [-90.31, 38.62], [-90.3, 38.66], [-90.25, 38.72], [-90.22, 38.73], [-90.19, 38.75]]] };
  const names = namedTowns("* Locations impacted include...\n  St. Louis, East St. Louis, Madison, Granite City, Washington Park,\n  Caseyville, Fairview Heights, Pontoon Beach, Collinsville,\n  Edwardsville, Maryville, Glen Carbon and O'Fallon.");
  expect(names).toContain("O'Fallon");
  const found = await placesNamed(names, boxAround(area, WIDEST)!);
  expect(found["O'Fallon"]!.length).toBeGreaterThan(1);
  const shown = townsOnMap(names, found, area).map((t) => t.name);
  expect(shown).toEqual(expect.arrayContaining(["St. Louis", "Granite City", "Glen Carbon"]));
  expect(shown).not.toContain("O'Fallon");
});

it("takes towns called Park, and no parks", () => {
  expect(namedTowns("* Locations impacted include...\n  Overland Park, College Park, Indian Cave State Park, Mcallen Municipal Park,\n  Big Bend National Park and Prairie Village.")).toEqual(["Overland Park", "College Park", "Prairie Village"]);
});

it("shows both Kansas Cities when both are in the area, else the one that's meant", async () => {
  const around = (west: number, east: number) => ({ type: "Polygon" as const, coordinates: [[[west, 38.9], [east, 38.9], [east, 39.3], [west, 39.3], [west, 38.9]]] });
  const shown = async (names: string[], area: ReturnType<typeof around>) => townsOnMap(names, await placesNamed(names, boxAround(area, WIDEST)!), area).map((t) => `${t.label ?? t.name} ${t.state}`);
  expect(await shown(["Kansas City"], around(-94.9, -94.3))).toEqual(["Kansas City, MO MO", "Kansas City, KS KS"]);
  expect(await shown(["Kansas City"], around(-94.6, -94.3))).toEqual(["Kansas City MO"]);
  expect(await shown(["Kansas City"], around(-94.9, -94.6))).toEqual(["Kansas City KS"]);
  // Both just outside: the state the warning is for tells, else both.
  expect(await shown(["Kansas City"], around(-94.5, -94.3))).toEqual(["Kansas City, MO MO", "Kansas City, KS KS"]);
  expect(await shown(["Kansas City Kansas"], around(-94.9, -94.3))).toEqual(["Kansas City, KS KS"]);
  expect(await shown(["Kansas City", "Kansas City Kansas"], around(-94.9, -94.6))).toEqual(["Kansas City, MO MO", "Kansas City, KS KS"]);
});

it("never shows the one in a state that isn't warned", async () => {
  // Kansas City's flash flood warning of July 16, 2026 is for Jackson County, Missouri alone.
  const area = { type: "Polygon" as const, coordinates: [[[-94.59, 39.06], [-94.42, 39.07], [-94.3, 38.89], [-94.41, 38.89], [-94.59, 39.06]]] };
  const names = ["Kansas City", "Raytown"];
  const found = await placesNamed(names, boxAround(area, WIDEST)!);
  const shown = (states: string[]) => townsOnMap(names, found, area, states).map((t) => t.label ?? t.name);
  expect(shown(["MO"])).toEqual(["Kansas City", "Raytown"]);
  expect(shown(["MO", "KS"])).toEqual(["Kansas City, MO", "Kansas City, KS", "Raytown"]);
  const kansas = townsOnMap(["Kansas City"], found, area, ["KS"]);
  expect(kansas.map((t) => t.state)).toEqual(["KS"]);
});

it("takes a town that ends in a state's name for itself", async () => {
  const area = { type: "Polygon" as const, coordinates: [[[-85.8, 37.9], [-85.4, 37.9], [-85.4, 38.2], [-85.8, 38.2], [-85.8, 37.9]]] };
  const names = ["Mount Washington"];
  const [town, ...none] = townsOnMap(names, await placesNamed(names, boxAround(area, WIDEST)!), area);
  expect([town!.name, town!.state, town!.label, none]).toEqual(["Mount Washington", "KY", undefined, []]);
});

it("lets the state a warning is for settle which of two is meant", () => {
  const two = { Fairview: [{ ...at("Fairview", 34.2, -96.8, 60), state: "OK" }, { ...at("Fairview", 34.8, -96.2, 65), state: "TX" }] };
  expect(townsOnMap(["Fairview"], two, AREA)).toEqual([]);
  expect(townsOnMap(["Fairview"], two, AREA, ["OK", "TX"])).toEqual([]);
  expect(townsOnMap(["Fairview"], two, AREA, ["OK"])).toMatchObject([{ state: "OK" }]);
});

it("leaves a city out whose middle lies far outside: the map names it where it is", async () => {
  // NWS Wilmington, September 7, 2020: Columbus is 16 km from the outline.
  const area = { type: "Polygon" as const, coordinates: [[[-82.8, 39.9], [-82.5, 39.9], [-82.5, 40.2], [-82.8, 40.2], [-82.8, 39.9]]] };
  const names = ["Columbus", "New Albany"];
  expect(townsOnMap(names, await placesNamed(names, boxAround(area, WIDEST)!), area).map((t) => t.name)).toEqual(["New Albany"]);
});

it("reads a town with its state's letters", async () => {
  const area = { type: "Polygon" as const, coordinates: [[[-82.4, 36.4], [-82, 36.4], [-82, 36.75], [-82.4, 36.75], [-82.4, 36.4]]] };
  const names = ["Bristol Tn", "Bristol Va"];
  expect(townsOnMap(names, await placesNamed(names, boxAround(area, WIDEST)!), area).map((t) => t.label).sort()).toEqual(["Bristol, TN", "Bristol, VA"]);
});

it("looks them up in our own list, around the area", async () => {
  const area = { type: "Polygon" as const, coordinates: [[[-96.6, 34.2], [-95.9, 34.45], [-96.3, 34.75], [-96.6, 34.2]]] };
  const box = boxAround(area, WIDEST)!;
  expect(box).toEqual([-96.8, 34.05, -95.7, 34.9]);
  const names = namedTowns(LISTED);
  const found = await placesNamed(names, box);
  expect(townsOnMap(names, found, area).map((t) => t.name)).toEqual(["Atoka", "Coalgate", "Wapanucka"]);
  expect((await placesNamed(["Southeastern Atoka"], box))["Southeastern Atoka"]).toMatchObject([{ name: "Atoka" }]);
  // A whole state's zone isn't a storm's area.
  expect(boxAround({ type: "Polygon", coordinates: [[[-103, 34], [-94, 34], [-94, 37], [-103, 34]]] }, WIDEST)).toBeNull();
  const ask = (q: string) => GET(new Request(`https://x.test/api/places/named?${q}`));
  const ok = await ask(`box=${box.join()}&names=Atoka|Nowhereville`);
  expect(ok.headers.get("cache-control")).toContain("public");
  expect(Object.keys(await ok.json())).toEqual(["Atoka"]);
  for (const bad of ["names=Atoka", "box=1,2,3&names=Atoka", "box=-103,34,-94,37&names=Atoka", `box=${box.join()}`, `box=${box.join()}&names=${"x".repeat(41)}`]) expect((await ask(bad)).status, bad).toBe(400);
});
