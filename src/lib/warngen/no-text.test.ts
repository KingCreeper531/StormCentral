import { expect, it, vi } from "vitest";
import { spotterWords } from "./on-map";
import type { SpotterWarningDto } from "./schema";

/** The code for the text can't be loaded: the first time after so long. */
const slow = vi.hoisted(() => ({ ms: 0 }));
vi.mock("./alerts", async () => {
  await new Promise((r) => setTimeout(r, slow.ms));
  throw new Error("no such file");
});
const file = vi.hoisted(() => ({ gone: false }));
vi.mock("../file-gone", () => ({ fileGone: async (err: unknown) => err != null && file.gone }));

const warning = { id: "w1", kind: "TOR", basis: "observed", threat: "base", issuedAt: 0, updatedAt: 0, expiresAt: 9e5, cancelledAt: null, locations: ["Norman"], issuer: { username: "sam", displayName: "Sam" }, polygon: [] } as unknown as SpotterWarningDto;

it("a warning whose text can't be loaded says so, and whether a new version is why, and it's asked for again", async () => {
  for (const [gone, noText] of [
    [false, "failed"],
    [true, "gone"],
  ] as const) {
    file.gone = gone;
    const words = await spotterWords(true);
    expect(words.late).toBe(true);
    expect(words.of(warning)).toMatchObject({ event: "Spotter Tornado Warning", description: "", noText });
  }
});

it("with none out, nothing is said to be missing", async () => {
  const words = await spotterWords(false);
  expect(words.late).toBeUndefined();
  expect(words.of(warning).noText).toBeUndefined();
});

it("says so too when the first try hung before it failed", async () => {
  vi.resetModules();
  vi.useFakeTimers();
  const { spotterWords } = await import("./on-map");
  file.gone = false;
  slow.ms = 6_000;
  const first = spotterWords(true);
  await vi.advanceTimersByTimeAsync(5_000);
  // It can still come.
  expect((await first).of(warning).noText).toBeUndefined();
  await vi.advanceTimersByTimeAsync(5_000);
  const next = spotterWords(true);
  await vi.advanceTimersByTimeAsync(1);
  expect((await next).of(warning).noText).toBe("failed");
  vi.useRealTimers();
});
