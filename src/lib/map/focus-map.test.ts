import { afterEach, beforeEach, expect, it, vi } from "vitest";

/** A page with nothing but what the keyboard is on. */
const body = {};
let on: object;
let there: { focus: () => void } | null;
const page = { querySelector: () => there } as unknown as ParentNode;
let focus: typeof import("./can-draw");
const map = () => {
  const m = { focus: () => void (on = m) };
  return (there = m);
};
/** MapLibre takes its map off the page. */
const gone = () => ([on, there] = [on === there ? body : on, null]);

beforeEach(async () => {
  [on, there] = [body, null];
  vi.stubGlobal("document", { body, querySelector: () => there, get activeElement() { return on; } });
  vi.resetModules();
  focus = await import("./can-draw");
});
afterEach(() => vi.unstubAllGlobals());

it("whoever was on the last map is on the next one, once", () => {
  const first = map();
  focus.focusMap();
  expect(on).toBe(first);
  focus.leaveFocus(first as unknown as Element);
  gone();
  const next = map();
  focus.takeFocus(page);
  expect(on).toBe(next);
  on = body;
  focus.takeFocus(page);
  expect(on).toBe(body);
});

it("a map that never had it doesn't take it", () => {
  const first = map();
  focus.leaveFocus(first as unknown as Element);
  gone();
  map();
  focus.takeFocus(page);
  expect(on).toBe(body);
});

it("sent to the map while there's none: the next one takes them", () => {
  focus.focusMap();
  expect(on).toBe(body);
  const m = map();
  focus.takeFocus();
  expect(on).toBe(m);
});

it("whoever has gone on to something else isn't called back, nor later", () => {
  focus.focusMap();
  map();
  const button = (on = {});
  focus.takeFocus(page);
  expect(on).toBe(button);
  on = body;
  focus.takeFocus(page);
  expect(on).toBe(body);
});
