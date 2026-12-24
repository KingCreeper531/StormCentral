/**
 * Writes the automatic storm outlook: takes the newest HRRR run that's complete, the radar mosaic of now, the last
 * balloons and the airport stations, works out where severe storms are likely in the next hours by the tested formula
 * (research/auto-discussions on the research branch), and writes the numbers as one small JSON file. No AI, no key.
 *
 *   OUTLOOK_FILE   the published outlook.json: nothing happens when it's from the newest run already
<<<<<<< HEAD
 *   OUTLOOK_RUN    a past run to write instead, "2024-05-06T21" (UTC), with the radar and balloons of 70 minutes later
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { gunzipSync } from "node:zlib";
import type { AutoOutlook } from "../src/lib/auto-outlook/types";
import { balloons, CHECKED, hrrr, loaded, modelLayers, radarLayer, runIsIn, stations } from "./load";
import { balloonNear, stationsIn, writeAreas, type Fixed } from "./write";
=======
 *   OUTLOOK_RECORD where to put what's kept of it for the record (record.ts)
 *   OUTLOOK_RUN    a past run to write instead, "2024-05-06T21" (UTC), with the radar and balloons of 70 minutes later
 */
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { gunzipSync } from "node:zlib";
import type { AutoOutlook } from "../src/lib/auto-outlook/types";
import { balloons, CHECKED, hrrr, loaded, modelLayers, radarLayer, runIsIn, stations, Unavailable } from "./load";
import { MAX_AREAS, readAutoOutlook } from "../src/lib/auto-outlook/check";
import BALLOONS from "../src/lib/auto-outlook/balloons.json";
import { fileFor, formulaName, toKeep, type Missing } from "./record";
import { balloonNear, stationsIn, writeAreas, type Fixed, type Written } from "./write";
>>>>>>> origin/main

const HOUR = 3_600_000;

export function readFixed(folder: string): Fixed {
  const text = (name: string) => JSON.parse(readFileSync(join(folder, name), "utf8"));
  const bytes = (name: string) => new Uint8Array(gunzipSync(readFileSync(join(folder, name))));
  // The climatology is kept as steps from one ten days to the next.
  const climate = bytes("climate.bin.gz");
  const map = 44 * 75;
  for (let i = 0; i < climate.length; i++) if (Math.floor(i / map) % 37) climate[i]! += climate[i - map]!;
<<<<<<< HEAD
  return { formula: text("formula.json"), climate, states: bytes("states.bin.gz"), codes: text("codes.json"), balloons: text("balloons.json") };
=======
  return { formula: text("formula.json"), climate, states: bytes("states.bin.gz"), codes: text("codes.json"), balloons: BALLOONS };
>>>>>>> origin/main
}

/** Something worth having, but not worth losing the outlook over. */
async function optional<T>(what: string, load: () => Promise<T>): Promise<T | null> {
  try {
    return await load();
  } catch (err) {
    console.log(`Left out ${what}: ${err instanceof Error ? err.message : err}`);
    return null;
  }
}

<<<<<<< HEAD
export async function writeOutlook(run: Date, now: Date, live: boolean, fixed: Fixed): Promise<AutoOutlook> {
=======
export async function writeOutlook(run: Date, now: Date, live: boolean, fixed: Fixed): Promise<{ outlook: AutoOutlook; written: Written }> {
>>>>>>> origin/main
  const layers = await modelLayers(run);
  // One mosaic after the other: each takes some 300 MB while it's unpacked.
  const seen = await radarLayer("MergedReflectivityQCComposite_00.50", now);
  const mesh = await radarLayer("MESH_Max_60min_00.50", now);
<<<<<<< HEAD
  const { areas, squares } = writeAreas(run, new Map([...layers, ["seen", seen.values], ["mesh", mesh.values]]), fixed);
=======
  const written = writeAreas(run, new Map([...layers, ["seen", seen.values], ["mesh", mesh.values]]), fixed);
  const { areas, squares } = written;
>>>>>>> origin/main
  if (areas.length) {
    await optional("the balloons", async () => {
      const list = await balloons(now);
      if (!list.length) return;
      // The run before the balloon's hour, which didn't know it yet.
      const model = await hrrr(new Date(list[0]!.time.getTime() - HOUR), 1, CHECKED);
      if (model) areas.forEach((a, i) => (a.balloon = balloonNear(squares[i]!, list, model, fixed)));
    });
    // Only the reports of now can be asked for.
    if (live) {
      await optional("the stations", async () => {
        const ahead = Math.max(1, Math.round((now.getTime() - run.getTime()) / HOUR));
        const [list, model] = await Promise.all([stations(now), hrrr(run, ahead, CHECKED)]);
        if (model) areas.forEach((a, i) => (a.stations = stationsIn(squares[i]!, list, model)));
      });
    }
  }
<<<<<<< HEAD
  return {
=======
  const outlook: AutoOutlook = {
>>>>>>> origin/main
    v: 1,
    run: run.toISOString(),
    made: now.toISOString(),
    radar: seen.time.toISOString(),
    from: new Date(run.getTime() + 2 * HOUR).toISOString(),
    to: new Date(run.getTime() + 7 * HOUR).toISOString(),
<<<<<<< HEAD
    areas,
  };
}

async function main() {
  const file = process.env.OUTLOOK_FILE || "outlook/out/outlook.json";
=======
    areas: areas.slice(0, MAX_AREAS),
  };  return { outlook, written };
}

const FILE = process.env.OUTLOOK_FILE || "outlook/out/outlook.json";
/** Beside it, once a run has failed: for which published outlook, and why. */
const TROUBLE = join(dirname(FILE), "trouble.json");
const read = (file: string): unknown => {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null;
  }
};

/** The published outlook. One that can't be read, or from the future, counts as none. */
export function published(raw: unknown, now: number): AutoOutlook | null {
  try {
    const o = readAutoOutlook(raw);
    return Date.parse(o.run) <= now ? o : null;
  } catch {
    return null;
  }
}

/** Without new data for this long, someone should look. The app has said "not available" for a while by then. */
export const TOO_LONG_MS = 6 * HOUR;

export interface Trouble {
  /** The published outlook's run when it began, or "none". */
  since: string;
  kind: "data" | "code";
}

/**
 * What a failed run does. Data that's missing at NOAA is nothing to fix: quiet, until nothing new has come for hours.
 * Then, and for anything else (a file format or a grid that changed), the run fails, which GitHub mails: once, not
 * every hour, so what was mailed is kept until an outlook gets through again.
 */
export function afterFailure(err: unknown, last: AutoOutlook | null, told: unknown, now: number): { fail: boolean; trouble: Trouble | null } {
  const kind = err instanceof Unavailable ? "data" : "code";
  if (kind === "data" && last && now - Date.parse(last.run) <= TOO_LONG_MS) return { fail: false, trouble: null };
  const before = told as Partial<Trouble> | null;
  const trouble: Trouble = { since: last?.run ?? "none", kind };
  const same = before?.since === trouble.since && before.kind === kind;
  return { fail: !same, trouble };
}

const newestRun = (now: number) => new Date((Math.floor(now / HOUR) - 1) * HOUR);

/** An hour without an outlook, for the record: whose fault it was. One nobody noted is ours: the job didn't run or couldn't save. */
export function note(folder: string | undefined, run: Date, why: Missing["why"]) {
  if (!folder) return;
  try {
    const file = join(folder, fileFor(run.toISOString(), true));
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `${JSON.stringify({ v: 1, run: run.toISOString(), why } satisfies Missing)}\n`);
  } catch (err) {
    console.log(`::warning::The missing hour isn't noted: ${err instanceof Error ? err.message : err}`);
  }
}

/** For the record (RECORD.md). Whatever goes wrong here, the outlook itself is out: that hour is a gap. */
function keep(folder: string, data: string, fixed: Fixed, outlook: AutoOutlook, written: Written) {
  try {
    const file = join(folder, fileFor(outlook.run));
    const formula = formulaName(...["formula.json", "climate.bin.gz", "states.bin.gz"].map((f) => readFileSync(join(data, f))));
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `${JSON.stringify(toKeep(outlook, written, formula, fixed.formula.place))}\n`);
  } catch (err) {
    console.log(`::warning::This outlook isn't kept for the record: ${err instanceof Error ? err.message : err}`);
  }
}

async function main() {
>>>>>>> origin/main
  const past = process.env.OUTLOOK_RUN;
  const started = Date.now();
  let now = new Date();
  let run: Date | null = null;
  if (past) {
    run = new Date(`${past}:00:00Z`);
    now = new Date(run.getTime() + 70 * 60_000);
  } else {
<<<<<<< HEAD
    // A run is complete a little over an hour after its time.
    for (let back = 1; back <= 3 && !run; back++) {
      const t = new Date((Math.floor(now.getTime() / HOUR) - back) * HOUR);
      if (await runIsIn(t)) run = t;
    }
    if (!run) throw new Error("None of the last three runs is complete");
    const out = existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as AutoOutlook) : null;
    if (out && Date.parse(out.run) >= run.getTime()) return console.log(`The run of ${run.toISOString()} is out already.`);
  }
  const outlook = await writeOutlook(run, now, !past, readFixed(process.env.OUTLOOK_DATA || "outlook/data"));
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.new`, JSON.stringify(outlook));
  renameSync(`${file}.new`, file);
=======
    const last = published(read(FILE), now.getTime());
    const newest = newestRun(now.getTime());
    if (last && Date.parse(last.run) >= newest.getTime()) return console.log(`The run of ${last.run} is out already.`);
    // A run is complete a little over an hour after its time. Started before that, wait for it.
    const waitUntil = newest.getTime() + 88 * 60_000;
    let there = await runIsIn(newest);
    while (!there && Date.now() < waitUntil) {
      await new Promise((r) => setTimeout(r, 30_000));
      there = await runIsIn(newest);
    }
    now = new Date();
    // An older run may stand in for it: its own hour is missing all the same.
    if (!there) note(process.env.OUTLOOK_RECORD, newest, "data");
    for (let back = 0; back < 3 && !run; back++) {
      const t = new Date(newest.getTime() - back * HOUR);
      if (last && Date.parse(last.run) >= t.getTime()) return console.log(`Nothing newer than the run of ${last.run} yet.`);
      if (back === 0 ? there : await runIsIn(t)) run = t;
    }
    if (!run) throw new Unavailable("None of the last three runs is complete");
  }
  const data = process.env.OUTLOOK_DATA || "outlook/data";
  const fixed = readFixed(data);
  const { outlook, written } = await writeOutlook(run, now, !past, fixed);
  // What the app would refuse isn't published.
  readAutoOutlook(JSON.parse(JSON.stringify(outlook)));
  mkdirSync(dirname(FILE), { recursive: true });
  writeFileSync(`${FILE}.new`, JSON.stringify(outlook));
  renameSync(`${FILE}.new`, FILE);
  rmSync(TROUBLE, { force: true });
  if (process.env.OUTLOOK_RECORD) keep(process.env.OUTLOOK_RECORD, data, fixed, outlook, written);
>>>>>>> origin/main
  console.log(
    `Run ${outlook.run}: ${outlook.areas.length} areas. ${(loaded.bytes / 1e6).toFixed(0)} MB in ${loaded.requests} requests, ${((Date.now() - started) / 1000).toFixed(0)} s, ${(process.resourceUsage().maxRSS / 1024).toFixed(0)} MB of memory at most.`,
  );
}

<<<<<<< HEAD
if (!process.env.VITEST) await main();
=======
if (!process.env.VITEST) {
  const newest = newestRun(Date.now());
  try {
    await main();
  } catch (err) {
    if (process.env.OUTLOOK_RUN) throw err;
    note(process.env.OUTLOOK_RECORD, newest, err instanceof Unavailable ? "data" : "code");
    const { fail, trouble } = afterFailure(err, published(read(FILE), Date.now()), read(TROUBLE), Date.now());
    if (trouble) {
      mkdirSync(dirname(TROUBLE), { recursive: true });
      writeFileSync(TROUBLE, JSON.stringify(trouble));
    }
    if (fail) throw err;
    console.log(`::notice::No new outlook this time, the published one stays: ${err instanceof Error ? err.message : err}`);
  }
}
>>>>>>> origin/main
