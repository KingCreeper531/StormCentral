import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import type { WeatherAlert } from "@/lib/api/types";
import { DetailHeader, scrollToShow } from "./radar-panel";

it("keeps the chosen tab in sight when the row beside the frame's time gets narrower", () => {
  // Layers, 42 wide at 193: whole in a row of 252, gone in one of 193.
  expect(scrollToShow(193, 42, 0, 252)).toBe(0);
  const narrow = scrollToShow(193, 42, 0, 193);
  expect(narrow).toBe(58);
  expect(193 + 42).toBeLessThanOrEqual(narrow + 193);
  // Already in sight: a row someone scrolled stays where it is.
  expect(scrollToShow(193, 42, narrow, 193)).toBe(narrow);
  expect(scrollToShow(16, 60, 58, 193)).toBe(0);
});

it("gives an opened warning's title room for whole words with large text", () => {
  const alert = { id: "a", event: "Severe Thunderstorm Warning", color: "#f90", tags: [] } as unknown as WeatherAlert;
  const html = renderToStaticMarkup(createElement(DetailHeader, { active: { kind: "alert", id: "a", alert }, onBack: () => {} }, createElement("span", null, "2:00 PM")));
  const row = /^<div class="([^"]*)"/.exec(html)![1]!.split(" ");
  const title = /<h2[^>]*class="([^"]*)"[^>]*>Severe Thunderstorm Warning</.exec(html)![1]!.split(" ");
  // What stands beside the title goes under it once the title would get narrower than this, which grows with the text.
  expect(row).toContain("flex-wrap");
  expect(title.find((c) => c.startsWith("basis-"))).toMatch(/^basis-\[[\d.]+rem\]$/);
  // The buttons don't grow with the text: they'd take that room again.
  expect(row).toContain("[--spacing:4px]");
});
