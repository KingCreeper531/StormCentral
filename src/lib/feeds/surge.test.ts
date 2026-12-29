import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { HttpError } from "../api/http";
import { SLOTS } from "../surge/model";
import { setUpstreamTransport } from "./upstream";

const NOW = Date.parse("2026-09-28T16:00:00Z");
let asked: string[] = [];
let answer: (n: number) => unknown;
const refuse = () => {
  throw new HttpError("Upstream 503", 503);
};

/** The feed as a server has it that has just started. */
async function fresh() {
  vi.resetModules();
  const upstream = await import("./upstream");
  asked = [];
  let n = 0;
  upstream.setUpstreamTransport(async (url) => {
    if (url.includes("CurrentStorms")) return { activeStorms: [] };
    asked.push(url);
    return answer(n++);
  });
  const { surgeFeed } = await import("./surge");
  /** What a page is told. */
  return async (seconds = 0) => {
    const told = surgeFeed.load(new URLSearchParams()).then((s) => s.storms.length, () => "failed");
    await vi.advanceTimersByTimeAsync(2_000);
    vi.setSystemTime(Date.now() + seconds * 1_000);
    return told;
  };
}
beforeEach(() => void vi.useFakeTimers({ now: NOW }));
afterEach(() => {
  vi.useRealTimers();
  setUpstreamTransport(() => Promise.reject(new Error("no network in tests")));
});

it("while NOAA refuses, one place is tried a minute for everybody, and the answer is never \"none\"", async () => {
  answer = refuse;
  const load = await fresh();
  // Five pages at once, then again and again within the minute.
  expect(await Promise.all([1, 2, 3, 4, 5].map(() => load()))).toEqual(Array(5).fill("failed"));
  for (let i = 0; i < 4; i++) expect(await load(10)).toBe("failed");
  // The one place, and its second try.
  expect(new Set(asked).size).toBe(1);
  expect(asked.length).toBe(2);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(await load()).toBe("failed");
  expect(asked.length).toBe(4);
});

it("a place refused in the middle, or by an error sent as a good answer, ends the round too", async () => {
  for (const bad of [refuse, () => ({ error: { code: 500, message: "busy" } })]) {
    answer = (n) => (n < 5 ? { features: [] } : bad());
    const load = await fresh();
    expect(await load()).toBe("failed");
    expect(new Set(asked).size).toBeLessThan(SLOTS.length - 4);
  }
});

it("asks every place when NOAA answers, and again a minute after a failure", async () => {
  answer = refuse;
  const load = await fresh();
  expect(await load()).toBe("failed");
  asked = [];
  answer = () => ({ features: [] });
  expect(await load()).toBe("failed");
  await vi.advanceTimersByTimeAsync(60_000);
  expect(await load()).toBe(0);
  expect(new Set(asked).size).toBe(SLOTS.length);
  expect(asked.length).toBe(SLOTS.length);
});
