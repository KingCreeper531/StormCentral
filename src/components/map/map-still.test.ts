import type { Map as MlMap } from "maplibre-gl";
import { afterEach, expect, it, vi } from "vitest";
import { layStill, stillOf } from "./map-still";

afterEach(() => void vi.unstubAllGlobals());

it("isn't made on a hidden page, and one that waits goes when the page is left or touched", () => {
  const page = Object.assign(new EventTarget(), { hidden: true });
  vi.stubGlobal("document", page);
  const redraw = vi.fn();
  expect(stillOf({ redraw } as unknown as MlMap)).toBeNull();
  expect(redraw).not.toHaveBeenCalled();
  const touched: Record<string, () => void> = {};
  const map = { getCanvas: () => ({ after: () => {} }), once: (what: string, f: () => void) => void (touched[what] = f) } as unknown as MlMap;
  for (const leave of [() => page.dispatchEvent(new Event("visibilitychange")), () => touched.wheel!()]) {
    const still = { remove: vi.fn() };
    layStill(map, still as unknown as HTMLCanvasElement);
    expect(still.remove).not.toHaveBeenCalled();
    leave();
    expect(still.remove).toHaveBeenCalledOnce();
  }
});
