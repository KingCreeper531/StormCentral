import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LOOK_AT, makeFrameBudget, QUIET_MS, REST_MS, type FrameLevel } from "./frame-budget";

function moving(start?: FrameLevel) {
  const heard = { render: new Set<() => void>(), moveend: new Set<() => void>() };
  let t = 0;
  const map = { on: (e: "render" | "moveend", f: () => void) => heard[e].add(f), off: (e: "render" | "moveend", f: () => void) => heard[e].delete(f), isMoving: () => state.moves };
  const state = { moves: true };
  const draw = (n: number, ms: number) => {
    for (let i = 0; i < n; i++) {
      t += ms;
      for (const f of heard.render) f();
    }
  };
  const end = () => {
    state.moves = false;
    for (const f of heard.moveend) f();
  };
  /** One gesture: moved for a while, let go, and the map at rest. */
  const gesture = (n: number, ms: number) => {
    state.moves = true;
    draw(n, ms);
    end();
    vi.advanceTimersByTime(REST_MS);
  };
  return { state, heard, draw, end, gesture, budget: makeFrameBudget(map, { now: () => t, start }) };
}
const SECOND = LOOK_AT + 1;

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("the budget of drawing time", () => {
  it("stays full while the map keeps up", () => {
    const { budget, gesture } = moving();
    budget.join("a", () => {});
    gesture(LOOK_AT * 4, 17);
    expect(budget.level).toBe("full");
  });
  it("goes down a step at a time when it doesn't, and tells everyone", () => {
    const { budget, gesture } = moving();
    const [a, b] = [vi.fn(), vi.fn()];
    budget.join("a", a);
    budget.join("b", b);
    gesture(SECOND, 60);
    expect(budget.level).toBe("less");
    gesture(SECOND, 60);
    gesture(LOOK_AT * 5, 60);
    expect(a.mock.calls.flat()).toEqual(["full", "less", "least"]);
    expect(b.mock.calls).toEqual(a.mock.calls);
  });
  it("changes nothing in the middle of a movement, nor between two swipes", () => {
    const { budget, draw, end, state } = moving();
    budget.join("a", () => {});
    draw(LOOK_AT * 5, 60);
    expect(budget.level).toBe("full");
    end();
    vi.advanceTimersByTime(REST_MS - 50);
    state.moves = true;
    draw(3, 60);
    vi.advanceTimersByTime(REST_MS * 2);
    expect(budget.level).toBe("full");
    end();
    vi.advanceTimersByTime(REST_MS);
    expect(budget.level).toBe("less");
  });
  it("takes from what costs the most before anyone else gives anything", () => {
    const { budget, gesture } = moving();
    const [ground, houses] = [vi.fn(), vi.fn()];
    budget.join("houses", houses);
    budget.giveFirst("ground", 2, ground);
    gesture(SECOND, 60);
    gesture(SECOND, 60);
    expect(ground.mock.calls.flat()).toEqual([0, 1, 2]);
    expect(houses.mock.calls.flat()).toEqual(["full"]);
    gesture(SECOND, 60);
    expect(houses.mock.calls.flat()).toEqual(["full", "less"]);
  });
  it("goes two steps down at once where it's very slow", () => {
    const { budget, gesture } = moving();
    const ground = vi.fn();
    budget.giveFirst("ground", 3, ground);
    gesture(SECOND, 120);
    expect(ground).toHaveBeenLastCalledWith(2);
  });
  it("knows a jerking phone after a few short swipes", () => {
    const { budget, gesture } = moving();
    const ground = vi.fn();
    budget.giveFirst("ground", 3, ground);
    gesture(5, 200);
    expect(ground).toHaveBeenLastCalledWith(0);
    gesture(5, 200);
    expect(ground).toHaveBeenLastCalledWith(2);
  });
  it("gives back a step after a quiet while, the ground's last, and later the next time", () => {
    const { budget, gesture } = moving();
    const ground = vi.fn();
    budget.join("houses", () => {});
    budget.giveFirst("ground", 1, ground);
    gesture(SECOND, 120);
    expect([budget.level, ground.mock.lastCall![0]]).toEqual(["less", 1]);
    vi.advanceTimersByTime(QUIET_MS);
    expect([budget.level, ground.mock.lastCall![0]]).toEqual(["full", 1]);
    vi.advanceTimersByTime(QUIET_MS);
    expect(ground).toHaveBeenLastCalledWith(0);
    gesture(SECOND, 60);
    expect(ground).toHaveBeenLastCalledWith(1);
    vi.advanceTimersByTime(QUIET_MS);
    expect(ground).toHaveBeenLastCalledWith(1);
    vi.advanceTimersByTime(QUIET_MS);
    expect(ground).toHaveBeenLastCalledWith(0);
  });
  it("doesn't take a map at rest or a pause for a slow one", () => {
    const { budget, draw, gesture, state } = moving();
    budget.join("a", () => {});
    gesture(LOOK_AT * 2, 1000);
    state.moves = false;
    draw(LOOK_AT * 2, 60);
    vi.advanceTimersByTime(REST_MS);
    expect(budget.level).toBe("full");
  });
  it("starts over when a part leaves, and listens to nothing when all have", () => {
    const { budget, gesture, heard } = moving();
    const b = vi.fn();
    const leave = budget.giveFirst("a", 1, () => {});
    const other = budget.join("b", b);
    gesture(SECOND, 120);
    leave();
    expect(b).toHaveBeenLastCalledWith("full");
    other();
    expect(heard.render.size + heard.moveend.size).toBe(0);
  });
  it("starts careful on a phone, and gives it everything when it's quick", () => {
    const { budget, gesture } = moving("less");
    budget.join("a", () => {});
    expect(budget.level).toBe("less");
    gesture(SECOND, 30);
    vi.advanceTimersByTime(QUIET_MS * 9);
    expect(budget.level).toBe("less");
    gesture(LOOK_AT * 2 + 2, 16);
    expect(budget.level).toBe("full");
  });
  it("doesn't go up again for being quick once it was too much", () => {
    const { budget, gesture } = moving("less");
    budget.join("a", () => {});
    gesture(SECOND, 60);
    gesture(LOOK_AT * 4, 16);
    expect(budget.level).toBe("least");
  });
});
