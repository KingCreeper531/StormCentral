import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { expect, it } from "vitest";
import { ColorLine } from "./color-hint";
import type { RadarData } from "./use-radar-data";

const say = ({ family = "reflectivity", safeColors = false, ranked = [] as object[], inKey = false } = {}) =>
  renderToString(createElement(ColorLine, { inKey, data: { product: { family }, radar: { safeColors }, alerts: { ranked } } as unknown as RadarData }));

it("asks whether the colors are hard to tell apart, where that helps", () => {
  expect(say()).toContain("Colors hard to tell apart?");
  expect(say({ family: "velocity" })).toBe("");
});
it("doesn't ask who has the safe colors on, wherever they were switched on", () => {
  expect(say({ safeColors: true })).toBe("");
});
it("isn't there while a warning holds for the place", () => {
  expect(say({ ranked: [{ inside: true, alert: { event: "Tornado Warning" } }] })).toBe("");
  expect(say({ ranked: [{ inside: false, alert: { event: "Tornado Warning" } }] })).toContain("Colors hard");
});
it("stands in the Key whatever holds, with nothing to close, until the colors are on", () => {
  const html = say({ inKey: true, ranked: [{ inside: true, alert: { event: "Tornado Warning" } }] });
  expect(html).toContain("Colors hard");
  expect(html).not.toContain('aria-label="Close"');
  expect(say({ inKey: true, safeColors: true })).toBe("");
});
