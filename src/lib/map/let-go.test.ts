import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { endDragsAnywhere } from "./let-go";

class Mouse extends Event {
  constructor(type: string, readonly init: { button?: number; clientX?: number; clientY?: number; pointerType?: string } = {}) {
    super(type);
  }
}
const list = {};
const canvas = {};
let page: EventTarget;
let el: EventTarget & { contains?: (n: unknown) => boolean };
let ups: Mouse[];

/** The button let go over `over`. */
const letGo = (over: object, pointerType = "mouse") => {
  const e = Object.assign(new Event("pointerup"), { pointerType, button: 0, clientX: 12, clientY: 34 });
  Object.defineProperty(e, "target", { get: () => over });
  page.dispatchEvent(e);
};

beforeEach(() => {
  [page, el, ups] = [new EventTarget(), new EventTarget(), []];
  el.contains = (n) => n === canvas;
  el.addEventListener("mouseup", (e) => ups.push(e as Mouse));
  vi.stubGlobal("window", page);
  vi.stubGlobal("MouseEvent", Mouse);
  endDragsAnywhere({ getCanvasContainer: () => el } as never);
});
afterEach(() => vi.unstubAllGlobals());

it("a drag that ends beside the map ends for the map, too, where the mouse is", () => {
  el.dispatchEvent(new Mouse("mousedown"));
  letGo(list);
  expect(ups.map((u) => u.init)).toEqual([{ button: 0, clientX: 12, clientY: 34 }]);
  letGo(list); // A click in the list afterwards is none of the map's business.
  expect(ups).toHaveLength(1);
});

it("the map isn't told twice of what it hears itself, nor of what didn't begin on it, nor of a finger", () => {
  letGo(list);
  el.dispatchEvent(new Mouse("mousedown"));
  letGo(canvas);
  el.dispatchEvent(new Mouse("mousedown"));
  letGo(list, "touch");
  expect(ups).toEqual([]);
});
