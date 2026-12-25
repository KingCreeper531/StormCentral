import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it } from "vitest";
import "@/lib/i18n/all";
import { qk } from "@/hooks/queries";
import type { OpeningModel } from "@/hooks/use-opening";
import type { WeatherAlert } from "@/lib/api/types";
import { translator } from "@/lib/i18n/core";
import { UNIT_PRESETS } from "@/lib/weather/units";
import { AlertRow } from "./alert-rows";
import { edgeLine, NearWarning, warningsBeside } from "./near-warning";

const NOW = Date.parse("2026-12-25T06:30:00Z");
const PLACE = { name: "Willimantic, Connecticut", lat: 41.71, lon: -72.21 };
/** A square of 0.2 degrees whose western edge is this many degrees east of the place. */
const square = (east: number) => ({ type: "Polygon" as const, coordinates: [[[PLACE.lon + east, 41.6], [PLACE.lon + east + 0.2, 41.6], [PLACE.lon + east + 0.2, 41.8], [PLACE.lon + east, 41.8], [PLACE.lon + east, 41.6]]] });
const warning = (id: string, east: number, more: Partial<WeatherAlert> = {}) =>
  ({ id, event: "Flash Flood Warning", source: "nws", severity: "Severe", rank: 70, tags: [], hazards: {}, description: "", headline: "", instruction: null, areaDesc: "", sent: new Date(NOW - 3_600_000).toISOString(), onset: null, expires: "2026-12-25T02:45:00-05:00", ends: "2026-12-25T02:45:00-05:00", geometry: square(east), ...more }) as unknown as WeatherAlert;
const model = (around: WeatherAlert[], opening: object = {}, lang: "en" | "es" = "en") =>
  ({ around, place: PLACE, opening: { example: null, kind: "quiet", alerts: [], storm: null, ...opening }, say: { t: translator(lang), units: UNIT_PRESETS.imperial, now: NOW, timeZone: "America/New_York" } }) as unknown as OpeningModel;
/** `kept`: the country's list the page still has, from so many minutes ago. */
const html = (m: OpeningModel, kept?: { alerts: WeatherAlert[]; min: number }) => {
  const client = new QueryClient();
  if (kept) client.setQueryData(qk.nationalAlerts, { alerts: kept.alerts }, { updatedAt: NOW - kept.min * 60_000 });
  return renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(NearWarning, { model: m, Row: AlertRow })));
};
const beside = (...m: Parameters<typeof warningsBeside>) => warningsBeside(...m).map((n) => n.alert.id);
const text = (...m: Parameters<typeof html>) => html(...m).replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/[\s\u00a0]+/g, " ").trim();

describe("a warning whose outline ends just beside the place", () => {
  let near: WeatherAlert;
  beforeEach(() => void (near = warning("near", 0.06)));

  it("is named with where its edge is from the point we check: part of a searched town may be in it", () => {
    expect(text(model([near]))).toContain("until 2:45 AM EST Its edge is 3.1 mi east of the point we check for Willimantic. If you're out that way, check the map");
    expect(text(model([near], {}, "es"))).toContain("Su borde está a 3.1 mi al este del punto que revisamos para Willimantic.");
    expect(text(model([near]))).not.toContain("isn't in it");
  });

  it("is measured from where the phone last found the person, and has no number close by: a position can be off by miles", () => {
    const [m, close] = [model([near]), model([warning("close", 0.01)])];
    const line = (of: OpeningModel, me: boolean, lang: "en" | "es" = "en") => edgeLine(warningsBeside(of)[0]!, model([], {}, lang), me).replace(/\u00a0/g, " ");
    expect(line(m, true)).toBe("Its edge is 3.1 mi east of where your phone last found you. Check the map");
    expect(line(m, true, "es")).toBe("Su borde está a 3.1 mi al este de donde tu teléfono te ubicó por última vez. Mira el mapa");
    expect([line(close, true), line(close, false), line(close, true, "es"), line(close, false, "es")]).toEqual(["Right beside you", "Right beside Willimantic", "Justo al lado de ti", "Justo al lado de Willimantic"]);
  });

  const tornado = (id: string, east: number, more: Partial<WeatherAlert> = {}) => warning(id, east, { event: "Tornado Warning", rank: 90, ...more });

  it("is the nearest of the worst kind, whatever comes first in the list, and an emergency farther off is a second", () => {
    expect(beside(model([tornado("far", 0.18), near, tornado("near", 0.04)]))).toEqual(["near"]);
    expect(beside(model([tornado("pds", 0.18, { tags: ["PDS"] }), tornado("near", 0.04)]))).toEqual(["near", "pds"]);
    expect(beside(model([warning("ffe", 0.1, { tags: ["FLASH FLOOD EMERGENCY"], rank: 95 }), tornado("t", 0.12)]))).toEqual(["t", "ffe"]);
    expect(beside(model([tornado("far", 0.18), tornado("pds", 0.04, { tags: ["PDS"] })]))).toEqual(["pds"]);
  });

  it("says in the title of the farther one why it's there", () => {
    const two = (tag: string, lang: "en" | "es" = "en") => text(model([tornado("bad", 0.18, { tags: [tag] }), tornado("near", 0.04)], {}, lang));
    expect(two("PDS")).toMatch(/^Tornado Warning until .* Tornado Warning: particularly dangerous situation until /);
    expect(two("PDS", "es")).toMatch(/^Aviso de tornado hasta .* Aviso de tornado: situación particularmente peligrosa hasta /);
    expect(two("TORNADO EMERGENCY")).toMatch(/^Tornado Warning until .* Tornado Emergency until /);
  });

  it("isn't silenced by another kind right beside the place, which is told already", () => {
    const wind = warning("wind", 0.01, { event: "Severe Thunderstorm Warning", rank: 80 });
    for (const said of [{ notice: { about: "beside" } }, { kind: "storm", official: { is: "beside" } }]) {
      expect(beside(model([wind, tornado("t", 0.04)], said))).toEqual(["t"]);
      expect(beside(model([wind], said))).toEqual([]);
      expect(beside(model([tornado("told", 0.01), tornado("t", 0.04)], said))).toEqual([]);
    }
    // An emergency of another kind here is no reason either.
    const flood = warning("own", -0.1, { tags: ["FLASH FLOOD EMERGENCY"], rank: 99 });
    expect(beside(model([tornado("t", 0.04)], { alerts: [flood] }))).toEqual(["t"]);
  });

  it("stays until the warning's end when no newer list comes, with the time of the last one", () => {
    const m = model([], { alerts: [] });
    expect(text(m, { alerts: [near], min: 14 })).toContain("check the map. Last checked 1:16 AM EST, 14 min ago . Read the full text");
    expect(text(m, { alerts: [near], min: 9 })).toBe("");
    expect(text(m, { alerts: [warning("ended", 0.06, { ends: "2026-12-25T06:20:00Z", expires: "2026-12-25T06:20:00Z" })], min: 14 })).toBe("");
    // Nobody has said that it's right beside the place.
    expect(text(model([], { notice: { about: "beside" } }), { alerts: [warning("close", 0.01)], min: 14 })).toContain("Right beside Willimantic. Last checked");
  });

  it("isn't one that is cancelled, or replaced by a newer one in the list", () => {
    expect(beside(model([warning("a", 0.06, { headline: "The Flash Flood Warning has been cancelled." })]))).toEqual([]);
    expect(beside(model([warning("a", 0.04), warning("b", 0.08, { references: ["a"] })]))).toEqual(["b"]);
  });

  it("has the true distance beside a long edge too", () => {
    const [w, s, e, n] = [PLACE.lon + 0.03, PLACE.lat - 0.52, PLACE.lon + 1, PLACE.lat + 0.55];
    const found = warningsBeside(model([warning("long", 0, { geometry: { type: "Polygon", coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] } })]))[0]!;
    expect(found.km).toBeCloseTo(2.49, 1);
    expect(found.edge.lat).toBeCloseTo(PLACE.lat, 5);
  });

  it("neither looks like one to act on nor is read out by itself", () => {
    expect(html(model([near]))).not.toMatch(/bg-(warn|urgent)|role="(alert|status)"|aria-live/);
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
      expect(beside(model([other])), other.id).toEqual([]);
  });

  it("is left out where one as bad is on, or it's named already, or nothing is known, or the place is an example", () => {
    const own = warning("own", -0.1);
    for (const opening of [{ alerts: [own] }, { storm: { alert: near } }, { kind: "unknown" }, { example: "Norman" }]) expect(beside(model([near, own], opening))).toEqual([]);
    // A tornado warning beside a flood is worth a line.
    expect(beside(model([near, own, tornado("t", 0.06)], { alerts: [own] }))).toEqual(["t"]);
  });

  it("is never of the kind that is on here, however much worse: it would read as if the place's own weren't for it", () => {
    const own = warning("own", -0.1, { event: "Tornado Warning", rank: 90 });
    const seen = warning("seen", 0.06, { event: "Tornado Warning", rank: 90, tags: ["OBSERVED"] });
    expect(beside(model([seen, own], { alerts: [own] }))).toEqual([]);
  });
});
