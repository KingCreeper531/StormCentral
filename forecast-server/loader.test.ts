import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, expect, it } from "vitest";
import { againAfter, isRunning, makeReady, updateHour } from "./loader";

const dir = mkdtempSync(path.join(tmpdir(), "forecast-loader-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

it("sees that the app is being built by its script running", async () => {
  const script = path.join(dir, "deploy");
  writeFileSync(script, "echo started; sleep 30; true\n");
  expect(isRunning(script)).toBe(false);
  const build = spawn("bash", [script, "--force"], { detached: true });
  await new Promise((r) => build.stdout.once("data", r));
  expect(isRunning(script)).toBe(true);
  expect(isRunning(path.join(dir, "another"))).toBe(false);
  const gone = new Promise((r) => build.once("exit", r));
  process.kill(-build.pid!, "SIGKILL");
  await gone;
  // What it had started (`sleep`) may take a moment longer to go.
  await expect.poll(() => isRunning(script)).toBe(false);
});

it("starts over only when the layout or the squares change", async () => {
  const data = path.join(dir, "data");
  const run = path.join(data, "2026122403");
  await makeReady(data);
  mkdirSync(run);
  await makeReady(data);
  expect(existsSync(run)).toBe(true);
  writeFileSync(path.join(data, "format"), "2 of-other-squares");
  await makeReady(data);
  expect(existsSync(run)).toBe(false);
});

it("updates in both hours between two whole runs, or only in the second", () => {
  // At 14:30 UTC the newest hour with its HRRR out is that of 13.
  const at = (hour: number, updates: number[]) => new Date(updateHour(Date.UTC(2026, 11, 24, hour, 30), updates)).getUTCHours();
  expect([14, 15, 16, 17].map((h) => at(h, [1, 2]))).toEqual([13, 14, 14, 16]);
  expect([14, 15, 16, 17, 18].map((h) => at(h, [2]))).toEqual([11, 14, 14, 14, 17]);
});

it("waits longer after each failed load in a row", () => {
  expect([1, 2, 3, 4, 9].map((n) => againAfter(n) / 60_000)).toEqual([15, 30, 60, 180, 180]);
});
