import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, expect, it } from "vitest";
import type { Forecast } from "../src/lib/api/forecast-shape";
import { dueToday, hoursOf, logIn, note, saidOf, saveSaid } from "./log";

const dir = mkdtempSync(path.join(tmpdir(), "forecast-log-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const at = (h: number, min = 0) => Date.UTC(2026, 11, 26, h, min);

it("saves what it says once a day, when the app's record does", async () => {
  expect(await dueToday(dir, at(14, 19))).toBeNull();
  expect(await dueToday(dir, at(18))).toBeNull();
  const file = (await dueToday(dir, at(14, 21)))!;
  expect(file).toBe("said-2026-12-26.json");
  await saveSaid(dir, file, { said: {} });
  expect(await dueToday(dir, at(14, 22))).toBeNull();
});

it("starts with today, whatever comes before it", () => {
  const time = Array.from({ length: 12 }, (_, i) => at(6) / 1000 + (i - 2) * 86_400);
  const of = (n: number) => time.map((_, i) => i + n);
  const said = saidOf({ daily: { time, tMax: of(0.04), tMin: of(-5), gustMax: of(1), precipProbMax: time.map(() => null) } } as unknown as Forecast, at(15));
  expect(said).toHaveLength(8);
  expect(said[0]).toEqual([2, -3, 3, null]);
});

it("adds a line for each thing", async () => {
  await note(dir, "loads", { what: "load", megabytes: 1582 });
  await note(dir, "loads", { what: "update", stopped: "for a build" });
  const lines = readFileSync(path.join(logIn(dir), "loads.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as { what: string });
  expect(lines.map((l) => l.what)).toEqual(["load", "update"]);
});

it("hands out the last 65 days of hours, without a line that broke off", async () => {
  const own = path.join(dir, "own");
  expect(await hoursOf(own)).toEqual([]);
  mkdirSync(logIn(own), { recursive: true });
  const line = (n: number) => JSON.stringify({ at: `h${n}`, run: n % 2 ? "r" : null, ageHours: n % 2 ? 3.5 : null, trouble: "x" });
  appendFileSync(path.join(logIn(own), "hours.jsonl"), `${Array.from({ length: 1_600 }, (_, n) => line(n)).join("\n")}\n{"at":"bro\n${line(1_601)}\n`);
  const hours = await hoursOf(own);
  expect(hours).toHaveLength(1_559);
  expect(hours.slice(-2)).toEqual([["h1599", "r", 3.5], ["h1601", "r", 3.5]]);
});
