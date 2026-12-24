import type { Map as MlMap } from "maplibre-gl";
import { act, createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { barePage } from "@/hooks/test-page";
import { clampPadding, type Padding } from "@/lib/map/padding";
import { besideBar, useRadarCamera, worthMoving } from "./use-radar-camera";

describe("the radar camera's padding", () => {
  const on = (top: number, right = 102) => ({ top, right, bottom: 12, left: 16 });

  it("stays where it is while a card grows or shrinks by a line of text", () => {
    // The radar's caption: two lines for a scan, one for an estimate, every round of the loop.
    expect(worthMoving(on(168), on(162))).toBe(false);
    expect(worthMoving(on(162), on(168))).toBe(false);
  });

  it("follows what really covers the map, and small steps that add up", () => {
    expect(worthMoving(on(168), on(16))).toBe(true);
    expect(worthMoving(on(168), on(168, 494))).toBe(true);
    // The map keeps the padding it was given, so a second line counts with the first.
    expect(worthMoving(on(168), on(168 + 18))).toBe(false);
    expect(worthMoving(on(168), on(168 + 36))).toBe(true);
    // A map that hasn't been told of any yet.
    expect(worthMoving({}, on(168))).toBe(true);
  });

  it("doesn't push the place down when a phone's alerts come or go", () => {
    const phone = (top: number, bottom = 8) => ({ top, right: 8, bottom, left: 8 });
    // 88 px of alerts arrive, and leave.
    expect(besideBar(phone(8), phone(96), 88)).toEqual(phone(8));
    expect(besideBar(phone(8), phone(8), 0)).toEqual(phone(8));
    // A map that was framed clear of them stays so, also when the sheet opens.
    expect(besideBar(phone(96), phone(96, 300), 88)).toEqual(phone(96, 300));
    expect(besideBar(phone(8), phone(96, 300), 88)).toEqual(phone(8, 300));
    // The alerts got shorter: no more room than they take.
    expect(besideBar(phone(96), phone(52), 44)).toEqual(phone(52));
    // Without such a bar, what covers the top counts in full.
    expect(besideBar(phone(8), phone(168), 0)).toEqual(phone(168));
  });

  describe("when a phone's alerts come late", () => {
    afterEach(() => vi.unstubAllGlobals());
    /** Opens a map this high, lets `then` happen to it, has `bar` px of alerts come in and says how much of the top the map leaves out. */
    async function topAfter(height: number, bar: number, then: (on: Record<string, (e: object) => void>) => void = () => {}) {
      const el = barePage();
      vi.stubGlobal("requestAnimationFrame", (f: () => void) => (f(), 0));
      vi.stubGlobal("cancelAnimationFrame", () => {});
      let padding: Partial<Padding> = {};
      const on: Record<string, (e: object) => void> = {};
      const go = (o: { padding: Padding }) => (padding = o.padding);
      const map = { getContainer: () => ({ clientWidth: 360, clientHeight: height }), getPadding: () => padding, isMoving: () => false, on: (t: string, f: () => void) => (on[t] = f), off: () => {}, jumpTo: go, easeTo: go } as unknown as MlMap;
      const phone = (top: number) => ({ top, right: 8, bottom: 8, left: 8 });
      function Camera({ padding, bar }: { padding: Padding; bar: number }) {
        useRadarCamera(map, padding, false, () => {}, bar);
        return null;
      }
      const root = (await import("react-dom/client")).createRoot(el);
      const show = (p: { padding: Padding; bar: number }) => act(async () => root.render(createElement(Camera, p)));
      await show({ padding: phone(8), bar: 0 });
      then(on);
      await show({ padding: phone(8 + bar), bar });
      const { top } = padding;
      await act(async () => root.unmount());
      return top;
    }

    it("moves the place out from under one that takes a large part of a small map, unless the person has moved it", async () => {
      expect(await topAfter(480, 88)).toBe(8);
      expect(await topAfter(330, 132)).toBe(140);
      expect(await topAfter(330, 132, (on) => on.movestart!({ originalEvent: {} }))).toBe(8);
      // The map's own moves aren't the person's.
      expect(await topAfter(330, 132, (on) => on.movestart!({}))).toBe(140);
    });
  });

  it("leaves a third of the map to frame things in", () => {
    expect(clampPadding({ top: 300, right: 0, bottom: 300, left: 0 }, 800, 600)).toEqual({ top: 195, right: 0, bottom: 195, left: 0 });
  });
});
