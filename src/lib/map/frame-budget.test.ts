import { describe, expect, it, vi } from "vitest";
import { LOOK_AT, makeFrameBudget, type FrameLevel } from "./frame-budget";

function moving(start?: FrameLevel) {
  const heard = new Set<() => void>();
  let t = 0;
  const map = { on: (_: "render", f: () => void) => heard.add(f), off: (_: "render", f: () => void) => heard.delete(f), isMoving: () => state.moves };
  const state = { moves: true, heard, draw: (n: number, ms: number) => { for (let i = 0; i < n; i++) { t += ms; for (const f of heard) f(); } } };
  return { ...state, state, budget: makeFrameBudget(map, { now: () => t, start }) };
}

describe("the budget of drawing time", () => {
  it("stays full while the map keeps up", () => {
    const { budget, draw } = moving();
    budget.join("a", () => {});
    draw(LOOK_AT * 4, 17);
    expect(budget.level).toBe("full");
  });
  it("goes down a step at a time when it doesn't, and tells everyone", () => {
    const { budget, draw } = moving();
    const [a, b] = [vi.fn(), vi.fn()];
    budget.join("a", a);
    budget.join("b", b);
    draw(LOOK_AT + 1, 60);
    expect(budget.level).toBe("less");
    draw(LOOK_AT + 1, 60);
    draw(LOOK_AT * 5, 60);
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
    const { budget, draw, heard } = moving();
    const b = vi.fn();
    const leave = budget.join("a", () => {});
    const other = budget.join("b", b);
    draw(LOOK_AT + 1, 60);
    leave();
    expect(b).toHaveBeenLastCalledWith("full");
    other();
    expect(heard.size).toBe(0);
  });
  it("starts careful on a phone, and gives it everything when it's quick", () => {
    const { budget, draw } = moving("less");
    budget.join("a", () => {});
    expect(budget.level).toBe("less");
    draw(LOOK_AT + 1, 30);
    expect(budget.level).toBe("less");
    draw(LOOK_AT * 2 + 2, 16);
    expect(budget.level).toBe("full");
  });
  it("doesn't go up again once it was too much", () => {
    const { budget, draw } = moving("less");
    budget.join("a", () => {});
    draw(LOOK_AT + 1, 60);
    draw(LOOK_AT * 4, 16);
    expect(budget.level).toBe("least");
  });
});
