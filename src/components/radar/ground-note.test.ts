import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { translator } from "@/lib/i18n/core";
import { GroundNote } from "./scan-note";
import type { RadarData } from "./use-radar-data";

vi.mock("@/lib/i18n/use-t", () => ({ useT: () => translator("en") }));

const says = (zoom: number, west = -97.6, satelliteMap = true) => {
  const data = { zoom: () => zoom, bbox: { west, east: west + 0.1, south: 35.1, north: 35.2 }, radar: { satelliteMap } } as unknown as RadarData;
  return renderToStaticMarkup(createElement(GroundNote, { data })).replace(/<[^>]*>/g, "");
};

it("the ground pictures' years stand on the map where those pictures are, and nowhere else", () => {
  expect(says(15)).toBe("Ground pictures from 2012 to 2021, not of today");
  expect(says(11)).toBe("");
  expect(says(15, 2.3)).toBe(""); // Paris has none
  expect(says(15, -97.6, false)).toBe("");
});
