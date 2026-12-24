import { spring } from "motion";
import { describe, expect, it } from "vitest";
import { fingerSpeed, glide, held } from "./sheet-motion";

describe("the sheet's glide", () => {
  it("is the animation library's spring, to a thousandth of a pixel", () => {
    for (const [from, to] of [[697, 437], [437, 65], [65, 697], [700, 697], [120, 118]] as const)
      for (const speed of [0, 300, -1200, 4000, -4000]) {
        const theirs = spring({ keyframes: [from, to], stiffness: 420, damping: 42, velocity: speed });
        const ours = glide(from, to, speed);
        for (let ms = 0; ms <= 1500; ms += 16) {
          const [a, b] = [theirs.next(ms), ours.at(ms / 1000)];
          expect(Math.abs(a.value - b.y), `${from} to ${to} at ${speed}, ${ms} ms`).toBeLessThan(0.001);
          expect(a.done, `${from} to ${to} at ${speed}, ${ms} ms`).toBe(b.done);
        }
      }
  });

  it("begins at the speed it had, and stays at its end", () => {
    const g = glide(400, 100, -900);
    expect(g.at(0)).toMatchObject({ y: 400, done: false });
    expect(g.at(0).speed).toBeCloseTo(-900);
    expect(g.at(3)).toEqual({ y: 100, speed: 0, done: true });
  });
});

it("gives a little past its two ends", () => {
  expect([held(-100, 600), held(0, 600), held(300, 600), held(700, 600)]).toEqual([-5, 0, 300, 605]);
});

describe("the finger's speed when it lets go", () => {
  const speed = (rested: number, ...p: [number, number][]) =>
    fingerSpeed(
      p.map(([at, y]) => ({ x: 0, y, at })),
      p.at(-1)![0] + rested,
    );
  it("counts over the last tenth of a second", () => {
    expect(speed(8, [0, 0], [50, -10], [150, -100], [200, -200])).toBeCloseTo(-1266.67, 1);
    expect(speed(8, [0, 0])).toBe(0);
    expect(speed(8, [0, 0], [16, 40])).toBeCloseTo(2500);
  });
  it("is none once it has stopped, however fast it was before", () => {
    expect(speed(90, [0, 0], [50, -100], [100, -200])).toBeCloseTo(-2000);
    expect(speed(200, [0, 0], [50, -100], [100, -200])).toBe(0);
  });
  it("leaves out the time the finger rested before it moved", () => {
    expect(speed(8, [0, 0], [900, 5], [940, 45])).toBeCloseTo(1000);
    // Nor are a few pixels that all come in one moment, as a busy phone hands them over, a flick.
    expect(Math.abs(speed(8, [0, 0], [286, -7], [290, -20]))).toBeLessThan(400);
  });
});
