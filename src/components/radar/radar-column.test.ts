import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { OpeningModel } from "@/hooks/use-opening";
import "@/lib/i18n/all";
import type { WeatherAlert } from "@/lib/api/types";
import { translator } from "@/lib/i18n/core";
import { describeWarning } from "@/lib/opening";
import { UNIT_PRESETS } from "@/lib/weather/units";
import { HiddenColumn, lineOf } from "./radar-column";

vi.mock("../shell/place-header", () => ({ PlaceHeader: () => null }));

it("says what to do first in the one line that stays of a warning, in both languages", () => {
  const alert = { id: "f", event: "Flash Flood Warning", source: "nws", severity: "Severe", tags: [], hazards: {}, headline: "", description: "", instruction: null, areaDesc: "New London, CT", sent: "2026-12-25T00:23:00-05:00", onset: null, expires: "2026-12-25T02:45:00-05:00", ends: "2026-12-25T02:45:00-05:00", geometry: null } as unknown as WeatherAlert;
  const says = (lang: "en" | "es") => {
    const say = { t: translator(lang), units: UNIT_PRESETS.imperial, now: Date.parse("2026-12-25T06:30:00Z"), timeZone: "America/New_York" };
    const { name, until, level } = lineOf(describeWarning(alert, { name: "Norwich, CT", lat: 41.52, lon: -72.08 }, say, { applies: true, alerts: [alert] }), say);
    return [name, until, level];
  };
  expect(says("en")).toEqual(["Move to higher ground now", "Flash Flood Warning until 2:45 AM EST", "orange"]);
  expect(says("es")).toEqual(["Ve a un terreno más alto ahora", "Aviso de inundaciones repentinas hasta las 2:45 a.m. EST", "orange"]);
});

it("says on a phone held sideways that a storm was lost from sight: its card had nothing but the place's name", () => {
  const NOTE = "A storm was due here about 8:52 AM. Its radar has gone silent, so we can't see it now.";
  const card =
    renderToStaticMarkup(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(HiddenColumn, { opening: { opening: { kind: "quiet", warning: null, notice: null, alerts: [] }, say: { now: 0, t: translator("en"), units: UNIT_PRESETS.imperial, timeZone: "America/New_York" }, place: { name: "Norfolk, VA", lat: 36.85, lon: -76.29 }, tracks: [], marks: [], trackNote: NOTE, trackStatus: "ready" } as unknown as OpeningModel, mapped: true, count: 0, onShow() {} })));
  expect(card).toContain("Its radar has gone silent");
  expect(card).toContain("Follow official warnings.");
});
