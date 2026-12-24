import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, expect, it } from "vitest";
import { keptSquares, setSquares } from "./grid";
import { isRunning, knowSquares, makeReady } from "./loader";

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
  expect(isRunning(script)).toBe(false);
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
