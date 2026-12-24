import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { DRAW_COLOR_NAMES, DRAW_COLORS } from "@/lib/draw/shapes";
import { DrawToolbar } from "./draw-tools";

it("calls the drawing colors by name, not by code", () => {
  expect(DRAW_COLOR_NAMES).toHaveLength(DRAW_COLORS.length);
  const html = renderToStaticMarkup(createElement(DrawToolbar));
  for (const name of DRAW_COLOR_NAMES) expect(html).toContain(`aria-label="Color ${name}"`);
  expect(html).not.toContain('aria-label="Color #');
});
