import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it } from "vitest";
import "@/lib/i18n/all";
import type { OpeningModel } from "@/hooks/use-opening";
import type { WeatherAlert } from "@/lib/api/types";
import { translator } from "@/lib/i18n/core";
import { UNIT_PRESETS } from "@/lib/weather/units";
import { AlertRow } from "./alert-rows";
import { NearWarning, warningBeside } from "./near-warning";

const NOW = Date.parse("2026-12-25T06:30:00Z");
const PLACE = { name: "Willimantic, Connecticut", lat: 41.71, lon: -72.21 };
/** A square of 0.2 degrees whose western edge is this many degrees east of the place. */
const square = (east: number) => ({ type: "Polygon" as const, coordinates: [[[PLACE.lon + east, 41.6], [PLACE.lon + east + 0.2, 41.6], [PLACE.lon + east + 0.2, 41.8], [PLACE.lon + east, 41.8], [PLACE.lon + east, 41.6]]] });
const warning = (id: string, east: number, more: Partial<WeatherAlert> = {}) =>
  ({ id, event: "Flash Flood Warning", source: "nws", severity: "Severe", rank: 70, tags: [], hazards: {}, description: "", headline: "", instruction: null, areaDesc: "", sent: new Date(NOW - 3_600_000).toISOString(), onset: null, expires: "2026-12-25T02:45:00-05:00", ends: "2026-12-25T02:45:00-05:00", geometry: square(east), ...more }) as unknown as WeatherAlert;
const model = (around: WeatherAlert[], opening: object = {}, lang: "en" | "es" = "en") =>
  ({ around, place: PLACE, opening: { example: null, kind: "quiet", alerts: [], storm: null, ...opening }, say: { t: translator(lang), units: UNIT_PRESETS.imperial, now: NOW, timeZone: "America/New_York" } }) as unknown as OpeningModel;
const text = (m: OpeningModel) => renderToStaticMarkup(createElement(NearWarning, { model: m, Row: AlertRow })).replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/[\s\u00a0]+/g, " ").trim();

describe("a warning whose outline ends just beside the place", () => {
  let near: WeatherAlert;
  beforeEach(() => void (near = warning("near", 0.06)));

  it("is named with where it is and that the place isn't in it, in both languages", () => {
    expect(text(model([near]))).toContain("until 2:45 AM EST 3.1 mi east of Willimantic, which isn't in it");
    expect(text(model([near], {}, "es"))).toContain("A 3.1 mi al este de Willimantic, que queda fuera");
    expect(text(model([warning("edge", 0.004)]))).toContain("Right beside Willimantic, which isn't in it");
  });

  it("neither looks like one to act on nor is read out by itself", () => {
    const html = renderToStaticMarkup(createElement(NearWarning, { model: model([near]), Row: AlertRow }));
    expect(html).not.toMatch(/bg-(warn|urgent)|role="(alert|status)"|aria-live/);
  });

  it("isn't for one that covers the place, is far, over, ahead, or only a watch", () => {
    for (const other of [
      warning("over", -0.1),
      warning("far", 0.3),
      warning("ended", 0.06, { ends: "2026-12-25T06:00:00Z", expires: "2026-12-25T06:00:00Z" }),
      warning("later", 0.06, { onset: "2026-12-25T07:00:00Z" }),
      warning("watch", 0.06, { event: "Flood Watch" }),
      warning("county", 0.06, { geometry: null }),
    ])
      expect(warningBeside(model([other])), other.id).toBeNull();
  });

  it("is left out where one as bad is on, or it's named already, or nothing is known, or the place is an example", () => {
    const own = warning("own", -0.1);
    for (const opening of [{ alerts: [own] }, { storm: { alert: near } }, { kind: "unknown" }, { example: "Norman" }]) expect(warningBeside(model([near, own], opening))).toBeNull();
    // A tornado warning beside a flood is worth a line.
    const tornado = warning("t", 0.06, { event: "Tornado Warning", rank: 90 });
    expect(warningBeside(model([near, own, tornado], { alerts: [own] }))?.alert.id).toBe("t");
  });
});
