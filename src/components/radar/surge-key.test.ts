import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import "@/lib/i18n/all";
import { translator, type Lang } from "@/lib/i18n/core";
import { forecastSource, riskSource, type SurgeStorm } from "@/lib/surge/model";
import type { SurgeMap } from "@/lib/surge/when";
import { SurgeKey } from "./surge-key";

const page = vi.hoisted(() => ({ lang: "en", storms: [] as object[] }));
vi.mock("@/lib/i18n/use-t", () => ({ useT: () => translator(page.lang as Lang) }));
vi.mock("@/hooks/use-format", () => ({ useFormat: () => ({ units: { height: "ft" } }) }));
vi.mock("@/hooks/use-surge", () => ({
  useSurge: (kind: SurgeMap) => ({ source: kind === "auto" ? forecastSource({ storms: page.storms as SurgeStorm[] }) : riskSource(kind), storms: page.storms, at: null, loading: false, failed: false }),
}));

// The Jersey shore on a day with a winter storm.
const loc = { lat: 39.95, lon: -74.1 };
const bbox = { west: -75, east: -73, south: 39, north: 41 };
const key = (kind: SurgeMap, event: string, { variant = "card", zoom = 9, inside = true }: { variant?: "card" | "line" | "key"; zoom?: number; inside?: boolean } = {}) =>
  renderToStaticMarkup(createElement(SurgeKey, { kind, variant, data: { loc, bbox, zoom: () => zoom, placeName: "Toms River", now: 0, alerts: { ranked: [{ inside, alert: { event } }] } } } as unknown as React.ComponentProps<typeof SurgeKey>));
beforeEach(() => void Object.assign(page, { lang: "en", storms: [] }));

const OTHER_WATER = "This map isn&#x27;t about the coastal flooding you are warned of now. Your alert says what is expected.";
it("a coastal flood warning from a winter storm: no word of a forecast there never is, and a risk map isn't taken for this flood", () => {
  expect(key("auto", "Coastal Flood Warning")).toBe("");
  for (const variant of ["card", "line", "key"] as const) {
    expect(key("3", "Coastal Flood Warning", { variant })).toContain(OTHER_WATER);
    expect(key("3", "Coastal Flood Advisory", { variant })).toContain(OTHER_WATER);
    expect(key("3", "Winter Storm Warning", { variant })).not.toContain(OTHER_WATER);
    expect(key("3", "Coastal Flood Warning", { variant, inside: false })).not.toContain(OTHER_WATER);
  }
  page.lang = "es";
  expect(key("3", "Coastal Flood Warning")).toContain("Este mapa no trata de la inundación costera de la que se te avisa ahora.");
});

it("where NOAA doesn't say from how far out it draws a map, a coast without color isn't left to speak for itself", () => {
  const storm = (coarsest: number | null) => ({ layer: 25, at: "2026-09-01T00:00:00Z", bounds: bbox, coarsest, areas: [[[[-75, 39], [-73, 39], [-73, 41], [-75, 41], [-75, 39]]]], bin: "AT1", name: "Ian", only: true });
  for (const variant of ["card", "line", "key"] as const) {
    page.storms = [storm(null)];
    expect(key("auto", "Storm Surge Warning", { variant, zoom: 8 })).toContain("Zoom in: from far out, parts of this map may be missing.");
    expect(key("auto", "Storm Surge Warning", { variant, zoom: 10 })).not.toContain("Zoom in");
    page.storms = [storm(200)];
    expect(key("auto", "Storm Surge Warning", { variant, zoom: 8 })).toContain("Zoom in to see it.");
    page.storms = [storm(12_800)];
    expect(key("auto", "Storm Surge Warning", { variant, zoom: 8 })).not.toContain("Zoom in");
  }
});
