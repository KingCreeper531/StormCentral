import type { Map as MlMap } from "maplibre-gl";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import "@/lib/i18n/all";
import { translator } from "@/lib/i18n/core";
import type { StormReportKind } from "@/lib/feeds/storm-reports";
import { MarkLines, marksThere } from "./marks-in-key";

const page = vi.hoisted(() => ({ lang: "en" as "en" | "es" }));
vi.mock("@/lib/i18n/use-t", () => ({ useT: () => translator(page.lang) }));

const mapWith = (drawn: Record<string, object[]>) =>
  ({ getLayer: (id: string) => drawn[id], queryRenderedFeatures: ({ layers }: { layers: string[] }) => drawn[layers[0]!]!.map((properties) => ({ properties })) }) as unknown as MlMap;
const kinds = new Map<string, StormReportKind>([["a", "wind"], ["b", "wind-damage"], ["c", "hail"]]);
const words = (there: ReturnType<typeof marksThere>) => renderToStaticMarkup(createElement(MarkLines, there)).replace(/<svg.*?<\/svg>/g, "").replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");

it("names only what is on the map: not a dot that an arrow stands for, nor a report's tile", () => {
  const there = marksThere(mapWith({ "cell-dot": [{ level: 1, shown: 1 }, { level: 3, shown: 1 }, { level: 4, shown: 0 }], "cell-track": [{}], "lsr-dot": [{ id: "a" }, { id: "b" }, { id: "gone" }] }), kinds);
  expect(there).toEqual({ levels: [3, 1], track: true, reports: ["wind", "wind-damage"] });
  expect(words(there)).toBe("|Wind|Orange dot, “Rotating”: a storm with rotation in it. Not a warning|Light gray dot: a storm with some hail possible or weak rotation|Dotted tail of a dot: where the storm is heading in the next hour|");
});

it("says nothing with those layers off, or nothing in sight", () => {
  expect(words(marksThere(mapWith({}), kinds))).toBe("");
  expect(words(marksThere(mapWith({ "cell-dot": [], "cell-track": [], "lsr-dot": [] }), kinds))).toBe("");
});

it("is in Spanish too", () => {
  page.lang = "es";
  expect(words({ levels: [4, 3, 2, 1, 0], track: true, reports: ["tornado", "hail", "wind", "flood", "snow", "other"] })).not.toMatch(/dot|Hail|storm/);
  page.lang = "en";
});
