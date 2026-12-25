import { afterEach, expect, it, vi } from "vitest";
import { setClock, trueNow } from "@/lib/feeds/true-time";
import { useNow } from "./use-now";

// One component, drawn once: its states, and its effect to run when the page would.
const drawn = vi.hoisted(() => ({ sets: [] as unknown[], effect: (() => {}) as () => (() => void) | void }));
vi.mock("react", () => ({
  useState: (init: unknown) => [typeof init === "function" ? (init as () => unknown)() : init, (v: unknown) => void drawn.sets.push(v)],
  useEffect: (run: typeof drawn.effect) => void (drawn.effect = run),
}));
vi.stubGlobal("document", { addEventListener: () => {}, removeEventListener: () => {} });
vi.stubGlobal("window", { addEventListener: () => {}, removeEventListener: () => {} });
afterEach(() => {
  setClock(0, false);
  drawn.sets = [];
});

it("notices that the clock turned out wrong between the first drawing and its effect", () => {
  useNow();
  setClock(-30 * 60_000, true);
  const stop = drawn.effect()!;
  expect(drawn.sets).toHaveLength(1);
  expect(Math.abs((drawn.sets[0] as number) - trueNow())).toBeLessThan(1_000);
  stop();
});

it("doesn't draw anything again when nothing changed", () => {
  useNow();
  drawn.effect()!();
  expect(drawn.sets).toEqual([]);
});
