import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import "@/lib/i18n/all";
import { translator, type Lang } from "@/lib/i18n/core";
import type { WeatherAlert } from "@/lib/api/types";
import { IbwInspector } from "./ibw-inspector";

const NOW = Date.parse("2026-05-20T21:00:00Z");
const page = vi.hoisted(() => ({ lang: "en" }));
vi.mock("@/lib/i18n/use-t", () => ({ useT: () => translator(page.lang as Lang) }));
vi.mock("@/hooks/use-now", () => ({ useNow: () => NOW }));

const alert = (event: string, tags: string[] = [], ends = "2026-05-20T21:45:00Z") =>
  ({ id: event, event, tags, headline: null, description: "HAZARD...Tornado.\n\nSOURCE...Radar.\n\nIMPACT...Danger.", instruction: null, severity: "Severe", areaDesc: "Cleveland, OK", sender: "NWS Norman", sent: "2026-05-20T20:50:00Z", effective: "2026-05-20T20:50:00Z", onset: null, expires: ends, ends, hazards: {}, color: "#f00", rank: 1, geometry: null }) as unknown as WeatherAlert;
const text = (a: WeatherAlert, lang: Lang) => {
  page.lang = lang;
  return renderToStaticMarkup(createElement(IbwInspector, { alert: a, at: NOW, timeZone: "America/Chicago", onClose: () => {} }));
};

describe("the warning inspector", () => {
  beforeEach(() => void (page.lang = "en"));

  it("says what to do in the page's own first words, by the tags too", () => {
    expect(text(alert("Tornado Warning"), "en")).toContain(">Take cover now.<");
    expect(text(alert("Tornado Warning"), "es")).toContain(">Refúgiate ahora.<");
    expect(text(alert("Severe Thunderstorm Warning"), "es")).toContain(">Entra a un edificio ahora.<");
    expect(text(alert("Severe Thunderstorm Warning", ["DESTRUCTIVE"]), "es")).toContain(">Refúgiate ahora.<");
    expect(text(alert("Flash Flood Warning"), "en")).toContain(">Move to higher ground now.<");
  });

  it("sends nobody to shelter for a warning that is over", () => {
    for (const lang of ["en", "es"] as const) expect(text(alert("Tornado Warning", [], "2026-05-20T20:55:00Z"), lang)).not.toMatch(/Take cover|Refúgiate/);
  });

  it("offers Spanish in English, and in Spanish says that the warning's text is English", () => {
    expect(text(alert("Tornado Warning"), "en")).toContain("Ver en español");
    expect(text(alert("Tornado Warning"), "en")).not.toContain("In English:");
    expect(text(alert("Tornado Warning"), "es")).not.toContain("Ver en español");
    expect(text(alert("Tornado Warning"), "es")).toContain("En inglés:");
  });
});
