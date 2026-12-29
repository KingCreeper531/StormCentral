import { afterEach, expect, it, vi } from "vitest";
import { watchInsets, type Insets } from "./use-insets";

const NONE: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
/** What the phone keeps for itself, and who looks at the probe's size: by the box each asked for, as a browser tells them. */
let now = NONE;
let watching: { by: object; box: string; last: string; tell: () => void }[] = [];
const boxes = (): Record<string, string> => ({ "content-box": `${now.left} ${now.top}`, "border-box": `${now.left + now.right} ${now.top + now.bottom}` });
const change = (next: Insets) => {
  now = next;
  for (const w of watching) if (w.last !== (w.last = boxes()[w.box]!)) w.tell();
};

function start() {
  now = NONE;
  watching = [];
  class Observer {
    constructor(readonly tell: () => void) {}
    observe(_: unknown, { box = "content-box" } = {}) {
      // Asked again for the same element, an observer forgets the first box.
      this.disconnect();
      watching.push({ by: this, box, last: "", tell: this.tell });
    }
    disconnect() {
      watching = watching.filter((w) => w.by !== this);
    }
  }
  const probe = { style: {}, remove: vi.fn() };
  vi.stubGlobal("ResizeObserver", Observer);
  vi.stubGlobal("document", { createElement: () => probe, documentElement: { appendChild: () => {} } });
  vi.stubGlobal("window", { addEventListener: () => {}, removeEventListener: () => {} });
  vi.stubGlobal("getComputedStyle", () => ({ width: `${now.left}px`, height: `${now.top}px`, paddingRight: `${now.right}px`, paddingBottom: `${now.bottom}px` }));
  const told: Insets[] = [];
  return { told, probe, stop: watchInsets((i) => told.push(i)) };
}
afterEach(() => vi.unstubAllGlobals());

it("hears of every side, also when the window keeps its size", () => {
  const { told, probe, stop } = start();
  for (const next of [{ ...NONE, right: 47 }, { ...NONE, right: 47, bottom: 21 }, { ...NONE, left: 47, bottom: 21 }, { ...NONE, top: 47 }, NONE]) {
    change(next);
    expect(told.at(-1)).toEqual(next);
  }
  // Turned the other way round, both together are as wide as before.
  change({ ...NONE, left: 47 });
  change({ ...NONE, right: 47 });
  expect(told.at(-1)).toEqual({ ...NONE, right: 47 });
  stop();
  expect(watching).toEqual([]);
  expect(probe.remove).toHaveBeenCalled();
});
