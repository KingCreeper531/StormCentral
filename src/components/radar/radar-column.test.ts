import { expect, it } from "vitest";
import "@/lib/i18n/all";
import type { WeatherAlert } from "@/lib/api/types";
import { translator } from "@/lib/i18n/core";
import { describeWarning } from "@/lib/opening";
import { UNIT_PRESETS } from "@/lib/weather/units";
import { lineOf } from "./radar-column";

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
