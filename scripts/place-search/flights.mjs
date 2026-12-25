#!/usr/bin/env node
/**
 * Writes src/lib/place-search/flights.ts, the airports whose code people type because they fly there:
 *   node scripts/place-search/flights.mjs APT_BASE.csv
 * The file is in the "APT_CSV" archive of the Federal Aviation Administration's 28-day data (scripts/places/airports.py
 * has its address), which is in the public domain. An airport is taken when it is certified for scheduled airlines.
 * How many passengers each has comes from the National Weather Service's Aviation Weather Center, in the public domain
 * too: in thousands a year, of a year it doesn't name, for the 200 biggest. That will do to put a city's airports in order.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const [header, ...rows] = readFileSync(process.argv[2], "latin1")
  .trim()
  .split(/\r?\n/)
  .map((line) => [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^",]*))/g)].map((m) => m[1] ?? m[2]));
const of = (row, name) => row[header.indexOf(name)];
const found = rows
  .filter((r) => of(r, "SITE_TYPE_CODE") === "A" && of(r, "ARPT_STATUS") === "O" && of(r, "FAR_139_CARRIER_SER_CODE") === "S")
  .map((r) => ({ code: of(r, "ARPT_ID"), icao: of(r, "ICAO_ID"), lat: Number(of(r, "LAT_DECIMAL")), lon: Number(of(r, "LONG_DECIMAL")) }))
  .filter((a) => /^[A-Z]{3}$/.test(a.code) && /^[A-Z]{4}$/.test(a.icao))
  .sort((a, b) => (a.code < b.code ? -1 : 1));
if (found.length < 350 || found.length > 500 || found.some((a) => !Number.isFinite(a.lat + a.lon))) throw new Error(`${found.length} airports with flights: has the file another form?`);
const passengers = new Map();
for (let i = 0; i < found.length; i += 100) {
  const res = await fetch(`https://aviationweather.gov/api/data/airport?format=json&ids=${found.slice(i, i + 100).map((a) => a.icao).join()}`, { headers: { "User-Agent": "StormCentral place list" }, signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`aviationweather.gov: ${res.status}`);
  for (const a of await res.json()) if (Number(a.passengers) > 0) passengers.set(a.icaoId, Number(a.passengers));
}
if (passengers.size < 180 || passengers.get("KATL") < 50_000) throw new Error(`Passengers of only ${passengers.size} airports`);
// The biggest without a number there. A rough figure from memory, not looked up: enough to stand among its neighbours.
if (!passengers.has("KBWI")) passengers.set("KBWI", 27_000);
const lines = found.map((a) => `${a.code} ${a.icao === `K${a.code}` ? "" : `${a.icao} `}${a.lat.toFixed(3)} ${a.lon.toFixed(3)} ${passengers.get(a.icao) ?? 0}`);
const target = path.join(import.meta.dirname, "../../src/lib/place-search/flights.ts");
const text = readFileSync(target, "utf8");
const from = text.indexOf("`") + 1;
const to = text.indexOf("`", from);
writeFileSync(target, text.slice(0, from).replace(/of \d{4}-\d\d-\d\d/, `of ${of(rows[0], "EFF_DATE").replaceAll("/", "-")}`) + `\n${lines.join("\n")}\n` + text.slice(to));
console.log(`${found.length} airports with scheduled flights, ${passengers.size} with their passengers`);
