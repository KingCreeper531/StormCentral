/**
 * Keeps the runs on the disk up to date, for the process that answers (serve.ts) to read. It has a process of its own,
 * so that loading can come after everything else on the server, and it stops while the app is being built: a load that's
 * cut off starts again later, and the last good run stays.
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { keptSquares, setSquares } from "./grid";
import { loadHeights } from "./heights";
import { FIRST, HRRR_SHORT, hrrrIsOut, hrrrReach, isOut, loadRun, runName, runsIn, updateIsOut } from "./load";
import { loadSky, Sky } from "./sky";
import { Run } from "./store";
import { loadTerrain } from "./terrain";

const HOUR = 3_600_000;
/** The Blend runs every hour; these are loaded whole, in UTC. */
export const EVERY_H = 3;
/**
 * Of the hours between two whole runs, the second gets an update. One for the first too would cost 5 GB a day more, and
 * brings 0.03 °F in the next six hours and under 0.01 after (proof/README.md).
 */
const UPDATE_OF = 2;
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
/** After a failed load, how long until the next try. */
const AGAIN_AFTER = 15 * 60_000;
/** The app's update script holds its lock for a second every five minutes to look for a new version; longer is a build. */
const BUILD_FROM = 10_000;

export const terrainIn = (dir: string) => path.join(dir, "terrain");
export const skyIn = (dir: string) => path.join(dir, "sky");
export const heightsIn = (dir: string) => path.join(dir, "heights");
const squaresIn = (dir: string) => path.join(dir, "squares");
export const stateIn = (dir: string) => path.join(dir, "state.json");
/** Whether it's written down which squares are kept; from then on they are used. */
export async function knowSquares(dir: string): Promise<boolean> {
  const b = await readFile(squaresIn(dir)).catch(() => null);
  if (!b?.length) return false;
  setSquares(new Int32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)));
  return true;
}
async function writeSquares(dir: string): Promise<void> {
  if (await knowSquares(dir)) return;
  await writeFile(`${squaresIn(dir)}.part`, new Uint8Array(keptSquares().buffer));
  await rename(`${squaresIn(dir)}.part`, squaresIn(dir));
}

/**
 * Throws away what this version of the program can't use: files laid out another way, or for other squares, as after a
 * correction of the outline of the US (src/lib/us-outline.ts). Which squares are kept is worked out again for each new
 * version.
 */
export async function makeReady(dir: string, script: string): Promise<void> {
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, "format");
  const mine = `${FORMAT} ${createHash("sha256").update(await readFile(script)).digest("hex").slice(0, 16)}`;
  const had = await readFile(file, "utf8").catch(() => "");
  if (had !== mine) {
    const before = await readFile(squaresIn(dir)).catch(() => null);
    const same = had.split(" ")[0] === FORMAT && before?.equals(new Uint8Array(keptSquares().buffer));
    if (!same) for (const f of await readdir(dir)) if (/^\d{10}|^(terrain|sky|squares)$/.test(f)) await rm(path.join(dir, f), { recursive: true, force: true });
    await writeSquares(dir);
    await writeFile(file, mine);
  }
  await writeSquares(dir);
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
  await writeSquares(dir);
  const lastLine = (line: string) => line.startsWith(runName(began)) && say(line);
  if (what === "update") return void (await loadRun(began, dir, script, lastLine, "update"));
  if (what === "past") {
    for (let run = (Math.ceil(began / (LONG_H * HOUR)) - 1) * LONG_H * HOUR; run > began - PAST + LONG_H * HOUR; run -= LONG_H * HOUR) {
      if (!existsSync(path.join(dir, runName(run))) && (await isOut(run))) await loadRun(run, dir, script, () => {}, "first");
    }
    return;
  }
  if (!existsSync(terrainIn(dir))) await loadTerrain(terrainIn(dir));
  await loadHeights(heightsIn(dir));
  if (!existsSync(path.join(dir, runName(began)))) await loadRun(began, dir, script, lastLine);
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

/** Whether somebody holds a lock on this file (flock), from the kernel's list: trying it would get in the holder's way. */
export function isLocked(file: string, locks = "/proc/locks"): boolean {
  try {
    const { dev, ino } = statSync(file);
    const hex = (n: number) => n.toString(16).padStart(2, "0");
    const id = `${hex((dev >> 8) & 0xfff)}:${hex((dev & 0xff) | ((dev >> 12) & 0xfff00))}:${ino}`;
    return readFileSync(locks, "utf8").split("\n").some((l) => / FLOCK /.test(l) && !/->/.test(l) && l.split(/\s+/)[5] === id);
  } catch {
    return false;
  }
}

/** Runs until it's stopped. `yieldTo`: the lock of the app's builds. */
export async function keepLoaded(dir: string, script: string, yieldTo: string | null): Promise<never> {
  await makeReady(dir, script);
  const state: State = { loading: null, trouble: null };
  const tell = async (change: Partial<State>) => {
    Object.assign(state, change);
    await writeFile(`${stateIn(dir)}.part`, JSON.stringify(state));
    await rename(`${stateIn(dir)}.part`, stateIn(dir));
  };
  const clear = async () => {
    for (const f of await readdir(dir)) if (/^\d.*\.part$|^(terrain|sky|squares)\.part$/.test(f)) await rm(path.join(dir, f), { recursive: true, force: true });
  };

  /** Whether it went through: false when a build cut it off. */
  const job = async (what: Job, began: number): Promise<boolean> => {
    while (yieldTo && isLocked(yieldTo)) await pause(5_000);
    await clear();
    await tell({ loading: `${what} ${runName(began)}` });
    const child = spawn(process.execPath, ["--max-old-space-size=256", script, what, new Date(began).toISOString()], { stdio: "inherit" });
    let since = 0;
    let cut = false;
    const watch = setInterval(() => {
      if (!yieldTo || !isLocked(yieldTo)) return void (since = 0);
      since ||= Date.now();
      if (Date.now() - since >= BUILD_FROM && !cut) {
        cut = true;
        say(`Stopped loading ${runName(began)}: the app is being built`);
        child.kill("SIGKILL");
      }
    }, 2_000);
    try {
      await new Promise<void>((resolve, reject) => {
        child.on("error", reject);
        child.on("exit", (code, signal) => (code === 0 || cut ? resolve() : reject(new Error(`Loading ended with ${signal ?? code}`))));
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

  /** What is due, if anything. */
  const check = async () => {
    const have = await newest("run");
    const last = Math.floor((Date.now() - OUT_AFTER) / (EVERY_H * HOUR)) * EVERY_H * HOUR;
    // The one before it, where that's missing too: on a new server, or when NOAA is late.
    let due = 0;
    for (const began of [last, last - EVERY_H * HOUR]) {
      if (due || have >= began || !(await isOut(began))) continue;
      if (Date.now() - began >= NOT_LATER || (await hrrrIsOut(began, hrrrReach(began)))) due = began;
    }
    if (due) {
      if (!(await job("load", due))) return;
      await tell({ trouble: null });
    } else {
      const latest = Math.floor((Date.now() - UPDATE_AFTER) / HOUR);
      const hour = (latest - ((latest - UPDATE_OF + EVERY_H) % EVERY_H)) * HOUR;
      if (have && hour > Math.max(have, await newest("update")) && (await updateIsOut(hour)) && (Date.now() - hour >= UPDATE_NOT_LATER || (await hrrrIsOut(hour, HRRR_SHORT)))) {
        if (!(await job("update", hour))) return;
        await tell({ trouble: null });
      } else if (have) {
        // Nothing newer: time for yesterday, where it's missing.
        const oldest = (await runsIn(dir)).at(-1);
        if (oldest && beganOf(oldest) > have - PAST + 2 * LONG_H * HOUR) await job("past", have);
      }
    }
    await tidy();
  };

  await tell({});
  await clear();
  for (;;) {
    let wait = CHECK_EVERY;
    try {
      await check();
    } catch (err) {
      say(String(err));
      await tell({ trouble: String(err) });
      wait = AGAIN_AFTER;
    }
    await pause(wait);
  }
}
