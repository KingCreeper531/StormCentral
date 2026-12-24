import { describe, expect, it } from "vitest";
import { frameAt, layoutBar, placeLabels, warningSpan, xOf, type BarFrame } from "./time-bar";

const MIN = 60_000;
const T0 = Date.UTC(2026, 9, 14, 0, 0);
const scans = (n: number, step = 5): BarFrame[] => Array.from({ length: n }, (_, i) => ({ time: T0 - (n - 1 - i) * step * MIN }));
const nowcast: BarFrame[] = Array.from({ length: 6 }, (_, i) => ({ time: T0 + (i + 1) * 10 * MIN, forecast: true, nowcast: true }));
const hrrr: BarFrame[] = Array.from({ length: 10 }, (_, i) => ({ time: T0 + (3 + i) * 30 * MIN, forecast: true }));

describe("layoutBar", () => {
  it("puts the scans, the estimate and the model side by side, with room between", () => {
    const bar = layoutBar([...scans(12), ...nowcast, ...hrrr]);
    expect(bar.parts.map((p) => p.kind)).toEqual(["scans", "estimate", "model"]);
    expect(bar.parts[0]!.x0).toBe(0);
    expect(bar.parts.at(-1)!.x1).toBeCloseTo(1);
    expect(bar.parts[1]!.x0).toBeGreaterThan(bar.parts[0]!.x1);
    expect(bar.cells).toHaveLength(28);
    expect(bar.cells.map((c) => c.i)).toEqual(Array.from({ length: 28 }, (_, i) => i));
    expect(bar.hour).toBeNull();
    // Ten minutes are twice as wide as five.
    const w = (i: number) => bar.cells[i]!.x1 - bar.cells[i]!.x0;
    expect(w(13) / w(3)).toBeCloseTo(2);
  });

  it("fills the bar with scans alone, and with nothing has nothing", () => {
    const bar = layoutBar(scans(6));
    expect(bar.parts).toHaveLength(1);
    expect(bar.cells.at(-1)!.x1).toBeCloseTo(1);
    expect(layoutBar([])).toEqual({ parts: [], cells: [], hour: null });
  });

  it("draws the next hour without frames only when asked to", () => {
    expect(layoutBar(scans(6), { hour: false }).hour).toBeNull();
    const bar = layoutBar(scans(6), { hour: true });
    expect(bar.hour).toMatchObject({ from: T0, to: T0 + 60 * MIN });
    expect(bar.cells).toHaveLength(6);
    // Drawn while its frames are on their way, everything else stands where it stays.
    const [before, after] = [layoutBar([...scans(12), ...hrrr], { hour: true }), layoutBar([...scans(12), ...nowcast, ...hrrr])];
    expect(before.parts).toEqual(after.parts);
    expect(before.cells.map((c) => c.x0)).toEqual(after.cells.filter((c) => c.kind !== "estimate").map((c) => c.x0));
    // Its frames are there already: no second hour.
    expect(layoutBar([...scans(6), ...nowcast], { hour: true }).hour).toBeNull();
  });
});

describe("xOf", () => {
  const bar = layoutBar([...scans(12), ...nowcast, ...hrrr]);
  it("ends a scan's block at its own time and goes on from there", () => {
    expect(xOf(bar, T0)).toBeCloseTo(bar.parts[0]!.x1);
    expect(xOf(bar, T0 + 30 * MIN)).toBeCloseTo((bar.parts[1]!.x0 + bar.parts[1]!.x1) / 2);
    expect(xOf(bar, T0 + 12 * 30 * MIN)).toBeCloseTo(1);
  });
  it("never goes backwards", () => {
    let last = -1;
    for (let m = -60; m <= 360; m += 1) {
      const x = xOf(bar, T0 + m * MIN)!;
      expect(x).toBeGreaterThanOrEqual(last);
      last = x;
    }
  });
  it("says so when a time isn't on it", () => {
    expect(xOf(bar, T0 - 90 * MIN)).toBeNull();
    expect(xOf(bar, T0 + 24 * 60 * MIN)).toBeNull();
  });
});

describe("frameAt", () => {
  const bar = layoutBar([...scans(12), ...nowcast, ...hrrr]);
  it("finds the frame under the pointer, from the gaps and the ends too", () => {
    for (const c of bar.cells) expect(frameAt(bar, (c.x0 + c.x1) / 2)).toBe(c.i);
    expect(frameAt(bar, -0.2)).toBe(0);
    expect(frameAt(bar, 1.3)).toBe(27);
    expect(frameAt(bar, bar.parts[0]!.x1 + 0.001)).toBe(11);
    expect(frameAt(layoutBar([]), 0.5)).toBeNull();
  });
  it("skips the hour that can't be played", () => {
    const drawn = layoutBar([...scans(6)], { hour: true });
    expect(frameAt(drawn, 0.95)).toBe(5);
  });
});

describe("warningSpan", () => {
  const bar = layoutBar([...scans(12), ...nowcast, ...hrrr]);
  it("runs from the warning's start to its end", () => {
    const s = warningSpan(bar, T0 - 10 * MIN, T0 + 33 * MIN)!;
    expect(s.open).toBe(false);
    expect(s.x0).toBeCloseTo(xOf(bar, T0 - 10 * MIN)!);
    expect(s.x1).toBeCloseTo(xOf(bar, T0 + 33 * MIN)!);
  });
  it("starts at the edge when it was sent before the first scan", () => {
    expect(warningSpan(bar, T0 - 300 * MIN, T0 + 5 * MIN)!.x0).toBe(0);
  });
  it("stays open at the end of the estimate when it lasts longer", () => {
    expect(warningSpan(bar, T0, T0 + 150 * MIN)).toMatchObject({ open: true, x1: bar.parts[1]!.x1 });
    expect(warningSpan(layoutBar(scans(6)), T0 - 5 * MIN, T0 + 20 * MIN)).toMatchObject({ open: true });
  });
  it("is nothing when it was over before the loop starts", () => {
    expect(warningSpan(bar, T0 - 300 * MIN, T0 - 200 * MIN)).toBeNull();
    expect(warningSpan(layoutBar([]), T0, T0 + MIN)).toBeNull();
  });
});

describe("placeLabels", () => {
  it("keeps the important ones and shortens or leaves out what would touch them", () => {
    const labels = [
      { key: "now", x: 0.4, texts: ["Now 7:35", "Now"], align: "middle" as const },
      { key: "end", x: 0.45, texts: ["8:00 warning ends", "8:00 ends"], align: "start" as const },
      { key: "first", x: 0, texts: ["6:53 PM", "6:53"], align: "start" as const },
    ];
    expect(placeLabels(labels, 90).map((l) => l.text)).toEqual(["Now 7:35", "8:00 warning ends", "6:53 PM"]);
    // Both get shorter rather than one going away.
    expect(placeLabels(labels, 40).map((l) => l.text)).toEqual(["Now", "8:00 warning ends", "6:53 PM"]);
    // "8:00 ends" can't stay beside "Now" here, so "Now" has room for its time.
    expect(placeLabels(labels, 14).map((l) => l.text)).toEqual(["Now 7:35", "6:53"]);
    expect(placeLabels(labels, 0)).toEqual([]);
  });
  it("goes by the words' measured widths when it's given them", () => {
    const labels = [
      { key: "end", x: 0.48, texts: ["8:00 warning ends", "8:00 ends"], align: "start" as const },
      { key: "model", x: 0.68, texts: ["8:30"], align: "start" as const },
    ];
    expect(placeLabels(labels, 28).map((l) => l.text)).toEqual(["8:00 warning ends"]);
    expect(placeLabels(labels, 28, (s) => s.length * 0.5).map((l) => l.text)).toEqual(["8:00 ends", "8:30"]);
  });
  it("never lets a word leave the bar", () => {
    const [l] = placeLabels([{ key: "last", x: 1, texts: ["1 AM"], align: "middle" }], 30);
    expect(l!.left).toBeLessThan(1);
    expect(l!.left * 30 + "1 AM".length * 0.58).toBeLessThanOrEqual(30.001);
  });
});
