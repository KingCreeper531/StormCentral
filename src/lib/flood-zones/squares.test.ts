import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ZONE, xOf, yOf } from "./mask";
import { Squares, type SquareSource } from "./squares";
import { floodView, squaresIn } from "./squares-in-view";
import { hasZone, noHighRisk } from "./view";

const KEY = "2046/3381";
const cells = new Uint8Array(1024).fill(1 << ZONE.high);
function source() {
  const pending: { resolve: (b: Uint8Array) => void; reject: (e: unknown) => void; signal: AbortSignal }[] = [];
  const src = {
    fetch: vi.fn((_x: number, _y: number, signal: AbortSignal) => new Promise<Uint8Array>((resolve, reject) => {
      pending.push({ resolve, reject, signal });
      signal.addEventListener("abort", () => reject(signal.reason));
    })),
    add: vi.fn(async () => cells),
    changed: vi.fn(),
    redraw: vi.fn(),
  } satisfies SquareSource;
  return { src, pending, squares: new Squares(src) };
}
const never = new AbortController().signal;

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: 1_000_000 }));
afterEach(() => void vi.useRealTimers());

describe("Squares", () => {
  it("asks once for a square that several tiles want", async () => {
    const { squares, src, pending } = source();
    const both = Promise.all([squares.want(KEY, never), squares.want(KEY, never)]);
    pending[0]!.resolve(new Uint8Array());
    expect((await both).map((s) => s.state)).toEqual(["ready", "ready"]);
    await squares.want(KEY, never);
    expect(src.fetch).toHaveBeenCalledTimes(1);
  });

  it("stops loading only when no tile wants it any more", async () => {
    const { squares, pending } = source();
    const a = new AbortController();
    const b = new AbortController();
    const first = squares.want(KEY, a.signal).catch(() => "gone");
    const second = squares.want(KEY, b.signal).catch(() => "gone");
    a.abort();
    expect(await first).toBe("gone");
    expect(pending[0]!.signal.aborted).toBe(false);
    b.abort();
    expect(await second).toBe("gone");
    expect(pending[0]!.signal.aborted).toBe(true);
    expect(squares.get(KEY)).toBeUndefined();
  });

  it("asks again for one that failed, less and less often, and has its tiles drawn when it comes", async () => {
    const { squares, src, pending } = source();
    const want = squares.want(KEY, never);
    pending[0]!.reject(new Error("502"));
    const square = await want;
    expect(square.state).toBe("failed");
    square.blank.set("13/2046/3381", { z: 13, x: 2046, y: 3381 });
    squares.retry([KEY], Date.now());
    expect(src.fetch).toHaveBeenCalledTimes(1);
    squares.retry([KEY], Date.now() + 8_000);
    expect(src.fetch).toHaveBeenCalledTimes(2);
    pending[1]!.reject(new Error("502"));
    await vi.waitFor(() => expect(square.state).toBe("failed"));
    squares.retry([KEY], Date.now() + 8_000);
    expect(src.fetch).toHaveBeenCalledTimes(2);
    // The connection is back: at once.
    squares.retry([KEY]);
    pending[2]!.resolve(new Uint8Array());
    await vi.waitFor(() => expect(src.redraw).toHaveBeenCalledWith([{ z: 13, x: 2046, y: 3381 }]));
    expect(square.blank.size).toBe(0);
  });

  it("asks nobody about places FEMA doesn't map", async () => {
    const { squares, src } = source();
    const square = await squares.want("4096/2700", never);
    expect(square.state).toBe("ready");
    expect(square.cells?.every((c) => c === 1 << ZONE.none)).toBe(true);
    expect(src.fetch).not.toHaveBeenCalled();
  });
});

describe("the key's view", () => {
  const bounds = { west: -90.12, east: -90.03, south: 29.92, north: 29.98 };
  const keys = squaresIn(bounds).map((s) => s.key);
  const of = (square: (i: number) => { state: "ready" | "failed" | "loading"; cells: Uint8Array | null } | undefined) => (key: string) => {
    const s = square(keys.indexOf(key));
    return s && { ...s, blank: new Map() };
  };
  const with_ = (zone: number) => ({ state: "ready" as const, cells: new Uint8Array(1024).fill(1 << zone) });

  it("covers the view", () => {
    expect(keys).toContain(`${Math.floor(xOf(-90.07))}/${Math.floor(yOf(29.95))}`);
    expect(keys.length).toBe(new Set(keys).size);
    expect(keys.length).toBeGreaterThan(3);
  });

  it("asks to zoom in farther out", () => {
    expect(floodView(bounds, 12.9, false, () => undefined, "dark").close).toBe(false);
  });

  it("names the zones in view", () => {
    const v = floodView(bounds, 13, false, of((i) => with_(i ? ZONE.other : ZONE.levee)), "dark");
    expect([hasZone(v, "levee"), hasZone(v, "high")]).toEqual([true, false]);
    expect(noHighRisk(v)).toBe(true);
  });

  it("never says there's no high risk while a part is missing, unmapped or not worked out", () => {
    for (const other of [with_(ZONE.none), with_(ZONE.unknown), with_(ZONE.high), { state: "failed" as const, cells: null }, { state: "loading" as const, cells: null }]) {
      expect(noHighRisk(floodView(bounds, 13, false, of((i) => (i ? with_(ZONE.other) : other)), "dark"))).toBe(false);
    }
  });

  it("tells some failures from all, and loading from both", () => {
    const failed = { state: "failed" as const, cells: null };
    expect(floodView(bounds, 13, false, of(() => failed), "dark")).toMatchObject({ failed: "all", loading: false });
    expect(floodView(bounds, 13, false, of((i) => (i ? with_(ZONE.other) : failed)), "dark").failed).toBe("some");
    expect(floodView(bounds, 13, false, () => undefined, "dark").loading).toBe(true);
  });

  it("says when a tilted map sees farther than the zones go", () => {
    const near = of((i) => (i ? with_(ZONE.other) : undefined));
    expect(floodView(bounds, 13, true, near, "dark").far).toBe(true);
    expect(floodView(bounds, 13, false, near, "dark").far).toBe(false);
  });
});
