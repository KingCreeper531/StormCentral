/**
 * Holds our own place search and names of positions against the services used before, on searches.json and positions.json:
 *
 *   node scripts/place-search/run.mjs compare <the folder today.mjs wrote> [--misses]
 *
 * A search is right when the place lies within `km` of the one meant and has one of its names. A position is right when
 * its name begins with one of the right names (and has the right state, where there is one).
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { brotliDecompressSync } from "node:zlib";
import { type BdcPlace, placeLabel } from "../../src/lib/place-name";
import { haversineKm } from "../../src/lib/geo";
import { readList } from "../../src/lib/place-search/format";
import { type FoundPlace, placeSearch } from "../../src/lib/place-search/search";
import { nameKey } from "../../src/lib/place-search/text";
import { ownPlaceName } from "../../src/lib/server/place-search";

interface Search { kind: string; q: string; lat: number; lon: number; km: number; names: string[]; from?: [number, number] }
interface Position { kind: string; where: string; lat: number; lon: number; names: string[]; state?: string }
type Kept<T> = Record<string, { ms: number; answer: T }>;

const [folder, ...flags] = process.argv.slice(2);
const misses = flags.includes("--misses");
const read = <T>(file: string) => JSON.parse(readFileSync(file, "utf8")) as T;
const here = (f: string) => path.join(import.meta.dirname, f);
const searches = read<Search[]>(process.env.SEARCHES ?? here("searches.json"));
const positions = read<Position[]>(process.env.POSITIONS ?? here("positions.json"));
const kept = <T>(f: string) => (folder && existsSync(path.join(folder, f)) ? read<Kept<T>>(path.join(folder, f)) : {});
const today = kept<{ results?: { name: string; admin1?: string; latitude: number; longitude: number }[] }>("searches.json");
const todayNames = kept<BdcPlace>("positions.json");

const { search } = placeSearch(await readList(brotliDecompressSync(readFileSync(here("../../src/lib/place-search/data/search.br")))));
const bare = (s: string) => nameKey(s).replace(/ (?:county|parish|airport|international|city)$/g, "").replace(/^the /, "");
const sameName = (a: string, b: string) => {
  const [x, y] = [bare(a), bare(b)];
  return x === y || ` ${x} `.includes(` ${y} `) || ` ${y} `.includes(` ${x} `) || x.replace(/ /g, "") === y.replace(/ /g, "");
};
const right = (s: Search, p: { name: string; lat: number; lon: number }) => haversineKm(s, p) <= s.km && s.names.some((n) => sameName(p.name, n));

interface Tally { n: number; first: number; five: number }
const table = new Map<string, { own: Tally; today: Tally; both: number }>();
const row = (k: string) => table.get(k) ?? table.set(k, { own: { n: 0, first: 0, five: 0 }, today: { n: 0, first: 0, five: 0 }, both: 0 }).get(k)!;
function count(t: Tally, at: number) {
  t.n++;
  if (at === 0) t.first++;
  if (at >= 0 && at < 5) t.five++;
}
const times: number[] = [];
const waits: number[] = [];
search("warm up");
for (const s of searches) {
  const near = s.from ? { lat: Math.round(s.from[0] * 2) / 2, lon: Math.round(s.from[1] * 2) / 2 } : null;
  const begun = performance.now();
  const own = search(s.q.trim(), near);
  times.push(performance.now() - begun);
  const at = own.findIndex((p) => right(s, p));
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(s.q.trim())}&count=8&language=en&format=json`;
  const asked = today[url];
  const theirs = (asked?.answer.results ?? []).map((r) => ({ name: r.name, region: r.admin1, lat: r.latitude, lon: r.longitude }));
  const theirAt = theirs.findIndex((p) => right(s, p));
  if (asked) waits.push(asked.ms);
  for (const k of [s.kind, "ALL"]) {
    count(row(k).own, at);
    if (asked) count(row(k).today, theirAt);
  }
  const show = (p?: Pick<FoundPlace, "name" | "lat" | "lon"> & { region?: string }) => (p ? `${p.name}, ${p.region} (${p.lat.toFixed(2)}, ${p.lon.toFixed(2)})` : "nothing");
  if (misses && (at !== 0 || (asked && theirAt !== 0))) console.log(`${at === 0 ? "ours right  " : at > 0 && at < 5 ? `ours no. ${at + 1}  ` : "ours WRONG  "}${asked ? (theirAt === 0 ? "today right" : `today ${theirAt < 0 ? "WRONG" : `no. ${theirAt + 1}`}`) : ""} | ${s.q}${s.from ? ` from ${s.from}` : ""} → ours: ${show(own[0])}${asked ? `; today: ${show(theirs[0])}` : ""}`);
}
const pct = (a: number, n: number) => (n ? `${a}/${n} (${Math.round((100 * a) / n)} %)` : "-");
const at = (list: number[], p: number) => [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(p * list.length))]?.toFixed(1) ?? "-";
console.log("\nSEARCHES\tours first\tours in five\ttoday first\ttoday in five");
for (const [k, t] of table) console.log([k, pct(t.own.first, t.own.n), pct(t.own.five, t.own.n), pct(t.today.first, t.today.n), pct(t.today.five, t.today.n)].join("\t"));
console.log(`Ours, in this process: half within ${at(times, 0.5)} ms, 95 % within ${at(times, 0.95)} ms, slowest ${at(times, 1)} ms. Today's, over the network from here: half within ${at(waits, 0.5)} ms, 95 % within ${at(waits, 0.95)} ms.`);

/* ---------- Positions ---------- */

table.clear();
const nameTimes: number[] = [];
const nameWaits: number[] = [];
const startsRight = (p: Position, label: string) => {
  const [name, ...of] = label.split(", ");
  return p.names.some((n) => sameName(name!, n)) && !/^\d+ (?:mi|km) /.test(label) && (!p.state || of.at(-1) === p.state);
};
/** "3 mi N of Norman, OK" names the right town too, less well. */
const measured = (p: Position, label: string) => /^\d+ (?:mi|km) \w+ of /.test(label) && p.names.some((n) => sameName(label.replace(/^.* of /, "").split(", ")[0]!, n));
for (const p of positions) {
  const begun = performance.now();
  const own = (await ownPlaceName(p)) ?? "(no name)";
  nameTimes.push(performance.now() - begun);
  const asked = todayNames[`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${p.lat}&longitude=${p.lon}&localityLanguage=en`];
  const theirs = asked ? placeLabel(asked.answer) : "";
  if (asked) nameWaits.push(asked.ms);
  if (!p.names.length) {
    if (misses) console.log(`anywhere ${p.lat}, ${p.lon} | ours: ${own} | today: ${theirs}`);
    continue;
  }
  const [a, b] = [startsRight(p, own), asked && startsRight(p, theirs)];
  for (const k of [p.kind, "ALL"]) {
    count(row(k).own, a ? 0 : measured(p, own) ? 1 : -1);
    if (asked) count(row(k).today, b ? 0 : measured(p, theirs) ? 1 : -1);
  }
  if (misses && (!a || (asked && !b))) console.log(`${a ? "ours right" : "ours other"} ${asked ? (b ? "today right" : "today other") : ""} | ${p.where} (${p.lat}, ${p.lon}) → ours: ${own}; today: ${theirs}`);
}
console.log("\nPOSITIONS\tours right\t(or measured from it)\ttoday right\t(or measured from it)");
for (const [k, t] of table) console.log([k, pct(t.own.first, t.own.n), pct(t.own.five, t.own.n), pct(t.today.first, t.today.n), pct(t.today.five, t.today.n)].join("\t"));
console.log(`Ours, in this process: half within ${at(nameTimes, 0.5)} ms, 95 % within ${at(nameTimes, 0.95)} ms. Today's, over the network from here: half within ${at(nameWaits, 0.5)} ms, 95 % within ${at(nameWaits, 0.95)} ms.`);
