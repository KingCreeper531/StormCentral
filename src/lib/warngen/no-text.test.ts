import { expect, it, vi } from "vitest";
import { spotterWords } from "./on-map";
import type { SpotterWarningDto } from "./schema";

/** The code for the text can't be loaded. */
vi.mock("./alerts", () => {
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
