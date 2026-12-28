/**
 * Keeps the runs on the disk up to date, for the process that answers (serve.ts) to read. It has a process of its own,
 * so that loading can come after everything else on the server, and it stops while the app is being built: a load that's
 * cut off starts again later, and the last good run stays.
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { keptSquares } from "./grid";
import { loadHeights } from "./heights";
import { FIRST, HRRR_SHORT, hrrrIsOut, hrrrReach, isOut, loadRun, type RunInfo, runName, runsIn, updateIsOut } from "./load";
import { note } from "./log";
import { loadSky, Sky } from "./sky";
import { Run } from "./store";
import { loadTerrain, Terrain } from "./terrain";

const HOUR = 3_600_000;
/** The Blend runs every hour; these are loaded whole, in UTC. */
export const EVERY_H = 3;
/**
 * The hours between two whole runs that get an update: both, or with FORECAST_UPDATES=1 only the second. That saves 4 GB
 * a day, and costs 0.03 °F in the next six hours and under 0.01 after (proof/README.md).
 */
const UPDATES = process.env.FORECAST_UPDATES === "1" ? [2] : [1, 2];
/** The newest hour that gets one, by the time it is now. */
export const updateHour = (now: number, updates: readonly number[] = UPDATES) => {
  let hour = Math.floor((now - UPDATE_AFTER) / HOUR);
  while (!updates.includes(hour % EVERY_H)) hour--;
  return hour * HOUR;
};
/** The GFS's runs, and the HRRR's that go two days. */
export const LONG_H = 6;
/** The Blend is out about 70 minutes after its hour, the HRRR about 85 or 110: that one is waited for until `NOT_LATER`. */
const OUT_AFTER = 65 * 60_000;
const NOT_LATER = 150 * 60_000;
/** The first 36 hours of any hour's Blend are out after 45 minutes, that hour's HRRR after about 85: later than this it's done without. */
const UPDATE_AFTER = 80 * 60_000;
const UPDATE_NOT_LATER = 120 * 60_000;
/** Whole runs that are kept: the one in use and the one before it. */
const WHOLE = 2;
/** The first hours of older ones, for yesterday. */
const PAST = 54 * HOUR;
/** How the files are laid out. Others are thrown away and loaded again. */
const FORMAT = "2";
const CHECK_EVERY = 5 * 60_000;
/** After so many failed tries of the same load, how long until the next: what fails again and again shouldn't download gigabytes each time. Any other waits an hour at most, so a trouble that's over is noticed soon. */
export const againAfter = (failed: number) => [15, 30, 60, 180][Math.min(failed, 4) - 1]! * 60_000;
/** The app's update script runs for a second every five minutes to look for a new version; longer is a build. */
const BUILD_FROM = 10_000;

export const terrainIn = (dir: string) => path.join(dir, "terrain");
export const skyIn = (dir: string) => path.join(dir, "sky");
export const heightsIn = (dir: string) => path.join(dir, "heights");
export const stateIn = (dir: string) => path.join(dir, "state.json");
/**
 * Throws away what this version of the program can't use: files laid out another way, or for other squares, as after a
 * correction of the outline of the US (src/lib/us-outline.ts).
 */
export async function makeReady(dir: string): Promise<void> {
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, "format");
  const mine = `${FORMAT} ${createHash("sha256").update(new Uint8Array(keptSquares().buffer)).digest("hex").slice(0, 16)}`;
  if ((await readFile(file, "utf8").catch(() => null)) === mine) return;
  for (const f of await readdir(dir)) if (/^\d{10}|^(terrain|sky)$/.test(f)) await rm(path.join(dir, f), { recursive: true, force: true });
  await writeFile(file, mine);
}

/** What the loader is doing, for /status. */
export interface State {
  loading: string | null;
  trouble: string | null;
}

export const say = (s: string) => console.log(`${new Date().toISOString()} ${s}`);
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const beganOf = (name: string) => Date.UTC(+name.slice(0, 4), +name.slice(4, 6) - 1, +name.slice(6, 8), +name.slice(8, 10));

export type Job = "load" | "update" | "past";

/** One load, in a process that ends with it, so that its memory is free again. */
export async function runJob(what: Job, dir: string, began: number, script: string): Promise<void> {
  await mkdir(dir, { recursive: true });
  const lastLine = (line: string) => line.startsWith(runName(began)) && say(line);
  const start = performance.now();
  /** Its own line in the log; one that failed or was cut off gets it from the loader. */
  const loaded = (run: RunInfo) => note(dir, "loads", { what, run: runName(began), megabytes: run.megabytes, ...(run.gaps && { gaps: run.gaps }), seconds: Math.round((performance.now() - start) / 1000), memoryMb: Math.round(process.resourceUsage().maxRSS / 1024) });
  if (what === "update") return await loaded(await loadRun(began, dir, script, lastLine, "update"));
  if (what === "past") {
    for (let run = (Math.ceil(began / (LONG_H * HOUR)) - 1) * LONG_H * HOUR; run > began - PAST + LONG_H * HOUR; run -= LONG_H * HOUR) {
      if (!existsSync(path.join(dir, runName(run))) && (await isOut(run))) await loadRun(run, dir, script, () => {}, "first");
    }
    return;
  }
  // Missing, or cut short.
  if (!(await Terrain.open(terrainIn(dir)))) await loadTerrain(terrainIn(dir));
  await loadHeights(heightsIn(dir));
  if (!existsSync(path.join(dir, runName(began)))) await loaded(await loadRun(began, dir, script, lastLine));
  // The forecast is good without it; the GFS is out later than the Blend, so it's the run before.
  const have = await Sky.open(skyIn(dir));
  for (const back of [0, LONG_H, 2 * LONG_H]) {
    const run = Math.floor(began / (LONG_H * HOUR)) * LONG_H * HOUR - back * HOUR;
    if (have && have.began >= run) break;
    try {
      await loadSky(run, skyIn(dir));
      break;
    } catch (err) {
      say(String(err));
    }
  }
}

/** Whether a shell runs this script. (Not by the script's lock: in a container the kernel doesn't list one whose taker, `flock`, has ended.) */
export function isRunning(script: string): boolean {
  for (const pid of readdirSync("/proc")) {
    if (!/^\d+$/.test(pid)) continue;
    try {
      const [shell, ...args] = readFileSync(`/proc/${pid}/cmdline`, "utf8").split("\0");
      if (/(^|\/)(ba|da)?sh$/.test(shell!) && args.includes(script)) return true;
    } catch {
      // It has just ended.
    }
  }
  return false;
}

/** Runs until it's stopped. `yieldTo`: the script that builds the app. */
export async function keepLoaded(dir: string, script: string, yieldTo: string | null): Promise<never> {
  await makeReady(dir);
  // What went wrong last stays until a load goes through, also when this was started again since.
  const { trouble } = await readFile(stateIn(dir), "utf8").then((s) => JSON.parse(s) as State).catch((): Partial<State> => ({}));
  const state: State = { loading: null, trouble: trouble ?? null };
  const tell = async (change: Partial<State>) => {
    Object.assign(state, change);
    await writeFile(`${stateIn(dir)}.part`, JSON.stringify(state));
    await rename(`${stateIn(dir)}.part`, stateIn(dir));
  };
  const clear = async () => {
    for (const f of await readdir(dir)) if (/^\d.*\.part$|^(terrain|sky)\.part$/.test(f)) await rm(path.join(dir, f), { recursive: true, force: true });
  };

  /** Whether it went through: false when a build cut it off. */
  const job = async (what: Job, began: number): Promise<boolean> => {
    while (yieldTo && isRunning(yieldTo)) await pause(5_000);
    await clear();
    await tell({ loading: `${what} ${runName(began)}` });
    const child = spawn(process.execPath, ["--max-old-space-size=256", script, what, new Date(began).toISOString()], { stdio: "inherit" });
    let since = 0;
    let cut = false;
    const watch = setInterval(() => {
      if (!yieldTo || !isRunning(yieldTo)) return void (since = 0);
      since ||= Date.now();
      if (Date.now() - since >= BUILD_FROM && !cut) {
        cut = true;
        say(`Stopped loading ${runName(began)}: the app is being built`);
        void note(dir, "loads", { what, run: runName(began), stopped: "for a build" });
        child.kill("SIGKILL");
      }
    }, 2_000);
    try {
      await new Promise<void>((resolve, reject) => {
        child.on("error", reject);
        child.on("exit", (code, signal) => (code === 0 || cut ? resolve() : reject(new Error(`Loading ended with ${signal ?? code}`))));
      }).catch(async (err) => {
        await note(dir, "loads", { what, run: runName(began), failed: String(err) });
        throw err;
      });
      return !cut;
    } finally {
      clearInterval(watch);
      await clear();
      await tell({ loading: null });
    }
  };

  /** The newest that can be opened; one that can't is thrown away, so that it's loaded again. */
  const newest = async (kind: "run" | "update"): Promise<number> => {
    for (const name of await runsIn(dir, kind)) {
      if (kind === "run" && !existsSync(path.join(dir, name, "run.json"))) continue;
      try {
        await (await Run.open(path.join(dir, name))).close();
        return beganOf(name);
      } catch (err) {
        say(`${name} can't be used: ${String(err)}`);
        await rm(path.join(dir, name), { recursive: true, force: true });
      }
    }
    return 0;
  };
  /** Of old runs only the first hours stay, and after two days nothing; of updates only the newest, while it's newer than the run. */
  const tidy = async () => {
    const runs = await runsIn(dir);
    for (const [k, name] of runs.entries()) {
      if (k < WHOLE) continue;
      const folder = path.join(dir, name);
      const began = beganOf(name);
      if (Date.now() - began > PAST || began % (LONG_H * HOUR)) await rm(folder, { recursive: true, force: true });
      else for (const f of await readdir(folder)) if (f !== FIRST) await rm(path.join(folder, f), { force: true });
    }
    for (const [k, name] of (await runsIn(dir, "update")).entries()) if (k > 0 || beganOf(name) <= beganOf(runs[0] ?? "0")) await rm(path.join(dir, name), { recursive: true, force: true });
  };

  /** The loads that failed: how often, and when they may be tried again. */
  const failures = new Map<string, { failed: number; until: number }>();
  /** Failed loads of any kind since the last one that went through. */
  let inARow = 0;
  const waits = (what: Job, began: number) => (failures.get(`${what} ${began}`)?.until ?? 0) > Date.now();
  /** Whether it went through; what went wrong is remembered, and the next one that's due goes on. */
  const attempt = async (what: Job, began: number): Promise<boolean> => {
    const name = `${what} ${began}`;
    try {
      if (!(await job(what, began))) return false;
      failures.delete(name);
      // Yesterday's hours say nothing about whether new ones come through.
      if (what !== "past") {
        inARow = 0;
        await tell({ trouble: null });
      }
      return true;
    } catch (err) {
      inARow++;
      const failed = (failures.get(name)?.failed ?? 0) + 1;
      failures.set(name, { failed, until: Date.now() + againAfter(failed) });
      for (const [old, { until }] of failures) if (Date.now() - until > PAST) failures.delete(old);
      say(String(err));
      await tell({ trouble: String(err) });
      return false;
    }
  };

  /** What is due, if anything. */
  const check = async () => {
    const have = await newest("run");
    const last = Math.floor((Date.now() - OUT_AFTER) / (EVERY_H * HOUR)) * EVERY_H * HOUR;
    // The one before it, where that's missing too: on a new server, or when NOAA is late.
    let due = 0;
    for (const began of [last, last - EVERY_H * HOUR]) {
      if (due || have >= began || waits("load", began) || !(await isOut(began))) continue;
      if (Date.now() - began >= NOT_LATER || (await hrrrIsOut(began, hrrrReach(began)))) due = began;
    }
    if (due) {
      if (!(await attempt("load", due))) return;
    } else {
      const hour = updateHour(Date.now());
      if (have && hour > Math.max(have, await newest("update")) && !waits("update", hour) && (await updateIsOut(hour)) && (Date.now() - hour >= UPDATE_NOT_LATER || (await hrrrIsOut(hour, HRRR_SHORT)))) {
        if (!(await attempt("update", hour))) return;
      } else if (have) {
        // Nothing newer: time for yesterday, where it's missing.
        const oldest = (await runsIn(dir)).at(-1);
        if (oldest && beganOf(oldest) > have - PAST + 2 * LONG_H * HOUR && !waits("past", have)) await attempt("past", have);
      }
    }
    await tidy();
  };

  await tell({});
  await clear();
  for (;;) {
    const before = inARow;
    try {
      await check();
    } catch (err) {
      inARow++;
      say(String(err));
      await tell({ trouble: String(err) });
    }
    await pause(inARow > before ? Math.min(againAfter(inARow), HOUR) : CHECK_EVERY);
  }
}
