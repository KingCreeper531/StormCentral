import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { colorName } from "@/lib/color-names";
import { DRAW_COLORS } from "@/lib/draw/shapes";
import { DrawToolbar } from "./draw-tools";

it("calls the drawing colors by name, not by code", () => {
  const html = renderToStaticMarkup(createElement(DrawToolbar, { map: null }));
  for (const c of DRAW_COLORS) expect(html).toContain(`aria-label="Color ${colorName(c)}"`);
  expect(html).not.toContain('aria-label="Color #');
});
