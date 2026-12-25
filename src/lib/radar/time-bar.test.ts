import { describe, expect, it } from "vitest";
import { hrrrFrames } from "./hrrr";
import { frameAt, frameNow, layoutBar, placeLabels, xOf, type BarFrame } from "./time-bar";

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
    // The model's first frames may lie in that hour: it ends before them, and the clock never runs backwards.
    const model = layoutBar([...scans(6), { time: T0 + 30 * MIN, forecast: true }, { time: T0 + 60 * MIN, forecast: true }], { hour: true });
    expect(model.hour!.to).toBeLessThan(T0 + 30 * MIN);
    expect(xOf(model, T0 + 45 * MIN)!).toBeGreaterThan(model.hour!.x1);
    // Two hours asleep: the next hour is the one from now, and the model's hours come after it.
    const now = T0 + 125 * MIN;
    const late = layoutBar([...scans(6), { time: T0 + 150 * MIN, forecast: true }, { time: T0 + 180 * MIN, forecast: true }], { hour: true, now });
    expect(late.hour).toMatchObject({ from: now, to: T0 + 150 * MIN - 1 });
    expect(xOf(late, now)).toBeCloseTo(late.hour!.x0);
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
});

describe("a pull to Now", () => {
  const at = (bar: ReturnType<typeof layoutBar>, min: number) => xOf(bar, T0 + min * MIN)!;
  /** Loops of 1, 2 and 6 hours, and how wide the bar is on a phone and a large screen. */
  for (const n of [12, 24, 72]) for (const [px, hold] of [[250, 16], [330, 16], [2000, 8]] as const)
    it(`is on the newest scan, ${n / 12} h on ${px} px`, () => {
      const bar = layoutBar([...scans(n), ...nowcast, ...hrrr]);
      // The newest scan is up to ten minutes old.
      for (const age of [0, 3, 6, 9]) {
        const now = { x: at(bar, age), hold: hold / px };
        for (const off of [-hold / 4, 0, hold / 4]) expect(frameAt(bar, now.x + (off * 0.99) / px, now), `${age} min, ${off} px`).toBe(n - 1);
        // The estimate begins to the right of it, and older scans stay in reach.
        expect(frameAt(bar, Math.max(now.x + (hold + 1) / px, bar.parts[1]!.x0), now)).toBeGreaterThanOrEqual(n);
        // The estimate's first frame can still be pulled to, unless less of its block is left than the catch needs at
        // the very least, or all of it lies within the hold of a scan that has just come: on a phone with many scans
        // it's 8 px wide, less than a finger can aim at.
        const left = (bar.cells[n]!.x1 - now.x) * px;
        if (left > (now.x < bar.cells[n]!.x0 ? hold : hold / 4) + 0.5) expect(Array.from({ length: 200 }, (_, i) => frameAt(bar, now.x + (i / 200) * 0.1, now))).toContain(n);
        // So can the scan before the newest; with six hours on a phone, 3 px a scan, at least one of the two before it (in steps this coarse).
        const seen = Array.from({ length: 2000 }, (_, i) => frameAt(bar, now.x - (i / 2000) * 0.2, now)!);
        expect(Math.max(...seen.filter((i) => i < n - 1))).toBeGreaterThanOrEqual(n === 72 && px <= 330 ? n - 3 : n - 2);
        // On the way there from the left nothing of the estimate comes first.
        for (let x = bar.cells[n - 1]!.x0; x < now.x; x += 1 / px) expect(frameAt(bar, x, now)).toBe(n - 1);
        const older = bar.cells[n - 1]!.x0 - (hold + 1) / px;
        expect(frameAt(bar, older, now)).toBeLessThan(n - 1);
        expect(frameAt(bar, 1, now)).toBe(n + 15);
      }
    });
  it("leaves every older scan in reach of a finger on a narrow bar", () => {
    for (const n of [24, 72]) for (const px of [250, 330]) for (const age of [0, 3, 6, 9]) {
      const bar = layoutBar([...scans(n), ...nowcast, ...hrrr]);
      const now = { x: at(bar, age), hold: 16 / px };
      const reached = new Set(Array.from({ length: px * 4 }, (_, i) => frameAt(bar, i / (px * 4), now)));
      expect(Array.from({ length: n }, (_, i) => i).filter((i) => !reached.has(i)), `${n} frames, ${px} px, ${age} min`).toEqual([]);
    }
  });
  it("holds nothing while looking back, or when the scans are hours old", () => {
    const bar = layoutBar([...scans(12), ...nowcast, ...hrrr]);
    const x = bar.cells[12]!.x0 + 0.001;
    expect(frameAt(bar, x, null)).toBe(12);
    const late = { x: at(bar, 120), hold: 0.05 };
    expect(frameAt(bar, late.x, late)).toBe(frameAt(bar, late.x));
  });
});

describe("a press on the word Now", () => {
  // Six hours of the model, as the loop asks for them: from the end of the estimate, or from the newest scan without one.
  const withEstimate = layoutBar([...scans(12), ...nowcast, ...hrrrFrames(T0 + 60 * MIN, T0, 6)]);
  const without = layoutBar([...scans(12), ...hrrrFrames(T0, T0, 6)]);
  it("goes to the newest scan, also with our estimate switched off, where the model's first frame begins right after it", () => {
    for (const bar of [withEstimate, without]) for (const age of [0, 3, 9, 30, 59]) expect(frameNow(bar, T0 + age * MIN), `${age} min`).toBe(11);
  });
  it("goes where a pull to Now goes once the scans are hours old: to a frame of about now, not to last night's", () => {
    const times = [...scans(12), ...nowcast, ...hrrrFrames(T0 + 60 * MIN, T0, 6)].map((f) => f.time);
    for (const age of [61, 75, 120, 300]) {
      const now = T0 + age * MIN;
      const x = xOf(withEstimate, now)!;
      const i = frameNow(withEstimate, now)!;
      expect(i, `${age} min`).toBe(frameAt(withEstimate, x, { x, hold: 0.02 }));
      expect(Math.abs(times[i]! - now), `${age} min`).toBeLessThanOrEqual(30 * MIN);
    }
    expect(frameNow(withEstimate, T0 + 12 * 60 * MIN)).toBeNull();
  });
  it("and a pull there go to the model's frame with the empty hour on the bar too, which begins at Now", () => {
    for (const age of [61, 62, 120, 180, 240, 300]) for (const [px, hold] of [[214, 16], [2000, 8]] as const) {
      const now = T0 + age * MIN;
      // As the loop asks for the model's hours then: from now on, by the quarter of an hour.
      const quarter = Math.floor(now / (15 * MIN)) * 15 * MIN;
      const list = [...scans(12), ...hrrrFrames(quarter, quarter, 6)];
      const bar = layoutBar(list, { hour: true, now });
      const x = xOf(bar, now)!;
      const is = (i: number | null, what: string) => {
        expect(list[i!]!.time, `${what}, ${age} min`).toBeGreaterThanOrEqual(now);
        expect(list[i!]!.time - now, `${what}, ${age} min`).toBeLessThanOrEqual(45 * MIN);
      };
      is(frameNow(bar, now), "a press");
      is(frameAt(bar, x, { x, hold: hold / px }), "a pull");
      // The scans stay in reach, and the hour's end is the model's frame of that time.
      expect(frameAt(bar, (bar.cells[11]!.x0 + bar.cells[11]!.x1) / 2, { x, hold: hold / px })).toBe(11);
      expect(list[frameAt(bar, bar.hour!.x1, { x, hold: hold / px })!]!.time).toBeGreaterThanOrEqual(bar.hour!.to);
    }
    // Without any model there's nothing of now on it.
    const bare = layoutBar(scans(12), { hour: true, now: T0 + 120 * MIN });
    expect(frameNow(bare, T0 + 120 * MIN)).toBeNull();
    // Half an hour old, the newest scan is still what the radar saw last.
    expect(frameNow(layoutBar(scans(12), { hour: true, now: T0 + 30 * MIN }), T0 + 30 * MIN)).toBe(11);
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
  it("has room on a 360 px phone for a few words where the estimate would be, in Spanish too", () => {
    // The bar is 214 px wide there, its words 13 px high.
    for (const [seen, radar, none] of [["Seen by radar", "Radar", "No rain to follow"], ["Visto por radar", "Radar", "No hay lluvia que seguir"]] as const) {
      const placed = placeLabels([{ key: "none", x: 1, texts: [none], align: "end" }, { key: "scans", x: 0, texts: [seen, radar], align: "start" }], 214 / 13, (s) => s.length * 0.5);
      expect(placed.map((l) => l.key)).toEqual(["none", "scans"]);
    }
  });
  it("never lets a word leave the bar", () => {
    const [l] = placeLabels([{ key: "last", x: 1, texts: ["1 AM"], align: "middle" }], 30);
    expect(l!.left).toBeLessThan(1);
    expect(l!.left * 30 + "1 AM".length * 0.58).toBeLessThanOrEqual(30.001);
  });
});
