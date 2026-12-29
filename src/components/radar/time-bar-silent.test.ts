import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { RadarLoop } from "@/hooks/use-radar-loop";
import type { NowcastGap } from "@/lib/radar/nowcast-view";
import { TimeScale } from "./time-bar";

const T0 = Date.parse("2026-12-28T18:00:00Z");
const state = vi.hoisted(() => ({ silent: false, gap: "dry" as string }));
const frames = [10, 5, 0].map((min) => ({ id: `${min}`, time: T0 - min * 60_000, tileUrl: "", maxzoom: 7 }));
vi.mock("./loop-context", () => ({ useLoop: () => ({ loop: { frames, index: 2, ready: [true, true, true], buffered: 3, liveCount: 3, playing: false, gap: state.gap } as unknown as RadarLoop }) }));
vi.mock("./reading-line", () => ({ useRadarSilent: () => state.silent }));

const bar = (gap: NowcastGap, silent: boolean) => {
  Object.assign(state, { gap, silent });
  return renderToStaticMarkup(createElement(TimeScale, { size: "wide", now: T0, timeZone: "UTC" }));
};

it("promises no dry hour from a picture without the nearest radar", () => {
  expect(bar("dry", false)).toContain("No rain to follow");
  expect(bar("few", false)).toContain("Too little rain");
  for (const gap of ["dry", "few"] as const) {
    expect(bar(gap, true)).toContain("No estimate");
    expect(bar(gap, true)).not.toMatch(/No rain|Too little/);
  }
  // What it says otherwise isn't about rain.
  expect(bar("blind", true)).toContain("No radar here");
});
