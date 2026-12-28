import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { DEFAULT_RADAR, normalizeRadar } from "@/store/app-store";
import { translator } from "@/lib/i18n/core";
import { loadWords } from "@/lib/i18n/words";
import { MoveButtons } from "./move-buttons";

it("has a button with a name for each way, in both languages", async () => {
  const html = renderToStaticMarkup(createElement(MoveButtons, { map: null, onTouch: () => {} }));
  const names = [...html.matchAll(/<button[^>]*aria-label="([^"]+)"/g)].map((m) => m[1]!);
  expect(names).toEqual(["Move the map left", "Move the map up", "Move the map down", "Move the map right"]);
  await loadWords("es");
  for (const name of names) expect(translator("es")(name)).toMatch(/^Mover el mapa/);
});

it("is off until somebody switches it on", () => {
  expect(DEFAULT_RADAR.moveButtons).toBe(false);
  expect(normalizeRadar({ ...DEFAULT_RADAR, moveButtons: "yes" as never }).moveButtons).toBe(false);
  expect(normalizeRadar({ ...DEFAULT_RADAR, moveButtons: true }).moveButtons).toBe(true);
});
