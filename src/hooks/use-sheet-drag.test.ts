import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useSheetDrag } from "./use-sheet-drag";

// One sheet without a browser: its effects run when they're set up, and frames come when the test says so.
vi.mock("react", () => ({
  useCallback: (f: unknown) => f,
  useEffect: (run: () => void) => void run(),
  useLayoutEffect: (run: () => void) => void run(),
  useRef: (current: unknown) => ({ current }),
  useState: (init: unknown) => [init, () => {}],
}));

let frames: ((time: number) => void)[];
let less: boolean;
let win: EventTarget;
beforeEach(() => {
  frames = [];
  win = new EventTarget();
  vi.stubGlobal("window", Object.assign(win, { matchMedia: () => ({ matches: less }) }));
  vi.stubGlobal("requestAnimationFrame", (f: (time: number) => void) => frames.push(f));
  vi.stubGlobal("cancelAnimationFrame", () => {});
  vi.stubGlobal("document", { documentElement: { dataset: {} } });
  vi.stubGlobal("setTimeout", (f: () => void) => f());
});
afterEach(() => vi.unstubAllGlobals());

/** A sheet at rest at 600 px, which goes to 300 px when it's let go. */
const useSheet = () => useSheetDrag({ rest: 600, end: 600, letGo: () => ({ to: 300 }) });

/** Takes it, moves it by `dy`, waits (ms) and lets go. */
function drag({ ref, grab }: ReturnType<typeof useSheetDrag>, dy: number, lower = 0, wait = 0) {
  const el = { dataset: { sheet: "700" }, offsetHeight: 700 - lower, style: { transform: "", setProperty: () => {}, removeProperty: () => {} } };
  ref.current = el as unknown as HTMLDivElement;
  const at = (y: number) => ({ isPrimary: true, button: 0, pointerId: 1, pageX: 0, pageY: y });
  grab({ ...at(0), timeStamp: performance.now() } as unknown as React.PointerEvent);
  win.dispatchEvent(Object.assign(new Event("pointermove"), at(dy)));
  frames.splice(0).forEach((f) => f(performance.now()));
  const held = el.style.transform;
  win.dispatchEvent(Object.defineProperty(Object.assign(new Event("pointerup"), at(dy)), "timeStamp", { value: performance.now() + wait }));
  return { held, el };
}

it("glides to where it rests", function useGlide() {
  less = false;
  const { held, el } = drag(useSheet(), -100);
  expect([held, el.style.transform]).toEqual(["translateY(500px)", "translateY(500px)"]);
  expect(frames.length).toBeGreaterThan(0);
});

it("is there at once for people who asked for less motion, and still follows the finger", function useJump() {
  less = true;
  const { held, el } = drag(useSheet(), -100);
  expect([held, el.style.transform]).toEqual(["translateY(500px)", "translateY(300px)"]);
  expect(frames).toEqual([]);
});

it("starts from where a warning's bar keeps its upper edge, and lets go where it is", function useLowered() {
  less = false;
  const letGo = vi.fn(() => ({ to: 0 }));
  const { held } = drag(useSheetDrag({ rest: 0, end: 600, letGo }), 100, 150, 200);
  // Without: 100 px, all of them behind the bar.
  expect(held).toBe("translateY(250px)");
  expect(letGo).toHaveBeenCalledWith(250);
});

it("goes back after a short pull, whatever is nearest", function useShort() {
  less = true;
  const letGo = vi.fn(() => ({ to: 0 }));
  const { el } = drag(useSheetDrag({ rest: 100, end: 120, letGo }), 20, 0, 200);
  expect(letGo).not.toHaveBeenCalled();
  expect(el.style.transform).toBe("translateY(100px)");
});
