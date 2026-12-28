/**
 * Whether a file of roads may be used: node check.mjs <roads.bin>. It has to be about as large as the last ones, bring 30
 * trips in about the published time, go over ten long bridges and along the highways that marks in the map data once cut in
 * two, and have every road that is closed in winter where the list says. country.ts looks at the rest of the country.
 */
import { statSync } from "node:fs";
import { closedEdges } from "../../drive-server/drive";
import { Roads } from "../../drive-server/roads";
import trips from "./trips.json";

const file = process.argv[2]!;
const wrong: string[] = [];
const mb = statSync(file).size / 1e6;
if (mb < 55 || mb > 95) wrong.push(`${mb.toFixed(0)} MB, usually about 69`);
const roads = await Roads.open(file);
const gone = closedEdges(roads).filter((c) => !c.edges.size);
if (gone.length) wrong.push(`no road where these close in winter: ${gone.map((c) => c.closure.name).join(", ")}`);
// Over water, where the ways once went around or ended: the bridge, and at most so many km with it.
const over: [name: string, a: [number, number], b: [number, number], km: number][] = [
  ["the Chesapeake Bay Bridge-Tunnel", [36.85, -76.28], [37.27, -76.02], 75],
  ["the Overseas Highway", [25.09, -80.44], [24.56, -81.78], 175],
  ["the Mackinac Bridge", [45.87, -84.73], [45.78, -84.73], 20],
  ["the Lake Pontchartrain Causeway", [29.98, -90.15], [30.36, -90.07], 60],
  ["the Chesapeake Bay Bridge", [38.98, -76.49], [38.97, -76.32], 30],
  ["the bridge to Dauphin Island", [30.38, -88.11], [30.25, -88.11], 25],
  ["the Bonner Bridge", [35.83, -75.56], [35.6, -75.47], 45],
  ["the bridge to Grand Isle", [29.25, -90.21], [29.24, -89.99], 45],
  ["the Sunshine Skyway", [27.73, -82.68], [27.52, -82.57], 40],
  ["the Astoria-Megler Bridge", [46.19, -123.83], [46.27, -123.95], 20],
  // Marked as closed for their turning lane, or as under construction while they're widened (build.py).
  ["US 50 over Echo Summit", [38.85, -120.02], [38.77, -120.3], 45],
  ["CA 99 south of Yuba City", [39.1, -121.635], [38.87, -121.56], 40],
  ["US 69 at Muskogee", [35.967, -95.391], [35.935, -95.395], 5],
  ["US 287 south of Townsend", [46.31, -111.52], [46.172, -111.442], 22],
  ["I 40 at Hydro", [35.53, -98.6], [35.53, -98.1], 60],
];
for (const [name, a, b, km] of over) {
  const way = roads.way({ lat: a[0], lon: a[1] }, { lat: b[0], lon: b[1] });
  console.log(`${name}: ${way ? `${Math.round(way.km)} km` : "no way"}`);
  if (!way || way.km > km) wrong.push(`${name} isn't in it`);
}
// Fell down in 2024: a way over it would mean that roads which are closed count as open.
const fallen = roads.way({ lat: 39.206, lon: -76.55 }, { lat: 39.243, lon: -76.49 });
if (fallen && fallen.km < 14) wrong.push("the Key Bridge at Baltimore is in it: once it's rebuilt, take this check out");
const misses = trips.map((t) => {
  const [a, b] = [t.a, t.b].map(([lat, lon]) => ({ lat: lat!, lon: lon! }));
  const way = roads.way(a!, b!);
  const miss = way ? way.seconds / (((t.h[0]! + t.h[1]!) / 2) * 3600) - 1 : Infinity;
  console.log(`${t.from} to ${t.to}: ${way ? `${(way.seconds / 3600).toFixed(2)} h, ${miss > 0 ? "+" : ""}${(miss * 100).toFixed(0)} %, ${Math.round(way.km / 1.609)} mi (published: ${t.mi ?? "?"})` : "no way"}`);
  return Math.abs(miss);
});
misses.sort((x, y) => x - y);
const [middle, near] = [misses[15]!, misses.filter((m) => m <= 0.1).length];
console.log(`${mb.toFixed(1)} MB, roads of ${roads.built}; middle miss ${(middle * 100).toFixed(1)} %, ${near} of 30 within 10 %, worst ${(misses.at(-1)! * 100).toFixed(0)} %`);
if (middle > 0.07 || near < 17 || misses.at(-1)! > 0.35) wrong.push("trips are further off than they were (4.9 %, 20 of 30, 25 %)");
if (wrong.length) {
  console.error(`Not to be used: ${wrong.join("; ")}`);
  process.exit(1);
}
