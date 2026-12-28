/**
 * Whether a file of roads may be used: node check.mjs <roads.bin>. It has to be about as large as the last ones, bring 30
 * trips in about the published time, and have every road that is closed in winter where the list says.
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
