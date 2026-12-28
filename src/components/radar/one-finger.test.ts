import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (f: string) => readFileSync(path.resolve(import.meta.dirname, "..", f), "utf8");

describe("Radar with one finger", () => {
  it("shares the drawing bar's width among its buttons: on a 320 px phone the X lay outside it", () => {
    const bar = read("draw/draw-tools.tsx");
    expect(bar).toContain("pointer-coarse:w-[336px]");
    // Buttons of 44 px don't shrink by themselves.
    expect(bar).toMatch(/SHARED = "[^"]*pointer-coarse:min-w-0![^"]*pointer-coarse:flex-1/);
    // The colours were dots of 24 px, 6 px apart: the dot stays, what takes the press is as tall as the bar's other buttons.
    expect(bar).toMatch(/aria-label=\{t\("Color \{c\}"[\s\S]{0,260}wide && "[^"]*pointer-coarse:h-11/);
  });

  it("moves the map back into sight for a tool that works on it: the time bar has moved the page up", () => {
    expect(read("../hooks/use-panel-focus.ts")).toContain('if (!scrollBack) ref.current?.scrollIntoView({ block: "nearest" })');
    for (const f of ["draw/draw-tools.tsx", "map/measure-tool.tsx", "radar/archive-panel.tsx", "radar/legend-card.tsx"]) expect(read(f), f).toMatch(/usePanelFocus\(\w+, "\w+"\)/);
    // And above the sheet, not under it.
    expect(read("modes/severe-mode.tsx")).toContain("scrollPaddingBottom: sheet.peek");
  });

  it("keeps clear of a phone's camera and its bar for swiping, held sideways", () => {
    expect(read("../app/globals.css")).toMatch(/@utility safe-x \{\s*padding-right: env\(safe-area-inset-right\);\s*padding-left: var\(--safe-l\);/);
    const page = read("modes/severe-mode.tsx");
    expect(page).toContain("absolute inset-0 flex flex-col safe-x");
    expect(page).toContain('desktop && "pb-[env(safe-area-inset-bottom)]"');
    expect(page).toContain('className="absolute inset-x-0 top-0 z-10 bg-frame safe-x opacity-[0.999]"');
    expect(read("ui/sheet.tsx")).toContain("safe-x");
  });

  it("keeps the tools' menu clear of the camera too", () => {
    expect(read("radar/tools-menu-box.tsx")).toContain("right-[max(12px,env(safe-area-inset-right))]");
  });

  it("gives a channel's row a finger's height", () => {
    expect(read("radar/chaser-streams.tsx")).toContain("py-1.5 pointer-coarse:min-h-11");
  });
});

it("keeps Daily clear of a phone's camera too, held sideways", () => {
  expect(read("shell/app-shell.tsx")).toContain('"safe-sides relative w-full pt-[var(--topbar-h)] pb-[var(--tabbar-h)]"');
  const css = read("../app/globals.css");
  expect(css).toMatch(/@utility safe-sides \{\s*border: 0 solid var\(--color-frame\);\s*border-right-width: env\(safe-area-inset-right\);\s*border-left-width: var\(--safe-l\);/);
  // With forced colors a border has the text's color: 44 px of it.
  expect(css).toMatch(/@media \(forced-colors: active\) \{\s*border-color: Canvas;/);
});
