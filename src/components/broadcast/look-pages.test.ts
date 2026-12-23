import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { stationPlate } from "@/lib/broadcast/kinds";
import { DEFAULT_ACCENT } from "@/store/broadcast-store";
import { StationControls } from "./look-pages";

describe("the station's logo while setting up", () => {
  it("stands on the plate it has on the picture, so a white one can be seen", () => {
    const [, behind] = /<span[^>]*style="background:([^";]+)[^"]*"[^>]*><img/.exec(renderToStaticMarkup(createElement(StationControls))) ?? [];
    expect(behind).toBe(stationPlate(DEFAULT_ACCENT).fill);
  });
});
