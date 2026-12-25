/**
 * What a rebuilt list of places changes, to be looked at before it is taken (a town's point decides whose warnings
 * somebody gets):
 *
 *   node scripts/place-search/run.mjs difference <the old search.br> [<the new one>] [--all]
 *
 * Places are held against those of the same name, kind and state, the nearest first. "Moved" is by more than 2 km.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { brotliDecompressSync } from "node:zlib";
import { haversineKm } from "../../src/lib/geo";
import { KIND, readList } from "../../src/lib/place-search/format";

const [before, after] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const all = process.argv.includes("--all");
if (!before) throw new Error("usage: node scripts/place-search/run.mjs difference <the old search.br> [<the new one>] [--all]");
const FAR_KM = 2;
/** Less is the rounding in the file. */
const SAME_KM = 0.01;
const kinds = Object.keys(KIND) as (keyof typeof KIND)[];

interface Place { lat: number; lon: number; weight: number }
async function read(file: string) {
  const list = await readList(new Uint8Array(brotliDecompressSync(readFileSync(file))));
  const places = new Map<string, Place[]>();
  for (let c = 0; c + 1 < list.cells.length; c++)
    for (let i = list.cells[c]!; i < list.cells[c + 1]!; i++) {
      const r = list.head.regions[list.region(i)]!;
      const kind = kinds.find((k) => KIND[k] === list.kind[i])!;
      const id = [kind, r.cc === "US" ? "US" : "abroad", `${list.name(i)}, ${r.short || r.name}${r.cc === "US" ? "" : ` (${r.cc})`}`].join("\t");
      places.set(id, [...(places.get(id) ?? []), { lat: Math.floor(c / 360) - 90 + list.lat(i) / 65_536, lon: (c % 360) - 180 + list.lon(i) / 65_536, weight: list.weight[i]! }]);
    }
  const zips = new Map([...list.zip].map((z, i) => [z, { lat: Math.floor(list.zipCell(i) / 360) - 90 + list.zipLat(i) / 65_536, lon: (list.zipCell(i) % 360) - 180 + list.zipLon(i) / 65_536, name: list.name(list.zipName(i)) }]));
  return { places, zips };
}

const [was, is] = [await read(before), await read(after ?? path.join(import.meta.dirname, "../../src/lib/place-search/data/search.br"))];
const sums = new Map<string, { same: number; nudged: number; moved: string[]; come: string[]; gone: string[]; weighed: number }>();
const spot = (p: { lat: number; lon: number }) => `${p.lat.toFixed(4)}, ${p.lon.toFixed(4)}`;
for (const id of new Set([...was.places.keys(), ...is.places.keys()])) {
  const [kind, where, name] = id.split("\t") as [string, string, string];
  const key = `${kind}, ${where}`;
  const s = sums.get(key) ?? { same: 0, nudged: 0, moved: [], come: [], gone: [], weighed: 0 };
  sums.set(key, s);
  const [old, now] = [[...(was.places.get(id) ?? [])], [...(is.places.get(id) ?? [])]];
  const pairs = old.flatMap((a) => now.map((b) => ({ a, b, km: haversineKm(a, b) }))).sort((x, y) => x.km - y.km);
  const done = new Set<Place>();
  for (const { a, b, km } of pairs) {
    if (done.has(a) || done.has(b)) continue;
    done.add(a).add(b);
    if (km > FAR_KM) s.moved.push(`${name}: ${km.toFixed(1)} km, ${spot(a)} to ${spot(b)}`);
    else if (km > SAME_KM) s.nudged++;
    else s.same++;
    if (a.weight !== b.weight) s.weighed++;
  }
  for (const b of now) if (!done.has(b)) s.come.push(`${name} at ${spot(b)}`);
  for (const a of old) if (!done.has(a)) s.gone.push(`${name} at ${spot(a)}`);
}
for (const [key, s] of [...sums].sort()) {
  console.log(`${key}: ${s.same} the same, ${s.nudged} moved up to ${FAR_KM} km, ${s.moved.length} further, ${s.come.length} come, ${s.gone.length} gone, ${s.weighed} weigh something else`);
  for (const [what, list] of [["moved", s.moved], ["comes", s.come], ["gone", s.gone]] as const) for (const line of all ? list : list.slice(0, 15)) console.log(`  ${what}: ${line}`);
}
let zipMoved = 0;
let zipOther = 0;
for (const [z, p] of is.zips) {
  const o = was.zips.get(z);
  if (o && haversineKm(o, p) > SAME_KM) zipMoved++;
  if (o?.name !== p.name) zipOther++;
}
console.log(`ZIP codes: ${was.zips.size} before, ${is.zips.size} now, ${zipMoved} moved, ${zipOther} new or of another town`);
