import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GraphicsWatch, type Graphics } from "./graphics";

function setup() {
  const listeners = new Set<() => void>();
  const page = { hidden: false, addEventListener: (_: string, f: () => void) => listeners.add(f), removeEventListener: (_: string, f: () => void) => listeners.delete(f) };
  const told: Graphics[] = [];
  const watch = new GraphicsWatch((g) => told.push(g), page);
  const show = (visible: boolean) => {
    page.hidden = !visible;
    [...listeners].forEach((f) => f());
  };
  return { watch, told, show, listeners };
}
beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it("builds the map anew when its graphics are lost", () => {
  const { watch, told } = setup();
  watch.lost();
  expect(told).toEqual(["waiting"]);
  vi.advanceTimersByTime(0);
  expect(told).toEqual(["waiting", "fine"]);
});

it("gives up when they're lost again within a minute, until somebody asks for the map", () => {
  const { watch, told } = setup();
  watch.lost();
  vi.advanceTimersByTime(30_000);
  watch.lost();
  vi.advanceTimersByTime(600_000);
  expect(told).toEqual(["waiting", "fine", "gone"]);
  watch.tryAgain();
  vi.advanceTimersByTime(0);
  expect(told.at(-1)).toBe("fine");
  // It starts from the beginning: once more is fine again.
  watch.lost();
  vi.advanceTimersByTime(0);
  expect(told.at(-1)).toBe("fine");
});

it("goes on for hours where they're lost now and then", () => {
  const { watch, told } = setup();
  for (let i = 0; i < 10; i++) {
    watch.lost();
    vi.advanceTimersByTime(5 * 60_000);
  }
  expect(told).not.toContain("gone");
});

it("waits with the map until the page is looked at again, however often they're lost meanwhile", () => {
  const { watch, told, show, listeners } = setup();
  for (let i = 0; i < 3; i++) {
    show(false);
    watch.lost();
    vi.advanceTimersByTime(10_000);
    expect(told.at(-1)).toBe("waiting");
    show(true);
    expect(told.at(-1)).toBe("fine");
  }
  expect(listeners.size).toBe(0);
});

it("tries a map that can't be built three times, and lets go when the page does", () => {
  const { watch, told, listeners } = setup();
  watch.lost();
  vi.advanceTimersByTime(0);
  watch.failed();
  vi.advanceTimersByTime(1_000);
  watch.failed();
  vi.advanceTimersByTime(3_000);
  expect(told).toEqual(["waiting", "fine", "waiting", "fine", "waiting", "fine"]);
  watch.failed();
  vi.advanceTimersByTime(600_000);
  expect(told.at(-1)).toBe("gone");
  watch.tryAgain();
  watch.stop();
  const n = told.length;
  vi.advanceTimersByTime(600_000);
  expect([told.length, listeners.size]).toEqual([n, 0]);
});
