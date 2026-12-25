import { expect, it, vi } from "vitest";
import { archiveStrip } from "./map-notes";

vi.mock("./archive-strip", () => {
  throw new Error("Failed to load chunk /_next/static/chunks/strip.js");
});

it("the date strip's file that doesn't come is said to be missing, not asked for on end: <LayerPart> knows what to do then", async () => {
  const waited = new Promise((r) => setTimeout(r, 1500, "still asking"));
  await expect(Promise.race([archiveStrip(), waited])).rejects.toThrow();
});
