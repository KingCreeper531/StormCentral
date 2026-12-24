#!/usr/bin/env node
/**
 * Writes the places the search is measured with (searches.json, positions.json), before anybody has seen an answer:
 * the lines written by hand in written-*.txt, and a draw with a fixed seed from two lists the search isn't made of,
 * the addresses of nursing homes (CMS Provider Information) and of public schools (NCES EDGE geocodes).
 *
 *   node pick-tests.mjs <NH_ProviderInfo.csv> <EDGE_GEOCODE_PUBLICSCH.TXT>
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const here = import.meta.dirname;
const [nursing, schools] = process.argv.slice(2);
if (!nursing || !schools) throw new Error("usage: node pick-tests.mjs <nursing homes csv> <schools txt>");

/** The same draw every time (mulberry32). */
let seed = 20261224;
function random() {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick = (list) => list[Math.floor(random() * list.length)];

function csvLine(line) {
  const out = [];
  for (const m of line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)) out.push((m[1] ?? m[2] ?? "").replace(/""/g, '"'));
  return out;
}
const title = (s) => s.toLowerCase().replace(/(^|[\s'.-])\p{L}/gu, (c) => c.toUpperCase());

const homes = readFileSync(nursing, "latin1").split(/\r?\n/);
const head = csvLine(homes[0]);
const col = (n) => head.indexOf(n);
const facilities = homes
  .slice(1)
  .map(csvLine)
  .map((r) => ({ city: title(r[col("City/Town")] ?? ""), state: r[col("State")], zip: r[col("ZIP Code")], lat: +r[col("Latitude")], lon: +r[col("Longitude")] }));
const schoolLines = readFileSync(schools, "utf8").split(/\r?\n/);
// This list has no line with the names of its columns.
const [CITY, STATE, ZIP, LAT, LON] = [5, 6, 7, 12, 13];
const schoolRows = schoolLines
  .map((l) => l.split("|"))
  .map((r) => ({ city: title(r[CITY] ?? ""), state: r[STATE], zip: (r[ZIP] ?? "").slice(0, 5), lat: +r[LAT], lon: +r[LON] }));
const usable = (list) => list.filter((f) => f.city && f.state && /^\d{5}$/.test(f.zip) && f.lat && f.lon);
const byHome = usable(facilities);
const bySchool = usable(schoolRows);

const written = (file) =>
  readFileSync(path.join(here, file), "utf8")
    .split("\n")
    .reduce(
      (acc, line) => {
        if (line.startsWith("# -- ")) acc.kind = line.slice(5);
        else if (line && !line.startsWith("#")) acc.rows.push({ kind: acc.kind, cells: line.split("|") });
        return acc;
      },
      { kind: "", rows: [] },
    ).rows;

/** One slip of the fingers in the longest word: a letter left out, doubled, swapped with the next, or its neighbour on the keyboard. */
const KEYS = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];
function mistype(name) {
  const words = name.split(" ");
  const w = words.reduce((a, b, i) => (b.length > words[a].length ? i : a), 0);
  const s = words[w];
  const i = 1 + Math.floor(random() * (s.length - 2));
  const kind = Math.floor(random() * 4);
  const row = KEYS.find((r) => r.includes(s[i].toLowerCase()));
  const beside = row ? (row[row.indexOf(s[i].toLowerCase()) + 1] ?? row[row.indexOf(s[i].toLowerCase()) - 1]) : "";
  words[w] =
    kind === 0 ? s.slice(0, i) + s.slice(i + 1) : kind === 1 ? s.slice(0, i) + s[i] + s.slice(i) : kind === 2 ? s.slice(0, i) + s[i + 1] + s[i] + s.slice(i + 2) : s.slice(0, i) + beside + s.slice(i + 1);
  return words.join(" ");
}

const searches = written("written-searches.txt").map(({ kind, cells: [q, lat, lon, km, names, from] }) => ({
  kind, q, lat: +lat, lon: +lon, km: +km, names: names.split("/"), ...(from ? { from: from.split(",").map(Number) } : {}),
}));
/** 300 in all, so that the services are asked no more than that: 200 of the written ones, drawn. */
while (searches.length > 200) searches.splice(Math.floor(random() * searches.length), 1);
const seen = new Set();
function draw(n, kind, list, make, ok = () => true) {
  for (let i = 0; i < n; ) {
    const f = pick(list);
    if (!ok(f) || seen.has(kind + f.city + f.state)) continue;
    seen.add(kind + f.city + f.state);
    searches.push({ kind, lat: +f.lat.toFixed(4), lon: +f.lon.toFixed(4), km: 25, names: [f.city], ...make(f) });
    i++;
  }
}
draw(25, "drawn: town and state", bySchool, (f) => ({ q: `${f.city} ${f.state}` }));
draw(25, "drawn: ZIP code", byHome, (f) => ({ q: f.zip, names: [f.city, f.zip] }));
draw(25, "drawn: town and state, typed wrong", byHome, (f) => ({ q: `${mistype(f.city)} ${f.state}` }), (f) => Math.max(...f.city.split(" ").map((w) => w.length)) >= 6);
// The town alone, by somebody within about 50 km of it.
draw(25, "drawn: town alone, seen from nearby", bySchool, (f) => ({ q: f.city, from: [+(f.lat + (random() - 0.5) * 0.7).toFixed(3), +(f.lon + (random() - 0.5) * 0.9).toFixed(3)] }));

const positions = written("written-positions.txt").map(({ kind, cells: [where, lat, lon, names] }) => ({ kind, where, lat: +lat, lon: +lon, names: names.split("/") }));
for (const [n, list, kind] of [[70, bySchool, "drawn: a town's school"], [43, byHome, "drawn: a town's nursing home"]])
  for (let i = 0; i < n; i++) {
    const f = pick(list);
    // A made-up point 150 to 400 m away, so that nobody's real address is sent anywhere.
    const turn = random() * 2 * Math.PI;
    const far = (0.15 + random() * 0.25) / 111.2;
    const lat = +(f.lat + far * Math.cos(turn)).toFixed(4);
    const lon = +(f.lon + (far * Math.sin(turn)) / Math.cos((f.lat * Math.PI) / 180)).toFixed(4);
    positions.push({ kind, where: `${f.city}, ${f.state}`, lat, lon, names: [f.city], state: f.state });
  }
// Anywhere in the lower 48 states, mostly far from a town. Nobody's address says what is right here; compare.mjs says how they are judged.
for (let i = 0; i < 60; i++) positions.push({ kind: "drawn: anywhere", where: "", lat: +(((Math.asin(0.4384 + random() * (0.7431 - 0.4384)) * 180) / Math.PI).toFixed(4)), lon: +(-124 + random() * 56).toFixed(4), names: [] });

const lines = (list) => `[\n${list.map((x) => `  ${JSON.stringify(x)}`).join(",\n")}\n]\n`;
writeFileSync(path.join(here, "searches.json"), lines(searches));
writeFileSync(path.join(here, "positions.json"), lines(positions));
console.log(searches.length, "searches,", positions.length, "positions");
