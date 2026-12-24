import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, expect, it } from "vitest";
import { keptSquares } from "./grid";
import { isLocked, knowSquares, writeSquares } from "./loader";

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

it("writes down once which squares are kept", async () => {
  expect(await knowSquares(dir)).toBe(false);
  await writeSquares(dir);
  const found = [...keptSquares()];
  expect(await knowSquares(dir)).toBe(true);
  expect([...keptSquares()]).toEqual(found);
});
