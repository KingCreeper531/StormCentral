import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

let dir = "";
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "next-hour-"));
  vi.stubEnv("NEXT_HOUR_DIR", dir);
  vi.resetModules();
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true, force: true });
});

it("the health page says how new it is, and nothing in the file takes that page down", async () => {
  const { nextHourHealth } = await import("./next-hour");
  expect(nextHourHealth()).toBeUndefined();
  const put = (time: unknown) => writeFile(path.join(dir, "latest.json"), JSON.stringify({ v: 1, time, file: "1798152235000.bin" }));
  await put(1798152235000);
  expect(nextHourHealth()).toEqual({ newest: "2026-12-24T22:43:55.000Z" });
  for (const bad of [1e16, "x", null]) {
    await put(bad);
    expect(nextHourHealth()).toBeUndefined();
  }
});
