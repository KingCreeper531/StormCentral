import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TropicalList } from "./tropical-list";

const list = (typhoons: boolean, warned: boolean) => renderToStaticMarkup(createElement(TropicalList, { storms: [], typhoons, warned, timeZone: "UTC", selectedId: null, onSelect: () => {} }));

describe("the list of tropical cyclones without any", () => {
  it("is empty only where the National Hurricane Center looks", () => {
    expect(list(false, true)).toContain("No active tropical cyclones");
  });
  it("never says there's no typhoon in the western Pacific", () => {
    for (const warned of [true, false]) {
      const html = list(true, warned);
      expect(html).not.toContain("No active");
      expect(html).toContain("typhoons of the western Pacific");
      // Guam has the National Weather Service; Tokyo doesn't.
      expect(html.includes("typhoon warnings for your place are under Warnings")).toBe(warned);
    }
  });
});
