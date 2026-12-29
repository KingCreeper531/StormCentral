import { afterEach, expect, it, vi } from "vitest";
import { ownThere } from "./own-offered";

const HOUR = 3_600_000;
const run = (age: number) => {
  const t0 = Math.floor(Date.now() / HOUR) * 3600 - 6 * 3600;
  const time = Array.from({ length: 60 }, (_, i) => t0 + i * 3600);
  return { source: "own", run: Date.now() - age * HOUR, hourly: { time, temp: time.map(() => 5) }, daily: { time: [t0] } };
};
const there = (answer: () => Promise<unknown>, seen = true, serves = true) => ownThere(39.74, -104.98, undefined, seen, serves, answer);

it("offers our own forecast only while the server has a fresh run for the place", async () => {
  expect(await there(async () => run(3))).toBe(true);
  expect(await there(async () => run(9))).toBe(false); // too old to be a choice
  expect(await there(async () => ({ error: "none" }))).toBe(false);
  expect(await there(() => Promise.reject(new Error("off")))).toBe(false);
});

it("doesn't even ask where it can't be", async () => {
  let asked = 0;
  const ask = async () => (asked++, run(1));
  expect(await there(ask, false)).toBe(false);
  expect(await there(ask, true, false)).toBe(false);
  expect(asked).toBe(0);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it.each([["", false], ["stand-in", false], ["choice", true], ["all", true]])("with NEXT_PUBLIC_OWN_FORECAST_FOR=%s everybody may find it in the list: %s", async (setting, seen) => {
  vi.stubEnv("NEXT_PUBLIC_OWN_FORECAST_FOR", setting);
  vi.stubGlobal("window", { location: { search: "" } });
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
  vi.resetModules();
  expect((await import("./own-offered")).mayBeSeen()).toBe(seen);
  const { OWN_STANDS_IN, OWN_FOR_ALL } = await import("./own-forecast");
  expect([OWN_STANDS_IN, OWN_FOR_ALL]).toEqual([setting !== "", setting === "all"]);
});
