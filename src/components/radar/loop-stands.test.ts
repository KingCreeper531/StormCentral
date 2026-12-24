import { expect, it } from "vitest";
import type { RadarFrame } from "@/lib/radar/frames";
import { standsAsPut } from "./loop-stands";

const frames = ["a", "b", "c", "d", "ahead"].map((id) => ({ id }) as RadarFrame);
const loop = (index: number, playing = false) => ({ frames, index, playing, liveCount: 4 });

it("goes on by itself only when nobody used the player while the card was open", () => {
  expect(standsAsPut(loop(3), "d")).toBe(true);
  // A newer scan came in, and the map hasn't gone on to it yet.
  expect(standsAsPut(loop(2), "c")).toBe(true);
  // Stepped back, on to our estimate, or played.
  expect(standsAsPut(loop(1), "d")).toBe(false);
  expect(standsAsPut(loop(4), "d")).toBe(false);
  expect(standsAsPut(loop(3, true), "d")).toBe(false);
});
