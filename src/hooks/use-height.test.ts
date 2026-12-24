import { act, createElement, useEffect } from "react";
import type { Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { barePage } from "./test-page";
import { useHeight } from "./use-height";

afterEach(() => vi.unstubAllGlobals());

it("has a new height drawn, effects and all, before the browser paints the page it was measured on", async () => {
  let measured: (heights: number[]) => void = () => {};
  const seen: Element[] = [];
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(f: (e: object[]) => void) {
        measured = (heights) => f(heights.map((h, i) => ({ target: seen[i], borderBoxSize: [{ inlineSize: 390, blockSize: h }] })));
      }
      observe = (el: Element) => void seen.push(el);
      unobserve = () => {};
      disconnect = () => {};
    },
  );
  const moved: string[] = [];
  let drawn = 0;
  function Page() {
    const [bar, barH] = useHeight();
    const [legend, legendH] = useHeight();
    drawn++;
    // The map's camera goes by them (map-view: setPadding).
    useEffect(() => void moved.push(`${barH} ${legendH}`), [barH, legendH]);
    return [createElement("p", { ref: bar, key: "bar" }), createElement("p", { ref: legend, key: "legend" })];
  }
  const { createRoot } = await import("react-dom/client");
  let root!: Root;
  await act(async () => {
    root = createRoot(barePage());
    root.render(createElement(Page));
  });
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", false);
  expect(moved).toEqual(["0 0"]);
  const before = drawn;
  // The browser calls it between laying the page out and painting it.
  measured([88, 140]);
  expect(moved).toEqual(["0 0", "88 140"]);
  expect(drawn).toBe(before + 1);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await act(async () => root.unmount());
});
