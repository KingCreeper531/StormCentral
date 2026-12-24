import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import type { RiverSite } from "@/lib/api/types";
import { Rivers } from "./rivers-panel";

it("shows a gauge's whole name in the list: on a phone it stands nowhere else", () => {
  const name = "North Canadian River below Lake Overholser near Oklahoma City, OK";
  const site = { id: "1", name, distanceKm: 5, discharge: null, gageHeight: null, lat: 35, lon: -97 } as unknown as RiverSite;
  const html = renderToStaticMarkup(createElement(Rivers, { sites: [site], selected: null, onSelect: () => {}, error: null, loading: false, timeZone: "America/Chicago" }));
  const row = new RegExp(`class="([^"]*)">${name}`).exec(html)?.[1];
  expect(row).toBeDefined();
  expect(row).not.toMatch(/truncate|line-clamp/);
});
