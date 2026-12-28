/** What the past tornadoes are made of, fetched once and kept in data/past-tornadoes (not in git): delete it to ask again. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { gunzipSync, inflateRawSync } from "node:zlib";
import type { LatLon } from "../../src/lib/geo";
import type { Part, Survey } from "../../src/lib/past-tornadoes/match";

const KEEP = "data/past-tornadoes";
const DAT = "https://services.dat.noaa.gov/arcgis/rest/services/nws_damageassessmenttoolkit/DamageViewer/FeatureServer/";
const EVENTS = "https://www.ncei.noaa.gov/pub/data/swdi/stormevents/csvfiles/";
const WARNINGS = "https://mesonet.agron.iastate.edu/cgi-bin/request/gis/watchwarn.py?accept=shapefile&limitps=yes&phenomena=TO&significance=W&limit1=yes";
export const EF = ["EF0", "EF1", "EF2", "EF3", "EF4", "EF5"];

/**
 * Storms from here on are left out, and not even asked for: they test forecasts that have not been made public, and what
 * came of them has to stay unknown until then. Only move it on the word of whoever runs those tests.
 */
export const CLOSED_FROM = Date.UTC(2026, 11, 24);

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function get(url: string): Promise<Buffer> {
  let last = "";
  for (let i = 0; i < 5; i++) {
    if (i) await wait(3000 * i);
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(120_000) });
      if (r.ok) return Buffer.from(await r.arrayBuffer());
      last = String(r.status);
      if (r.status < 500 && r.status !== 429) break;
    } catch (e) {
      last = String(e);
    }
  }
  throw new Error(`${last} for ${url}`);
}
async function kept(name: string, make: () => Promise<Buffer | string>): Promise<Buffer> {
  const f = `${KEEP}/${name}`;
  if (!existsSync(f)) {
    mkdirSync(KEEP, { recursive: true });
    writeFileSync(f, await make());
  }
  return readFileSync(f);
}

/** Rows of a CSV whose quotes hold commas and line breaks. */
function* rows(text: string): Generator<string[]> {
  let [row, cell, quoted]: [string[], string, boolean] = [[], "", false];
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') cell += text[(i += 1)];
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ",") [row, cell] = [[...row, cell], ""];
    else if (c === "\n") {
      yield [...row, cell.replace(/\r$/, "")];
      [row, cell] = [[], ""];
    } else cell += c;
  }
}

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const ZONES: Record<string, number> = { AST: 4, EST: 5, EDT: 4, CST: 6, CDT: 5, MST: 7, MDT: 6, PST: 8, PDT: 7, AKST: 9, HST: 10 };
/** "CST-6" → 6. Storm Events is in standard time, also in summer; a few old entries name the other. */
export const behindUtc = (zone: string) => Number(/-(\d+)$/.exec(zone)?.[1] ?? ZONES[zone.trim()] ?? NaN);
/** "20-MAY-13 13:56:00" */
export const eventTime = (s: string, zone: string) => {
  const m = /^(\d+)-([A-Z]{3})-(\d\d) (\d+):(\d+)/.exec(s);
  return m ? Date.UTC(2000 + Number(m[3]), MONTHS.indexOf(m[2]!), Number(m[1]), Number(m[4]), Number(m[5])) + behindUtc(zone) * 3_600_000 : NaN;
};

export interface Entry extends Part {
  town: string;
  state: string;
  zone: number;
}

const eventsOf = (year: number) =>
  kept(`events-${year}.csv.gz`, async () => {
    const names = [...(await get(EVENTS)).toString("latin1").matchAll(new RegExp(`StormEvents_details-ftp_v1\\.0_d${year}_c\\d+\\.csv\\.gz`, "g"))].map((m) => m[0]).sort();
    return get(EVENTS + names.at(-1)!);
  });

/**
 * The last month the record has from all weather offices, "2026-03". They send theirs in at their own pace: where one
 * hasn't yet, a month without a tornado says nothing. Counted by entries of any kind; an office that had some in fewer
 * than half of the year before (Seattle) is quiet, not late.
 */
export async function completeTo(year: number): Promise<string> {
  const months = new Map<string, Set<string>>();
  for (const y of [year - 1, year]) {
    const all = rows(gunzipSync(await eventsOf(y)).toString("latin1"));
    const head = all.next().value as string[];
    const [office, month] = [head.indexOf("WFO"), head.indexOf("BEGIN_YEARMONTH")];
    for (const r of all) if (r[office] && r[month]) months.set(r[office]!, (months.get(r[office]!) ?? new Set()).add(r[month]!));
  }
  const last = [...months.values()].filter((m) => [...m].filter((v) => v.startsWith(String(year - 1))).length >= 6).map((m) => [...m].sort().at(-1)!);
  const first = last.sort()[0]!;
  return `${first.slice(0, 4)}-${first.slice(4)}`;
}

/** Every tornado entry of the official record's year, and those that can't be used (no place or time). */
export async function officialYear(year: number): Promise<{ parts: Entry[]; unusable: number }> {
  const all = rows(gunzipSync(await eventsOf(year)).toString("latin1"));
  const head = all.next().value as string[];
  const parts: Entry[] = [];
  let unusable = 0;
  const at = Object.fromEntries(head.map((h, i) => [h, i]));
  for (const r of all) {
    const v = (k: string) => r[at[k]!] ?? "";
    if (v("EVENT_TYPE") !== "Tornado") continue;
    const zone = v("CZ_TIMEZONE");
    const num = (k: string) => (v(k).trim() ? Number(v(k)) : NaN);
    const p: Entry = {
      id: num("EVENT_ID"),
      from: eventTime(v("BEGIN_DATE_TIME"), zone),
      to: eventTime(v("END_DATE_TIME"), zone),
      start: { lat: num("BEGIN_LAT"), lon: num("BEGIN_LON") },
      end: { lat: num("END_LAT"), lon: num("END_LON") },
      rating: EF.indexOf(v("TOR_F_SCALE").replace(/^F/, "EF")),
      miles: num("TOR_LENGTH"),
      yards: num("TOR_WIDTH"),
      killed: (num("DEATHS_DIRECT") || 0) + (num("DEATHS_INDIRECT") || 0),
      hurt: (num("INJURIES_DIRECT") || 0) + (num("INJURIES_INDIRECT") || 0),
      town: v("BEGIN_LOCATION"),
      state: v("STATE"),
      zone: behindUtc(zone),
      county: `${v("STATE")}-${v("CZ_FIPS")}`,
      month: v("BEGIN_YEARMONTH"),
    };
    if ([p.id, p.from, p.to, p.start.lat, p.start.lon, p.end.lat, p.end.lon, p.miles, p.yards].every(Number.isFinite) && p.to >= p.from) {
      if (p.from < CLOSED_FROM) parts.push(p);
    }
    else unusable++;
  }
  return { parts, unusable };
}

async function ask(layer: number, q: Record<string, string>) {
  const d = JSON.parse((await get(`${DAT}${layer}/query?${new URLSearchParams({ f: "json", outSR: "4326", orderByFields: "objectid", ...q })}`)).toString()) as {
    error?: unknown;
    exceededTransferLimit?: boolean;
    features: { attributes: Record<string, string | number | null>; geometry?: { paths?: [number, number][][]; rings?: [number, number][][] } }[];
  };
  if (d.error) throw new Error(JSON.stringify(d.error));
  return d;
}

/** The end of the last year asked for, or CLOSED_FROM, as the survey's server writes it. */
const before = (last: number) => `timestamp '${new Date(Math.min(Date.UTC(last + 1, 0, 2), CLOSED_FROM)).toISOString().slice(0, 19).replace("T", " ")}'`;

/** The survey's paths. Rating -1: couldn't be rated; -2: not said to be a tornado's. */
export async function surveyPaths(last: number): Promise<Survey[]> {
  const file = await kept("lines.json", async () => {
    const out: Survey[] = [];
    for (let o = 0; ; ) {
      const d = await ask(1, { where: `stormdate<${before(last)}`, outFields: "objectid,stormdate,starttime,efscale,width,last_edited_date", returnGeometry: "true", maxAllowableOffset: "0.0001", geometryPrecision: "5", resultOffset: String(o), resultRecordCount: "1000" });
      for (const { attributes: a, geometry } of d.features) {
        // One in several pieces could be several tornadoes: their order isn't known.
        const pieces = geometry?.paths ?? [];
        out.push({
          id: a.objectid as number,
          from: (a.starttime ?? a.stormdate) as number,
          line: pieces.length === 1 ? pieces[0]!.map(([lon, lat]) => ({ lat, lon })) : [],
          rating: a.efscale === "EFU" || a.efscale === "UNKNOWN" ? -1 : EF.includes(String(a.efscale)) ? EF.indexOf(String(a.efscale)) : -2,
          yards: Number(a.width) > 0 ? Number(a.width) : null,
          edited: Number(a.last_edited_date ?? 0),
        });
      }
      o += d.features.length;
      if (!d.exceededTransferLimit || !d.features.length) return JSON.stringify(out);
    }
  });
  return JSON.parse(file.toString()) as Survey[];
}

/** The survey's rated points: day, place and rating. What was damaged, comments and photos aren't even asked for. */
export async function surveyPoints(last: number): Promise<Map<number, { at: LatLon; rating: number }[]>> {
  const file = await kept("points.json", async () => {
    const ids = (JSON.parse((await get(`${DAT}0/query?where=${encodeURIComponent(`stormdate<${before(last)}`)}&returnIdsOnly=true&f=json`)).toString()) as { objectIds: number[] }).objectIds.sort((a, b) => a - b);
    const parts: string[][] = [];
    for (let i = 0; i < ids.length; i += 2000) parts.push([`objectid>=${ids[i]} and objectid<=${ids[Math.min(i + 1999, ids.length - 1)]} and stormdate<${before(last)}`]);
    const out: [number, number, number, number][] = [];
    await Promise.all(
      [0, 1, 2].map(async () => {
        for (let p; (p = parts.pop()); )
          for (const { attributes: a } of (await ask(0, { where: p[0]!, outFields: "stormdate,lat,lon,efscale", returnGeometry: "false" })).features) {
            const rating = EF.indexOf(String(a.efscale).slice(0, 3));
            if (rating >= 0 && a.stormdate != null && a.lat && a.lon) out.push([Math.floor(Number(a.stormdate) / 86_400_000), Number(a.lat), Number(a.lon), rating]);
          }
      }),
    );
    return JSON.stringify(out);
  });
  const byDay = new Map<number, { at: LatLon; rating: number }[]>();
  for (const [day, lat, lon, rating] of JSON.parse(file.toString()) as [number, number, number, number][]) {
    const list = byDay.get(day);
    if (list) list.push({ at: { lat, lon }, rating });
    else byDay.set(day, [{ at: { lat, lon }, rating }]);
  }
  return byDay;
}

export async function surveyOutlines(where: string): Promise<{ rating: number; ring: LatLon[] }[]> {
  const d = JSON.parse((await kept(`outlines-${where.replace(/\W+/g, "-")}.json`, async () => JSON.stringify((await ask(2, { where, outFields: "efscale", returnGeometry: "true", maxAllowableOffset: "0.0001", geometryPrecision: "5" })).features))).toString()) as Awaited<ReturnType<typeof ask>>["features"];
  return d.map((f) => ({ rating: EF.indexOf(String(f.attributes.efscale)), ring: f.geometry!.rings![0]!.map(([lon, lat]) => ({ lat, lon })) })).filter((o) => o.rating >= 0);
}

function* unzip(zip: Buffer): Generator<{ name: string; data: () => Buffer }> {
  let at = zip.readUInt32LE(zip.lastIndexOf(Buffer.from("PK\x05\x06", "latin1")) + 16);
  while (zip.readUInt32LE(at) === 0x02014b50) {
    const [method, size, n, extra, note, start] = [zip.readUInt16LE(at + 10), zip.readUInt32LE(at + 20), zip.readUInt16LE(at + 28), zip.readUInt16LE(at + 30), zip.readUInt16LE(at + 32), zip.readUInt32LE(at + 42)];
    yield {
      name: zip.toString("latin1", at + 46, at + 46 + n),
      data: () => {
        const from = start + 30 + zip.readUInt16LE(start + 26) + zip.readUInt16LE(start + 28);
        const raw = zip.subarray(from, from + size);
        return method ? inflateRawSync(raw) : raw;
      },
    };
    at += 46 + n + extra + note;
  }
}

/** One outline of a tornado warning and the time it stood: a warning's outline shrinks while it goes on. */
export interface Warned {
  /** Office, number and year: the same for all outlines of one warning. */
  key: string;
  issued: number;
  /** The warning's end in the end. */
  until: number;
  from: number;
  to: number;
  first: boolean;
  ring: LatLon[];
}

const stamp = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8), +s.slice(8, 10), +s.slice(10, 12));

/**
 * Every tornado warning of a year, from the Iowa Environmental Mesonet's archive (a shapefile). With `addsvs`: without it
 * there's only the first outline, which ends at the first update, and a place would seem to have lost its warning.
 */
export async function warningsYear(year: number): Promise<Warned[]> {
  const zip = await kept(`warnings-${year}.zip`, () => get(`${WARNINGS}&addsvs=yes&sts=${year}-01-01T00:00Z&ets=${new Date(Math.min(Date.UTC(year + 1, 0, 1), CLOSED_FROM)).toISOString().slice(0, 16)}Z`));
  const files = Object.fromEntries([...unzip(zip)].map((f) => [f.name.split(".").at(-1)!, f.data]));
  const [dbf, shp] = [files.dbf!(), files.shp!()];
  const [count, head, size] = [dbf.readUInt32LE(4), dbf.readUInt16LE(8), dbf.readUInt16LE(10)];
  const fields: Record<string, [number, number]> = {};
  for (let o = 32, off = 1; dbf[o] !== 13; o += 32) {
    fields[dbf.toString("latin1", o, o + 11).replace(/\0.*$/s, "")] = [off, dbf[o + 16]!];
    off += dbf[o + 16]!;
  }
  const out: Warned[] = [];
  let p = 100;
  for (let i = 0; i < count; i++) {
    const [kind, parts] = [shp.readInt32LE(p + 8), shp.readInt32LE(p + 44)];
    const next = p + 8 + shp.readInt32BE(p + 4) * 2;
    const v = (k: string) => dbf.toString("latin1", head + i * size + fields[k]![0], head + i * size + fields[k]![0] + fields[k]![1]).trim();
    if (kind === 5 && v("PHENOM") === "TO" && v("SIG") === "W" && v("GTYPE") === "P" && !/^(EXP|CAN)$/.test(v("STATUS"))) {
      const n = parts > 1 ? shp.readInt32LE(p + 56) : shp.readInt32LE(p + 48);
      const ring = Array.from({ length: n }, (_, j) => ({ lon: shp.readDoubleLE(p + 52 + parts * 4 + j * 16), lat: shp.readDoubleLE(p + 60 + parts * 4 + j * 16) }));
      out.push({ key: `${v("WFO")}-${v("ETN")}-${year}`, issued: stamp(v("INIT_ISS") || v("ISSUED")), until: stamp(v("EXPIRED")), from: stamp(v("POLY_BEG")), to: stamp(v("POLY_END")), first: v("STATUS") === "NEW", ring });
    }
    p = next;
  }
  return out;
}
