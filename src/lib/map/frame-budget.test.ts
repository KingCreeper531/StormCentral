import { describe, expect, it, vi } from "vitest";
import { LOOK_AT, makeFrameBudget, QUIET_MS, type FrameLevel } from "./frame-budget";

function moving(start?: FrameLevel) {
  const heard = new Set<() => void>();
  const ended = new Set<() => void>();
  let t = 0;
  const map = { on: (type: "render" | "moveend", f: () => void) => (type === "render" ? heard : ended).add(f), off: (type: "render" | "moveend", f: () => void) => (type === "render" ? heard : ended).delete(f), isMoving: () => state.moves };
  const state = { moves: true, heard, draw: (n: number, ms: number) => { for (let i = 0; i < n; i++) { t += ms; for (const f of heard) f(); } } };
  /** The finger lets go. */
  const rest = () => {
    state.moves = false;
    for (const f of ended) f();
    state.moves = true;
  };
  return { ...state, state, rest, budget: makeFrameBudget(map, { now: () => t, start }) };
}

describe("the budget of drawing time", () => {
  it("stays full while the map keeps up", () => {
    const { budget, draw } = moving();
    budget.join("a", () => {});
    draw(LOOK_AT * 4, 17);
    expect(budget.level).toBe("full");
  });
  it("goes down a step with each movement when it doesn't, never in the middle of one, and tells everyone", () => {
    const { budget, draw, rest } = moving();
    const [a, b] = [vi.fn(), vi.fn()];
    budget.join("a", a);
    budget.join("b", b);
    draw(LOOK_AT * 5, 60);
    expect(budget.level).toBe("full");
    rest();
    expect(budget.level).toBe("less");
    draw(LOOK_AT * 5, 60);
    rest();
    rest();
    expect(a.mock.calls.flat()).toEqual(["full", "less", "least"]);
    expect(b.mock.calls).toEqual(a.mock.calls);
  });
  it("doesn't take a map at rest or a pause for a slow one", () => {
    const { budget, draw, state } = moving();
    budget.join("a", () => {});
    draw(LOOK_AT * 2, 1000);
    state.moves = false;
    draw(LOOK_AT * 2, 60);
    expect(budget.level).toBe("full");
  });
  it("starts over when a part leaves, and listens to nothing when all have", () => {
    const { budget, draw, heard, rest } = moving();
    const b = vi.fn();
    const leave = budget.join("a", () => {});
    const other = budget.join("b", b);
    draw(LOOK_AT + 1, 60);
    rest();
    leave();
    rest();
    expect(b).toHaveBeenLastCalledWith("full");
    other();
    expect(heard.size).toBe(0);
  });
  it("starts careful on a phone, and gives it everything when it's quick", () => {
    const { budget, draw, rest } = moving("less");
    budget.join("a", () => {});
    expect(budget.level).toBe("less");
    draw(LOOK_AT + 1, 30);
    expect(budget.level).toBe("less");
    draw(LOOK_AT * 2 + 2, 16);
    rest();
    expect(budget.level).toBe("full");
  });
  it("goes up again only after a quiet moment, and waits longer each time it was too much", () => {
    vi.useFakeTimers();
    const { budget, draw, rest, state } = moving();
    const slow = () => {
      state.moves = true;
      draw(LOOK_AT + 1, 60);
      rest();
      draw(LOOK_AT * 4, 16);
      rest();
      state.moves = false;
    };
    budget.join("a", () => {});
    slow();
    expect(budget.level).toBe("less");
    vi.advanceTimersByTime(QUIET_MS);
    expect(budget.level).toBe("full");
    slow();
    vi.advanceTimersByTime(QUIET_MS);
    expect(budget.level).toBe("less");
    vi.advanceTimersByTime(QUIET_MS);
    expect(budget.level).toBe("full");
    vi.useRealTimers();
  });
});
