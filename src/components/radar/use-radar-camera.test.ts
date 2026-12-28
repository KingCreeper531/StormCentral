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
    /** A page with a map this high, and what the page has the map leave out at the top. */
    async function opened(height: number) {
      const el = barePage();
      let frames: (() => void)[] = [];
      vi.stubGlobal("requestAnimationFrame", (f: () => void) => frames.push(f));
      vi.stubGlobal("cancelAnimationFrame", (n: number) => void (frames[n - 1] = () => {}));
      let padding: Partial<Padding> = {};
      const on: Record<string, (e: object) => void> = {};
      const go = (o: { padding: Padding }) => (padding = o.padding);
      const map = { getContainer: () => ({ clientWidth: 360, clientHeight: height }), getPadding: () => padding, isMoving: () => false, on: (t: string, f: () => void) => (on[t] = f), off: () => {}, jumpTo: go, easeTo: go } as unknown as MlMap;
      function Camera({ map, bar }: { map: MlMap | null; bar: number }) {
        useRadarCamera(map, { top: 8 + bar, right: 8, bottom: 8, left: 8 }, false, () => {}, bar);
        return null;
      }
      const root = (await import("react-dom/client")).createRoot(el);
      return {
        on,
        show: (bar: number, there = true) => act(async () => root.render(createElement(Camera, { map: there ? map : null, bar }))),
        frame() {
          const now = frames;
          frames = [];
          for (const f of now) f();
        },
        top: () => padding.top,
        close: () => act(async () => root.unmount()),
      };
    }
    /** Opens a map this high, lets `then` happen to it, has `bar` px of alerts come in and says how much of the top the map leaves out. */
    async function topAfter(height: number, bar: number, then: (on: Record<string, (e: object) => void>) => void = () => {}) {
      const page = await opened(height);
      await page.show(0);
      page.frame();
      then(page.on);
      await page.show(bar);
      page.frame();
      const top = page.top();
      await page.close();
      return top;
    }

    it("has a new map right in the frame it comes in, also when the alerts are measured in that same frame", async () => {
      const page = await opened(480);
      await page.show(0, false);
      await page.show(88);
      expect(page.top()).toBe(96);
      await page.close();
      const other = await opened(480);
      await other.show(0);
      expect(other.top()).toBe(8);
      await other.show(88);
      expect(other.top()).toBe(96);
      await other.close();
    });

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
  it("keeps a low map's place out from under the warning: a phone held sideways, 740 x 360", () => {
    const pad = clampPadding({ top: 103, right: 8, bottom: 45, left: 8 }, 740, 210);
    expect(pad).toEqual({ top: 103, right: 8, bottom: 45, left: 8 });
    // With nothing but cover some of it is left all the same.
    const { top, bottom } = clampPadding({ top: 180, right: 8, bottom: 45, left: 8 }, 740, 210);
    expect(210 - top - bottom).toBeGreaterThanOrEqual(47);
  });
});
