/**
 * Writes the automatic storm outlook: takes the newest HRRR run that's complete, the radar mosaic of now, the last
 * balloons and the airport stations, works out where severe storms are likely in the next hours by the tested formula
 * (research/auto-discussions on the research branch), and writes the numbers as one small JSON file. No AI, no key.
 *
 *   OUTLOOK_FILE   the published outlook.json: nothing happens when it's from the newest run already
 *   OUTLOOK_RUN    a past run to write instead, "2024-05-06T21" (UTC), with the radar and balloons of 70 minutes later
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { gunzipSync } from "node:zlib";
import type { AutoOutlook } from "../src/lib/auto-outlook/types";
import { balloons, CHECKED, hrrr, loaded, modelLayers, radarLayer, runIsIn, stations, Unavailable } from "./load";
import { balloonNear, stationsIn, writeAreas, type Fixed } from "./write";

const HOUR = 3_600_000;

export function readFixed(folder: string): Fixed {
  const text = (name: string) => JSON.parse(readFileSync(join(folder, name), "utf8"));
  const bytes = (name: string) => new Uint8Array(gunzipSync(readFileSync(join(folder, name))));
  // The climatology is kept as steps from one ten days to the next.
  const climate = bytes("climate.bin.gz");
  const map = 44 * 75;
  for (let i = 0; i < climate.length; i++) if (Math.floor(i / map) % 37) climate[i]! += climate[i - map]!;
  return { formula: text("formula.json"), climate, states: bytes("states.bin.gz"), codes: text("codes.json"), balloons: text("balloons.json") };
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

export async function writeOutlook(run: Date, now: Date, live: boolean, fixed: Fixed): Promise<AutoOutlook> {
  const layers = await modelLayers(run);
  // One mosaic after the other: each takes some 300 MB while it's unpacked.
  const seen = await radarLayer("MergedReflectivityQCComposite_00.50", now);
  const mesh = await radarLayer("MESH_Max_60min_00.50", now);
  const { areas, squares } = writeAreas(run, new Map([...layers, ["seen", seen.values], ["mesh", mesh.values]]), fixed);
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
  return {
    v: 1,
    run: run.toISOString(),
    made: now.toISOString(),
    radar: seen.time.toISOString(),
    from: new Date(run.getTime() + 2 * HOUR).toISOString(),
    to: new Date(run.getTime() + 7 * HOUR).toISOString(),
    areas,
  };
}

const FILE = process.env.OUTLOOK_FILE || "outlook/out/outlook.json";
const publishedAt = (file: string) => (existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as AutoOutlook) : null);

async function main() {
  const file = FILE;
  const past = process.env.OUTLOOK_RUN;
  const started = Date.now();
  let now = new Date();
  let run: Date | null = null;
  if (past) {
    run = new Date(`${past}:00:00Z`);
    now = new Date(run.getTime() + 70 * 60_000);
  } else {
    // A run is complete a little over an hour after its time. Started a few minutes before that, wait for it.
    const newest = new Date((Math.floor(now.getTime() / HOUR) - 1) * HOUR);
    const waitUntil = newest.getTime() + 80 * 60_000;
    while (!(await runIsIn(newest)) && Date.now() < waitUntil) await new Promise((r) => setTimeout(r, 30_000));
    now = new Date();
    for (let back = 0; back < 3 && !run; back++) {
      const t = new Date(newest.getTime() - back * HOUR);
      if (await runIsIn(t)) run = t;
    }
    if (!run) throw new Unavailable("None of the last three runs is complete");
    const out = publishedAt(file);
    if (out && Date.parse(out.run) >= run.getTime()) return console.log(`The run of ${run.toISOString()} is out already.`);
  }
  const outlook = await writeOutlook(run, now, !past, readFixed(process.env.OUTLOOK_DATA || "outlook/data"));
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.new`, JSON.stringify(outlook));
  renameSync(`${file}.new`, file);
  console.log(
    `Run ${outlook.run}: ${outlook.areas.length} areas. ${(loaded.bytes / 1e6).toFixed(0)} MB in ${loaded.requests} requests, ${((Date.now() - started) / 1000).toFixed(0)} s, ${(process.resourceUsage().maxRSS / 1024).toFixed(0)} MB of memory at most.`,
  );
}

/** Without data for this long, someone should look: the run fails. */
export const TOO_LONG_MS = 24 * HOUR;

/** Whether a failed run may end quietly: only data was missing, and the published outlook isn't too old. The app hides an old one by itself. */
export function mayPass(err: unknown, published: Pick<AutoOutlook, "run"> | null, now: number): boolean {
  return err instanceof Unavailable && !!published && now - Date.parse(published.run) <= TOO_LONG_MS;
}

if (!process.env.VITEST) {
  try {
    await main();
  } catch (err) {
    if (process.env.OUTLOOK_RUN || !mayPass(err, publishedAt(FILE), Date.now())) throw err;
    console.log(`::warning::No new outlook this time, the published one stays: ${(err as Error).message}`);
  }
}
