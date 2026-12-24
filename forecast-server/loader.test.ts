import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, expect, it } from "vitest";
import { keptSquares, setSquares } from "./grid";
import { isLocked, knowSquares, makeReady } from "./loader";

const dir = mkdtempSync(path.join(tmpdir(), "forecast-loader-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

it("sees a build by its lock, without taking the lock itself", async () => {
  const file = path.join(dir, "lock");
  expect(isLocked(file)).toBe(false);
  writeFileSync(file, "");
  expect(isLocked(file)).toBe(false);
  const holder = spawn("flock", [file, "sh", "-c", "echo held; sleep 30"], { detached: true });
  await new Promise((r) => holder.stdout.once("data", r));
  expect(isLocked(file)).toBe(true);
  const gone = new Promise((r) => holder.once("exit", r));
  process.kill(-holder.pid!, "SIGKILL");
  await gone;
  await expect.poll(() => isLocked(file)).toBe(false);
});

it("writes down which squares are kept, and starts over only when they or the layout change", async () => {
  const data = path.join(dir, "data");
  const program = path.join(dir, "program");
  const run = path.join(data, "2026122403");
  const start = async (version: string) => {
    writeFileSync(program, version);
    await makeReady(data, program);
    return existsSync(run);
  };
  expect(await knowSquares(data)).toBe(false);
  await start("one");
  const found = [...keptSquares()];
  expect(await knowSquares(data)).toBe(true);
  expect([...keptSquares()]).toEqual(found);
  mkdirSync(run);
  expect(await start("one")).toBe(true);
  // A new version with the same squares keeps its runs; one with others doesn't.
  expect(await start("two")).toBe(true);
  setSquares(Int32Array.from(found.slice(1)));
  expect(await start("three")).toBe(false);
  expect(await knowSquares(data)).toBe(true);
  expect(keptSquares()).toHaveLength(found.length - 1);
});
