/**
 * Holds Radar's sentence against what airports reported within the last hour or so: does it tell of the rain or snow that fell there?
 *
 *   npm run check:sentence              24 airports, and the shares of all
 *   npm run check:sentence -- --places 40
 *   npm run check:sentence -- --own     with the airport's own report, as somebody beside it gets it
 *
 * The archive gets many reports late, so it goes back to the latest moment that has plenty, and to the radar picture of
 * that minute.
 *
 * An airport's own report is held back from its sentence otherwise, or it would answer for itself. No key and no
 * browser: the airports' reports of the lower 48 come from Iowa State University's public archive in one question,
 * NOAA's radar mosaic from its public files (a list and two files of 1 to 4 MB). Each is asked for once, and what
 * came is used again for five minutes, however often this runs. Nothing is asked twice when it fails.
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { MRMS_BUCKET, NOAA_MAPS, readMap } from "../../mosaic/noaa";
import { fallingIn, isWetThere } from "../../src/lib/aviation/now";
import { haversineKm } from "../../src/lib/geo";
import { translator } from "../../src/lib/i18n/core";
import { farFromRadar } from "../../src/lib/radar/areas";
import { airportsOf, momentOf, reportTimes, sentenceAt, TOLD, toldBy, type Airport, type Scans, type Told } from "./check";

const MIN = 60_000;
/** What came is used again for this long. */
const KEEP_MS = 5 * MIN;
/** How far back it may go. */
const BACK_MS = 75 * MIN;
/** So many reports are plenty. */
const PLENTY = 400;
/** A report this much older than the picture isn't about the same moment. */
const FRESH_MS = 13 * MIN;
/** Places without rain or snow are taken from this near to some: elsewhere the sentence has nothing to get wrong. */
const EDGE_KM = 70;

const { values, positionals } = parseArgs({ allowPositionals: true, options: { places: { type: "string", default: "24" }, own: { type: "boolean", default: false } } });
const places = Number(values.places);
if (!positionals[0] || !Number.isInteger(places) || places < 1) throw new Error("usage: npm run check:sentence -- [--places 24] [--own]");
const dir = positionals[0];
mkdirSync(dir, { recursive: true });

/** One question, whose answer is kept under a name. */
async function ask(name: string, url: string): Promise<Buffer> {
  const file = path.join(dir, name);
  if (existsSync(file) && Date.now() - statSync(file).mtimeMs < KEEP_MS) return readFileSync(file);
  const stop = (why: string): never => {
    console.error(`${new URL(url).host} ${why}. Try again in a few minutes.`);
    process.exit(1);
  };
  const res = await fetch(url, { signal: AbortSignal.timeout(90_000) }).catch(() => stop("doesn't answer"));
  if (!res.ok) stop(`answered ${res.status}`);
  const body = Buffer.from(await res.arrayBuffer().catch(() => stop("stopped halfway")));
  writeFileSync(file, body);
  return body;
}

const utc = (ms: number) => new Date(ms).toISOString();
const started = Date.now();

const reports = new URLSearchParams([["data", "tmpf"], ["data", "metar"], ["sts", utc(started - BACK_MS - 80 * MIN)], ["ets", utc(started + 2 * MIN)], ["tz", "Etc/UTC"], ["format", "onlycomma"], ["latlon", "yes"], ["report_type", "3"], ["report_type", "4"]]);
const csv = (await ask("airports.csv", `https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?${reports}`)).toString("utf8");

const folder = `CONUS/${NOAA_MAPS.base}/`;
const nameAt = (ms: number) => `${folder}${utc(ms).slice(0, 10).replaceAll("-", "")}/MRMS_${NOAA_MAPS.base}_${utc(ms).slice(0, 19).replaceAll(/[-:]/g, "").replace("T", "-")}`;
const list = (await ask("maps.xml", `${MRMS_BUCKET}/?${new URLSearchParams({ "list-type": "2", prefix: folder, "start-after": nameAt(started - BACK_MS - 20 * MIN) })}`)).toString("utf8");
const maps = [...list.matchAll(/<Key>([^<]*_(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)\.grib2\.gz)<\/Key>/g)].map(([, key, y, mo, d, h, mi, s]) => ({ key: key!, time: Date.UTC(+y!, +mo! - 1, +d!, +h!, +mi!, +s!) }));
const now = momentOf(maps.map((m) => m.time).filter((time) => time >= started - BACK_MS), reportTimes(csv), FRESH_MS, PLENTY);
const newest = maps.find((m) => m.time === now);
if (!now || !newest) {
  console.error("There's no radar picture, or no report to hold it against. Try again in a few minutes.");
  process.exit(1);
}
const airports = airportsOf(csv, now);
// Like the app: how it moves is seen from one about a quarter of an hour older.
const older = maps.filter((m) => m.time < now).sort((a, b) => Math.abs(newest.time - a.time - 15 * MIN) - Math.abs(newest.time - b.time - 15 * MIN))[0];
const map = async (m: { key: string }, name: string) => readMap(new Uint8Array(await ask(`${m.key.slice(-24, -9)}-${name}`, `${MRMS_BUCKET}/${m.key}`)));
const scans: Scans = { newer: await map(newest, "newer.gz"), older: older && (await map(older, "older.gz")), gapMin: older ? (newest.time - older.time) / MIN : 1, ageMin: 0 };

const t = translator("en");
const falls = (a: Airport) => a.falls.split(" ").some((token) => isWetThere(fallingIn(token)));
const inside = (a: Airport) => a.lat > 24 && a.lat < 49.5 && a.lon > -125.5 && a.lon < -66 && !farFromRadar(a);
const fresh = airports.filter((a) => now - a.at < FRESH_MS && inside(a));
const wet = fresh.filter(falls);
const say = (a: Airport, s: Scans) => sentenceAt(a, s, values.own ? airports : airports.filter((b) => b.id !== a.id), now, t);

const shuffled = <T>(all: readonly T[]) => all.map((x) => [Math.random(), x] as const).sort((a, b) => a[0] - b[0]).map(([, x]) => x);
/** Three of four with rain or snow, ice first and then as much snow as rain. */
const pick = () => {
  const [ice, snow, rain] = [/FZ/, /SN|SG|IC|PL|GS/, /./].map((kind, i, all) => shuffled(wet.filter((a) => kind.test(a.falls) && !all.slice(0, i).some((k) => k.test(a.falls)))));
  const some = ice!.slice(0, Math.ceil(places / 12));
  const n = Math.round(places * 0.75);
  for (let i = 0; some.length < n && i < wet.length; i++) some.push(...[snow![i], rain![i]].filter((a) => a !== undefined));
  const dry = shuffled(fresh.filter((a) => !falls(a) && wet.some((b) => haversineKm(a, b) < EDGE_KM)));
  return [...some.slice(0, n), ...dry.slice(0, places - Math.min(n, some.length))];
};

console.log(`Radar picture ${utc(newest.time).slice(11, 16)} UTC (${Math.round((started - newest.time) / MIN)} minutes ago), ${fresh.length} airports with a report under ${FRESH_MS / MIN} minutes old, ${wet.length} of them with rain or snow.\n`);
for (const a of pick()) {
  const said = say(a, scans);
  const right = falls(a) ? (toldBy(said) === "nothing" ? "MISSED" : "told") : toldBy(said) === "here" ? "DRY" : "";
  console.log(`${a.id}  ${(a.falls || "-").padEnd(7)} ${(a.temp == null ? "" : `${Math.round(a.temp)} °C`).padStart(6)}  ${right.padEnd(6)}  ${said.text}`);
}

// Of all of them, without the motion: it doesn't change what's said about the place itself.
const count = new Map<Told, { all: number; wet: number }>(TOLD.map((k) => [k, { all: 0, wet: 0 }]));
for (const a of fresh) {
  const n = count.get(toldBy(say(a, { ...scans, older: undefined })))!;
  n.all++;
  if (falls(a)) n.wet++;
}
const share = (n: number, of: number) => (of ? `${Math.round((100 * n) / of)} %`.padStart(5) : "    -");
console.log(`\nAll ${fresh.length}: what the sentence says of the place, how often, how often that airport reports rain or snow then, and of the ${wet.length} with rain or snow how many are told so`);
for (const [told, n] of count) console.log(`${told.padEnd(9)} ${String(n.all).padStart(5)}  ${share(n.wet, n.all)}  ${share(n.wet, wet.length)}`);
console.log("\nARCHITECTURE.md (\"Faint echo\") has the shares it was made from. One moment is one kind of weather: a few points off is chance.");
