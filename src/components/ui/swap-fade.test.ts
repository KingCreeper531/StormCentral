import { readFileSync } from "node:fs";
import { beforeEach, expect, it, vi } from "vitest";
import { placeViews } from "./swap-fade";

const screen = { scrollY: 0, scrollTo: ({ top }: { top: number }) => void (screen.scrollY = top) };
beforeEach(() => {
  screen.scrollY = 0;
  vi.stubGlobal("window", screen);
});

/** Two pages in the same place, 544 px high each; `leaving` is taken out of the flow by its attribute, as in globals.css. */
function twoPages() {
  const page = () => ({ style: { cssText: "" }, leaving: false, offsetLeft: 0, offsetWidth: 360, offsetTop: 52 });
  const [radar, angler] = [page(), page()];
  const parentElement = { querySelectorAll: () => [radar, angler].filter((p) => p.leaving) };
  Object.defineProperty(angler, "offsetTop", { get: () => (radar.leaving ? 52 : 52 + 544) });
  const show = (now: typeof radar, old: typeof radar) => {
    now.leaving = false;
    old.leaving = true;
    placeViews(Object.assign(now, { parentElement }) as unknown as HTMLElement);
  };
  return { radar, angler, show };
}

it("a page that leaves fades where it stood", () => {
  const { radar, angler, show } = twoPages();
  show(angler, radar);
  expect([radar.style.cssText, angler.style.cssText]).toEqual(["top:52px;left:0px;width:360px", ""]);
});

it("a page that comes back while it's leaving has its own place again, and the other one leaves", () => {
  const { radar, angler, show } = twoPages();
  show(angler, radar);
  show(radar, angler);
  expect([radar.style.cssText, angler.style.cssText]).toEqual(["", "top:52px;left:0px;width:360px"]);
});

it("the new page is seen from its top, and the old one fades where it stood on the screen", () => {
  const { radar, angler, show } = twoPages();
  screen.scrollY = 900;
  show(angler, radar);
  expect([screen.scrollY, radar.style.cssText]).toEqual([0, "top:-848px;left:0px;width:360px"]);
  // What already leaves keeps its place at the next change.
  placeViews(Object.assign(angler, { parentElement: { querySelectorAll: () => [radar] } }) as unknown as HTMLElement);
  expect(radar.style.cssText).toBe("top:-848px;left:0px;width:360px");
});

it("nothing scrolls when no page leaves: at the start, and once the old one is gone", () => {
  const { angler } = twoPages();
  screen.scrollY = 900;
  placeViews(Object.assign(angler, { parentElement: { querySelectorAll: () => [] } }) as unknown as HTMLElement);
  expect(screen.scrollY).toBe(900);
});

it("what leaves is out of the page's flow by the style sheet, before anything is measured", () => {
  const css = readFileSync("src/app/globals.css", "utf8");
  expect(css.match(/\.swap\[data-leaving\] \{[^}]*\}/)![0]).toMatch(/position: absolute;/);
});
