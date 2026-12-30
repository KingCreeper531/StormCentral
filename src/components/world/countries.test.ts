import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { sourceOf } from "@/lib/world/sources";

const NOW = Date.parse("2026-12-30T10:00:00Z");
const web = vi.hoisted(() => ({ data: undefined as unknown }));
vi.mock("@/hooks/use-now", () => ({ useNow: () => NOW }));
vi.mock("@/hooks/use-world-warnings", () => ({ TOO_OLD_MS: 1e15, useWorldMap: () => ({ data: web.data, dataUpdatedAt: NOW }), useWorldWords: () => ({}) }));
import { WorldCountries } from "./countries";

const one = (id: string, more: object = {}) => ({
  id: `ie:${id}`, source: "ie", danger: "wind", level: { word: "Yellow", color: "#ffeb3b", step: 1 }, severity: "Moderate", asks: [], sent: "2026-12-29T21:40:57Z", begins: null, ends: "2026-12-30T23:59:00Z",
  where: [`Coast ${id}`], area: null, names: { "en-GB": `Gale ${id}` }, url: null, ...more,
});
const shown = (warnings: object[], undrawn: string[]) => {
  web.data = { waiting: [], sources: [{ ...sourceOf("ie")!, tells: { is: "partial", asOf: NOW, unread: false, undrawn: true }, count: warnings.length, undrawn, box: null, pack: null, warnings }] };
  return renderToStaticMarkup(createElement(WorldCountries));
};

it("a warning without an outline is told with its name, level, places and times; one that's over or on the map isn't", () => {
  const html = shown([one("A"), one("B", { ends: "2026-12-30T09:59:00Z" }), one("C", { area: { by: "regions", geometry: { type: "Polygon", coordinates: [] } } })], ["Coast A"]);
  for (const text of ["Wind warning", "Gale A", "Yellow level", "Coast A", "Until "]) expect(html).toContain(text);
  expect(html).not.toMatch(/Gale [BC]|Their places/);
});

it("one drawn only in part is told too, also beside another with the same place's name", () => {
  const area = { by: "regions", geometry: null, lacking: true };
  const html = shown([one("Red", { level: { word: "Red", color: "#e53935", step: 3 }, where: ["Donegal, Lough Foyle"], area }), one("Yellow", { where: ["Donegal, Lough Foyle"] })], ["Donegal, Lough Foyle"]);
  for (const text of ["Gale Red", "Red level", "It also holds for places outside the shape.", "Gale Yellow"]) expect(html).toContain(text);
});

it("of very many, the rest by their number and their own places, however few the server names", () => {
  const all = Array.from({ length: 32 }, (_, i) => one(`N${i}`, { where: [`Coast N${i}`, `Bank N${i}`] }));
  // The server stops at 60 names: these are the first thirty's.
  const html = shown(all, all.slice(0, 30).flatMap((w) => w.where));
  expect(html.match(/<article/g)).toHaveLength(30);
  expect(html).toContain("And 2 more without a place on the map. Their places: Coast N30, Bank N30, Coast N31, Bank N31.");
  expect(shown(all.slice(0, 31), [])).toContain("And 1 more without a place on the map. Their places: Coast N30, Bank N30.");
  // Mexico's name no places.
  const nameless = shown(all.map((w) => ({ ...w, where: [] })), []);
  expect(nameless).toContain("And 2 more without a place on the map.");
  expect(nameless).not.toContain("Their places");
});

it("by a device's clock that nobody has checked nothing is taken off", () => {
  vi.stubGlobal("window", {});
  try {
    expect(shown([one("B", { ends: "2026-12-30T09:59:00Z" })], [])).toContain("Gale B");
  } finally {
    vi.unstubAllGlobals();
  }
});
