import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { surfaceOf } from "../opening/alert-rows";
import { Segmented } from "./segmented";
import { Tabs } from "./tabs";

// With forced colours (Windows contrast themes) backgrounds, shadows and see-through borders are gone.
const src = path.resolve(import.meta.dirname, "../..");
const options = [{ value: "a", label: "One" }, { value: "b", label: "Two" }];

it("a switch has an edge around what's picked: an underline doesn't reach a label that's a box of its own", () => {
  const h = renderToStaticMarkup(createElement(Segmented, { options, value: "a", onChange: () => {}, ariaLabel: "x" }));
  const [one, two] = h.match(/<button[^>]*>/g)!;
  expect(one).toContain("forced-colors:border-[CanvasText]");
  expect(two).toContain("forced-colors:border-[Canvas]");
});

it("only the tab that's open has a line under it", () => {
  const h = renderToStaticMarkup(createElement(Tabs, { items: options, value: "a", onChange: () => {}, ariaLabel: "x" }));
  const [one, two] = h.match(/<button[^>]*>/g)!;
  expect(two).toContain("forced-colors:border-[Canvas]");
  expect(one).not.toContain("forced-colors:border-[Canvas]");
});

it("the large temperature has no ground of its own, which lay over the line under it, and today's bar is there", () => {
  const css = readFileSync(path.join(src, "app/globals.css"), "utf8");
  expect(css).toMatch(/@media \(forced-colors: active\) \{[\s\S]*?\.display-num \{\s*color: CanvasText;\s*forced-color-adjust: none;/);
  expect(readFileSync(path.join(src, "components/daily/now.tsx"), "utf8")).toContain("rounded-[3px] bg-ink forced-colors:bg-[CanvasText]");
});

it("whatever is pressed or picked in a list has an edge, by one rule for all, and the drawing's colors keep their color", () => {
  const css = readFileSync(path.join(src, "app/globals.css"), "utf8");
  // Without weight of its own (:where), or the ring of the keyboard's focus would be lost on what's pressed.
  expect(css).toMatch(/:where\(\[aria-pressed="true"\], \[aria-current="true"\]\) \{\s*outline: 2px solid CanvasText;/);
  expect(css).toMatch(/\[aria-pressed\]\[style\*="background"\]/);
  // A list of radio buttons with only a border to tell them apart has it on the picked one alone.
  expect(readFileSync(path.join(src, "components/pro/layers/rules-form.tsx"), "utf8")).toContain('"border-transparent hover:border-line-strong forced-colors:border-[Canvas]"');
});

it("a warning's row that asks for more has the thicker frame: its orange or red is gone", () => {
  const css = readFileSync(path.join(src, "app/globals.css"), "utf8");
  expect(css).toMatch(/@media \(forced-colors: active\) \{[\s\S]*?\[data-warning-line\]:is\(\.bg-warn-2, \.bg-urgent-2\) \{\s*border: 3px solid CanvasText;/);
  // The rule goes by the rows' grounds: they have to be these.
  expect(surfaceOf("red")).toMatch(/\bbg-warn-2\b/);
  expect(surfaceOf("orange")).toMatch(/\bbg-urgent-2\b/);
  expect(surfaceOf(null)).not.toMatch(/bg-(warn|urgent)-2/);
});
