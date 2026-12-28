import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { expect, it } from "vitest";
import type { WeatherAlert } from "@/lib/api/types";
import "@/lib/i18n/all";
import { AlertList } from "./alert-list";
import { WarningSquares } from "./warning-squares";

const a = { id: "x", event: "Flash Flood Warning", tags: ["FLASH FLOOD EMERGENCY", "OBSERVED"], headline: null, description: "", instruction: null, severity: "Extreme", areaDesc: "Kerr, TX", sender: "NWS", sent: "2026-07-04T09:00:00Z", effective: "2026-07-04T09:00:00Z", onset: null, ends: null, expires: "2026-07-04T15:00:00Z", hazards: {}, color: "#8b0000", rank: 1, geometry: null } as unknown as WeatherAlert;
const more = { where: (x: { areaDesc: string }) => [x.areaDesc], selectedId: null, onSelect: () => {}, now: Date.parse("2026-07-04T10:00:00Z"), timeZone: "America/Chicago", emptyTitle: "" };

it("Radar's list and squares call an emergency an emergency, once, with what else is known beside it", () => {
  const list = renderToString(createElement(AlertList, { items: [{ alert: a, distanceKm: 0, inside: true }], ...more } as never));
  const squares = renderToString(createElement(WarningSquares, { items: [a], reportsFor: () => ({ tornadoes: 0, reports: [] }), ...more } as never));
  const pds = renderToString(createElement(AlertList, { items: [{ alert: { ...a, event: "Tornado Warning", tags: ["PDS"] }, distanceKm: 0, inside: true }], ...more } as never));
  expect(pds).toContain(">Particularly dangerous situation<");
  for (const html of [list, squares]) {
    expect(html).toContain(">Flash Flood Emergency<");
    expect(html).not.toMatch(/>Flash flood emergency<|Flash Flood Warning/);
    expect(html).toContain(">Tornado observed<");
  }
});
