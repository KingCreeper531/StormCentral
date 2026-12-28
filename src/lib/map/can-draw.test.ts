import { act, createElement, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { barePage } from "@/hooks/test-page";

/** How often the device was asked, and what it says. */
let asked: number;
let says: (ask: number) => boolean;
let page: { hidden: boolean; go: (hidden: boolean) => Promise<void> };
let frames: (() => void)[];
let shown: (boolean | undefined)[];
let close: () => Promise<void>;

const pass = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
/** What's drawn is on the screen. */
const frame = () => act(async () => { for (const f of frames.splice(0)) f(); await vi.advanceTimersByTimeAsync(0); await import("./ask-again"); });

async function open({ hidden = false } = {}) {
  const el = barePage();
  const changed = new Set<() => void>();
  page = { hidden, go: (now) => act(async () => { page.hidden = now; for (const f of [...changed]) f(); }) };
  Object.defineProperties(document, { hidden: { get: () => page.hidden, configurable: true }, visibilityState: { get: () => (page.hidden ? "hidden" : "visible"), configurable: true } });
  document.addEventListener = ((type: string, f: () => void) => void (type === "visibilitychange" && changed.add(f))) as never;
  document.removeEventListener = ((_: string, f: () => void) => void changed.delete(f)) as never;
  const made = document.createElement.bind(document);
  document.createElement = ((name: string) => (name === "canvas" ? { getContext: () => (says(asked++) ? { getExtension: () => null } : null) } : made(name))) as never;
  vi.stubGlobal("requestAnimationFrame", (f: () => void) => frames.push(f));
  vi.stubGlobal("cancelAnimationFrame", () => {});
  vi.resetModules();
  const { askGraphics, useCanDraw, useGraphics } = await import("./can-draw");
  const { useDrawn } = await import("@/hooks/use-drawn");
  /** Asks as the map does (components/map/map-view), which has to be known on it before there can be one. */
  const Page = () => {
    const [has, drawn] = [useGraphics(), useDrawn()];
    shown.push(has);
    expect(useCanDraw()).toBe(has !== false);
    useEffect(() => {
      if (drawn && !has) askGraphics();
    }, [drawn, has]);
    return null;
  };
  const root = createRoot(el);
  await act(async () => root.render(createElement(Page)));
  close = () => act(async () => root.unmount());
}

beforeEach(() => {
  vi.useFakeTimers();
  [asked, says, frames, shown] = [0, () => true, [], []];
});
afterEach(async () => {
  await close();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("asks only once something is on the screen: a warning is drawn before", async () => {
  await open();
  await pass(100);
  expect([asked, shown.at(-1)]).toEqual([0, undefined]);
  await frame();
  expect([asked, shown.at(-1)]).toEqual([1, true]);
  await pass(60_000);
  expect(asked).toBe(1);
});

it("takes one bad moment, or two, for no answer", async () => {
  for (const bad of [1, 2]) {
    [asked, shown] = [0, []];
    says = (n) => n >= bad;
    await open();
    await frame();
    await pass(10_000);
    expect([asked, shown.at(-1), shown.includes(false)]).toEqual([bad + 1, true, false]);
    if (bad === 1) await close();
  }
});

it("says that it can't after 1 and 3 seconds more, and asks again when the page is looked at again", async () => {
  says = () => false;
  await open();
  await frame();
  await pass(3_900);
  expect([asked, shown.at(-1)]).toEqual([2, undefined]);
  await pass(200);
  expect([asked, shown.at(-1)]).toEqual([3, false]);
  await pass(60_000);
  expect(asked).toBe(3);
  await page.go(true);
  expect(asked).toBe(3);
  await page.go(false);
  expect([asked, shown.at(-1)]).toEqual([4, false]);
  says = () => true;
  await page.go(true);
  await page.go(false);
  expect([asked, shown.at(-1)]).toEqual([5, true]);
  await page.go(true);
  await page.go(false);
  expect(asked).toBe(5);
});

it("doesn't count a no in the background, where phones take the graphics away", async () => {
  says = () => !page.hidden;
  await open({ hidden: true });
  await pass(60_000);
  expect([asked, shown.at(-1)]).toEqual([1, undefined]);
  await page.go(false);
  await pass(1_000);
  expect([asked, shown.at(-1)]).toEqual([2, true]);
});
