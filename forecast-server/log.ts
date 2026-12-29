/**
 * What the server writes down from its first day, to judge it by later (README.md): each hour how old its data is, each
 * load, and once a day what it says for the record's airports. Nothing about who asks, or for where.
 */
import { appendFile, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Forecast } from "../src/lib/api/forecast-shape";

export const logIn = (dir: string) => path.join(dir, "log");
/** Days of saved forecasts that are kept, some 60 KB each. */
const KEEP_DAYS = 120;

/** One line in `hours.jsonl` or `loads.jsonl`. */
export async function note(dir: string, file: "hours" | "loads", what: Record<string, unknown>): Promise<void> {
  await mkdir(logIn(dir), { recursive: true });
  await appendFile(path.join(logIn(dir), `${file}.jsonl`), `${JSON.stringify({ at: new Date().toISOString(), ...what })}\n`);
}

/** So many hours are handed out: 65 days. */
const HOURS = 65 * 24;
/** From `hours.jsonl`: when it was looked at, when the run in use then began (null: none recent) and its age in hours. The newest last. A line that a power cut broke is left out. */
export async function hoursOf(dir: string): Promise<[at: string, run: string | null, ageHours: number | null][]> {
  const text = await readFile(path.join(logIn(dir), "hours.jsonl"), "utf8").catch(() => "");
  return text.split("\n").filter(Boolean).slice(-HOURS).flatMap((line) => {
    try {
      const { at, run, ageHours } = JSON.parse(line) as { at: string; run: string | null; ageHours: number | null };
      return typeof at === "string" ? [[at, run ?? null, ageHours ?? null] as [string, string | null, number | null]] : [];
    } catch {
      return [];
    }
  });
}

/** When the app's own record saves its forecasts (record/README.md), so that the two can be compared: from 14:20 UTC on. */
const savesFrom = (now: number) => Math.floor(now / 86_400_000) * 86_400_000 + (14 * 60 + 20) * 60_000;
/** The file for today's forecasts, or null when it isn't time, or they are there already. */
export async function dueToday(dir: string, now: number): Promise<string | null> {
  const from = savesFrom(now);
  if (now < from || now > from + 3 * 3_600_000) return null;
  const file = `said-${new Date(now).toISOString().slice(0, 10)}.json`;
  return (await readdir(logIn(dir)).catch((): string[] => [])).includes(file) ? null : file;
}

const round = (v: number | null | undefined) => (v == null ? null : Math.round(v * 10) / 10);
/** Each day's high, low (°C), strongest gust (m/s) and chance of rain, from today on. */
export const saidOf = (f: Pick<Forecast, "daily">, now: number) => {
  const { time, tMax, tMin, gustMax, precipProbMax } = f.daily;
  const today = time.reduce((k, t, i) => (t * 1000 <= now ? i : k), 0);
  return time.slice(today, today + 8).map((_, i) => [tMax, tMin, gustMax, precipProbMax].map((v) => round(v[today + i])));
};

export async function saveSaid(dir: string, file: string, said: unknown): Promise<void> {
  await mkdir(logIn(dir), { recursive: true });
  await writeFile(path.join(logIn(dir), "new"), JSON.stringify(said));
  await rename(path.join(logIn(dir), "new"), path.join(logIn(dir), file));
  const days = (await readdir(logIn(dir))).filter((f) => f.startsWith("said-")).sort().reverse();
  for (const f of days.slice(KEEP_DAYS)) await rm(path.join(logIn(dir), f));
}
