/**
 * Once a day: counts the days whose reports are in, by the rules in RECORD.md, and writes what the page reads.
 *
 *   RECORD_DIR   the outlook-record-data branch: outlooks/<day>/, counts/<day>.json, record.json
 *   RECORD_OUT   where the new files go
 *   RECORD_LATE  a file that's written when someone should look, with what for: the run fails then
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { gunzipSync } from "node:zlib";
import { FIRST_DAY, type OutlookRecord } from "../src/lib/auto-outlook/record-file";
import { countDay, DAY, endOf, HOUR, noCount, noTally, readKept, readReports, recordOf, startOf, type DayCount, type Report } from "./count";
import { get } from "./load";
import { fileFor, type Kept } from "./record";

/** Reports are read from this long after a day's last hours, and for the last time after the second. */
const FIRST = 3 * DAY;
const LAST = 10 * DAY;
/** A day this long overdue isn't a source that's down for a moment: the run fails, which mails, once for all the days of one outage. */
const LATE = 3 * DAY;
/** Then a day still without reports is named as not counted, and one that was counted stays as it is. One with a damaged file is tried until it works. */
const GIVE_UP = 14 * DAY;

const read = (file: string): unknown => JSON.parse(readFileSync(file, "utf8"));

const dayBefore = (day: string) => new Date(startOf(day) - DAY).toISOString().slice(0, 10);

/** Which days are to be counted now: every one that's due and not fixed yet. A saved one that can't be read is counted again. */
export function due(saved: ReadonlyMap<string, DayCount>, now: number): string[] {
  const out: string[] = [];
  for (let t = startOf(FIRST_DAY); ; t += DAY) {
    const day = new Date(t).toISOString().slice(0, 10);
    if (endOf(day) + FIRST > now) return out;
    if (!saved.get(day)?.fixed) out.push(day);
  }
}

/** What was kept of a day. A file that can't be read is a gap of ours. */
export function keptOf(folder: string, day: string): { outlooks: Kept[]; missingData: number } {
  const outlooks: Kept[] = [];
  let missingData = 0;
  for (let h = 0; h < 24; h++) {
    const run = new Date(startOf(day) + h * HOUR).toISOString();
    const [file, note] = [join(folder, fileFor(run)), join(folder, fileFor(run, true))];
    try {
      if (existsSync(file)) {
        const k = readKept(read(file));
        if (k.run !== run) throw new Error(`It's of ${k.run}`);
        outlooks.push(k);
      } else if (existsSync(note) && (read(note) as { why?: unknown }).why === "data") missingData++;
    } catch (err) {
      console.log(`::warning::${run} counts as missing: ${err instanceof Error ? err.message : err}`);
    }
  }
  return { outlooks, missingData };
}

/** Has every number of a tally, so that the sums can't trip over it. */
const SHAPE = JSON.stringify(noTally()).replace(/\d+/g, "0");
const whole = (t: unknown) => (JSON.stringify(t) ?? "").replace(/\d+(\.\d+)?/g, "0") === SHAPE;

/** The counted days. `damaged` gets those that have a file which can't be used: they were counted once, so they're never given up. */
export function savedDays(folder: string, damaged = new Set<string>()): Map<string, DayCount> {
  const out = new Map<string, DayCount>();
  if (!existsSync(join(folder, "counts"))) return out;
  for (const name of readdirSync(join(folder, "counts"))) {
    try {
      const d = read(join(folder, "counts", name)) as DayCount;
      if (d.v !== 1 || `${d.day}.json` !== name || !Array.isArray(d.counts) || !d.counts.every((c) => [c?.ours, c?.simple].every((x) => whole(x?.tested) && whole(x?.between)))) throw new Error("not a day's count");
      out.set(d.day, d);
    } catch (err) {
      damaged.add(name.slice(0, 10));
      console.log(`::warning::counts/${name} is made again: ${err instanceof Error ? err.message : err}`);
    }
  }
  return out;
}

async function reportsOf(day: string): Promise<Report[]> {
  // From an hour earlier, so that a repeat just after the start is known as one.
  const [from, to] = [startOf(day) + HOUR, endOf(day)].map((t) => `${new Date(t).toISOString().slice(0, 16)}Z`);
  const b = await get(`https://mesonet.agron.iastate.edu/cgi-bin/request/gis/lsr.py?wfo=ALL&sts=${from}&ets=${to}&justcsv=yes`);
  if (!b) throw new Error("There's no list of storm reports");
  return readReports(new TextDecoder().decode(b));
}

/** Loads through `load`, so that a test can stand in for IEM. Returns the files to save and what someone should look at. */
export async function judge(folder: string, land: Uint8Array, now: number, load: (day: string) => Promise<Report[]>): Promise<{ files: Map<string, string>; look: string | null }> {
  const damaged = new Set<string>();
  const saved = savedDays(folder, damaged);
  const files = new Map<string, string>();
  let late: string | null = null;
  for (const day of due(saved, now)) {
    try {
      const { outlooks, missingData } = keptOf(folder, day);
      const count = countDay(day, outlooks, missingData, await load(day), land, now >= endOf(day) + LAST);
      saved.set(day, count);
      files.set(`counts/${day}.json`, `${JSON.stringify(count)}\n`);
      console.log(`${day}: ${outlooks.length} outlooks, ${count.reports.length} reports${count.fixed ? ", fixed" : ""}`);
    } catch (err) {
      // It stays as it was; the next run tries again. The days after it may well work.
      const why = err instanceof Error ? err.message : String(err);
      console.log(`::warning::${day} isn't counted this time: ${why}`);
      const old = saved.get(day);
      if (now >= endOf(day) + GIVE_UP && !damaged.has(day)) {
        const last = old ? { ...old, fixed: true } : noCount(day, why.slice(0, 200));
        saved.set(day, last);
        files.set(`counts/${day}.json`, `${JSON.stringify(last)}\n`);
      } else if (!old && now > endOf(day) + FIRST + LATE) late ??= day;
    }
  }
  const landSquares = land.reduce((n, s) => n + (s ? 1 : 0), 0);
  let before: OutlookRecord | null = null;
  try {
    before = read(join(folder, "record.json")) as OutlookRecord;
  } catch {
    // The first time there's none.
  }
  // The days without reports before the late one belong to the same outage. Once one of them was mailed, that's enough.
  let since = late;
  const without = (day: string) => day >= FIRST_DAY && (!saved.has(day) || !!saved.get(day)!.failed);
  for (let d = late && dayBefore(late); d && without(d); d = dayBefore(d)) since = d;
  const told = since ?? undefined;
  let look = since && before?.told !== since ? `${late} still isn't counted` : null;
  const record = recordOf([...saved.values()], landSquares, new Date(now).toISOString(), before);
  // Said once: from then on the last record has it.
  const failed = record.versions[0];
  if (failed?.stop && !before?.versions?.some((v) => v.formula === failed.formula && v.stop)) look = "By its rules the storm outlook has failed in real use: switch it off (outlook/RECORD.md)";
  files.set("record.json", `${JSON.stringify({ ...record, told })}\n`);
  return { files, look };
}

if (!process.env.VITEST) {
  const land = new Uint8Array(gunzipSync(readFileSync("outlook/data/states.bin.gz")));
  const { files, look } = await judge(process.env.RECORD_DIR!, land, Date.now(), reportsOf);
  for (const [name, text] of files) {
    const file = join(process.env.RECORD_OUT!, name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
  }
  if (look && process.env.RECORD_LATE) writeFileSync(process.env.RECORD_LATE, look);
}
