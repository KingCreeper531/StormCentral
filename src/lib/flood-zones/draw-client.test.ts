import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { DrawJob } from "./draw-client";

vi.mock("./drawer", () => ({ addSquare: vi.fn(async () => new Uint8Array(1)), drawSquare: vi.fn(async () => null) }));

/** A worker that takes a while over each square, and notes what it had when it drew. */
class Slow {
  static all: Slow[] = [];
  squares = new Set<string>();
  drewWith: string[][] = [];
  ended = false;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: ((e: { preventDefault(): void }) => void) | null = null;
  constructor() {
    Slow.all.push(this);
  }
  postMessage(job: DrawJob) {
    if (job.type === "draw") {
      this.drewWith.push([...this.squares]);
      setTimeout(() => this.ended || this.onmessage?.({ data: { id: job.id, image: null } }), 1);
    } else
      setTimeout(() => {
        this.squares.add(job.key);
        if (!this.ended) this.onmessage?.({ data: { id: job.id, cells: job.bytes } });
      }, 50);
  }
  terminate() {
    this.ended = true;
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetModules();
  Slow.all = [];
  vi.stubGlobal("Worker", Slow);
  vi.stubGlobal("document", { hidden: false, addEventListener() {}, removeEventListener() {} });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const over = async <T>(p: Promise<T>, ms = 200) => (await vi.advanceTimersByTimeAsync(ms), p);
const LOOK = {} as never;

it("a worker that has rested gets every flood square back before it draws", async () => {
  const { add, draw } = await import("./draw-client");
  await over(Promise.all([add("a", Uint8Array.of(1)), add("b", Uint8Array.of(2))]));
  await over(draw(12, 1, 1, LOOK, 1));
  await vi.advanceTimersByTimeAsync(5 * 60_000);
  expect(Slow.all.map((w) => w.ended)).toEqual([true]);
  await over(draw(12, 1, 1, LOOK, 1));
  expect(Slow.all).toHaveLength(2);
  expect(Slow.all[1]!.drewWith).toEqual([["a", "b"]]);
  // A new one goes to it as before.
  await over(add("c", Uint8Array.of(3)));
  await over(draw(12, 1, 1, LOOK, 1));
  expect(Slow.all[1]!.drewWith[1]).toEqual(["a", "b", "c"]);
});

it("the page draws when the worker breaks while it's getting them back", async () => {
  const { add, draw } = await import("./draw-client");
  const { addSquare, drawSquare } = await import("./drawer");
  await over(add("a", Uint8Array.of(1)));
  await vi.advanceTimersByTimeAsync(5 * 60_000);
  const drawn = draw(12, 1, 1, LOOK, 1);
  await vi.advanceTimersByTimeAsync(10);
  Slow.all[1]!.onerror!({ preventDefault() {} });
  await over(drawn);
  expect(addSquare).toHaveBeenCalledWith("a", Uint8Array.of(1));
  expect(drawSquare).toHaveBeenCalledTimes(1);
});
