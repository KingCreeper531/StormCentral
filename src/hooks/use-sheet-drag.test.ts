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
});
afterEach(() => vi.unstubAllGlobals());

/** Takes the sheet at rest at 600 px, moves it by `dy` and lets go; where it goes from there is 300 px. */
function useDrag(dy: number) {
  const { ref, grab } = useSheetDrag({ rest: 600, end: 600, off: false, letGo: () => ({ to: 300 }) });
  const el = { style: { transform: "" } };
  ref.current = el as unknown as HTMLDivElement;
  const at = (y: number) => ({ isPrimary: true, button: 0, pointerId: 1, pageX: 0, pageY: y });
  grab({ ...at(0), timeStamp: performance.now() } as unknown as React.PointerEvent);
  win.dispatchEvent(Object.assign(new Event("pointermove"), at(dy)));
  frames.splice(0).forEach((f) => f(performance.now()));
  const held = el.style.transform;
  win.dispatchEvent(Object.assign(new Event("pointerup"), at(dy)));
  return { held, el };
}

it("glides to where it rests", function useGlide() {
  less = false;
  const { held, el } = useDrag(-100);
  expect([held, el.style.transform]).toEqual(["translateY(500px)", "translateY(500px)"]);
  expect(frames.length).toBeGreaterThan(0);
});

it("is there at once for people who asked for less motion, and still follows the finger", function useJump() {
  less = true;
  const { held, el } = useDrag(-100);
  expect([held, el.style.transform]).toEqual(["translateY(500px)", "translateY(300px)"]);
  expect(frames).toEqual([]);
});
