/**
 * Whether the roads hold together in the whole country, where check.ts has its 40 places: node country.mjs <roads.bin> [pairs] [seed]
 *
 * Takes random pairs of towns 20 to 300 km apart and holds the way against the straight line. One that is over 1.6 times
 * as long goes around something: a mountain, a bay, or a piece of road that's missing. All of those are written to
 * standard output, the worst first, with the roads the way uses: somebody has to read them. In December 2026, 161 of 2,000
 * were, all 40 of the worst around a lake, a bay or mountains, and every pair had a way.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { brotliDecompressSync } from "node:zlib";
import { closedEdges, edgesAbroad } from "../../drive-server/drive";
import { Roads } from "../../drive-server/roads";
import { haversineKm } from "../../src/lib/geo";
import { KIND, readList } from "../../src/lib/place-search/format";

const [file, pairs = "2000", seed = "1"] = process.argv.slice(2);
const pairsAsked = Number(pairs);
const MOST = 1.6;
/** A place with fewer than about 1,000 people often lies at the end of a road the file doesn't have. */
const TOWN = 90;

// The same pairs for the same seed, so that two files can be compared.
let state = Number(seed);
function random(): number {
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
}

const places = await readList(new Uint8Array(brotliDecompressSync(readFileSync(path.join(process.cwd(), "src/lib/place-search/data/search.br")))));
const towns: { name: string; lat: number; lon: number }[] = [];
for (let c = 0; c < places.cells.length; c++)
  for (let i = places.cells[c]!; i < (places.cells[c + 1] ?? places.count); i++) {
    const { cc, short } = places.head.regions[places.region(i)]!;
    if (cc !== "US" || short === "AK" || short === "HI" || short === "PR" || places.kind[i] !== KIND.place || places.weight[i]! < TOWN) continue;
    towns.push({ name: `${places.name(i)}, ${short}`, lat: Math.floor(c / 360) - 90 + places.lat(i) / 65_536, lon: (c % 360) - 180 + places.lon(i) / 65_536 });
  }
const roads = await Roads.open(file!);
const abroad = edgesAbroad(roads);
const winter = new Set([...abroad, ...closedEdges(roads).flatMap((c) => [...c.edges])]);

const found: { ratio: number; line: string }[] = [];
const none: string[] = [];
const ratios: number[] = [];
let far = 0;
let asked = 0;
while (asked < pairsAsked) {
  const a = towns[Math.floor(random() * towns.length)]!;
  const near = towns.filter((t) => Math.abs(t.lat - a.lat) < 2.8 && haversineKm(a, t) >= 20 && haversineKm(a, t) <= 300);
  const b = near[Math.floor(random() * near.length)];
  if (!b) continue;
  asked++;
  const straight = haversineKm(a, b);
  const way = roads.way(a, b, abroad);
  const names = `${a.name} (${a.lat.toFixed(3)}, ${a.lon.toFixed(3)}) to ${b.name} (${b.lat.toFixed(3)}, ${b.lon.toFixed(3)})`;
  if (!way) {
    none.push(`${names}: ${Math.round(straight)} km straight`);
    continue;
  }
  if (Math.max(...way.off) > 10) far++;
  const ratio = way.km / straight;
  ratios.push(ratio);
  if (ratio <= MOST) continue;
  const over = way.roads.filter(([, km]) => km > way.km / 12).map(([ref, km]) => `${ref || "-"} ${Math.round(km)}`);
  const cold = roads.way(a, b, winter);
  found.push({ ratio, line: `${ratio.toFixed(2)}  ${names}: ${Math.round(way.km)} km for ${Math.round(straight)}, ${(way.seconds / 3600).toFixed(1)} h${cold && cold.km > way.km + 5 ? `, in winter ${Math.round(cold.km)} km` : ""}; off ${way.off.map((k) => k.toFixed(1)).join("/")}; ${over.join(", ")}` });
}
ratios.sort((x, y) => x - y);
found.sort((x, y) => y.ratio - x.ratio);
const at = (p: number) => ratios[Math.floor(ratios.length * p)]!.toFixed(2);
console.log(`${asked} pairs of ${towns.length} towns: middle ${at(0.5)}, 90 % under ${at(0.9)}, 99 % under ${at(0.99)}; ${found.length} over ${MOST}, ${none.length} without a way, ${far} with an end over 10 km from the road`);
const wrong = [none.length > pairsAsked / 500 && "too many without a way", found.length > pairsAsked / 8 && "too many long ways around", ratios[Math.floor(ratios.length / 2)]! > 1.35 && "the middle one is too long"].filter(Boolean);
for (const n of none) console.log(`none  ${n}`);
for (const f of found) console.log(f.line);
if (wrong.length) {
  console.error(`Not to be used: ${wrong.join("; ")}`);
  process.exitCode = 1;
}
