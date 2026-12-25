import { describe, expect, it } from "vitest";
import { canadaAdvice } from "./canada-advice";
import { parseEccc } from "./feeds/hazards";
import { EVENTS } from "./i18n/es/events";
import { OPENING } from "./i18n/es/opening";
import { translator } from "./i18n/core";
import { openingState } from "./opening";
import { actionFor, slabLevel, stepsFor } from "./warning-advice";

const NOW = Date.parse("2026-12-25T15:00:00Z");
const en = translator("en");
const GASPE = { name: "Gaspé, QC", lat: 48.83, lon: -64.49 };
const square = { type: "Polygon", coordinates: [[[-65, 48.5], [-64, 48.5], [-64, 49.2], [-65, 49.2], [-65, 48.5]]] };
const entry = (name: string, color: string | null, type = "warning") => ({
  id: `1_${name}_fea1-1`,
  geometry: square,
  properties: { alert_code: "X", alert_type: type, alert_name_en: name, alert_text_en: "A text.", feature_name_en: "Gaspé", province: "QC", status_en: "issued", risk_colour_en: color, publication_datetime: "2026-12-25T12:00:00Z", expiration_datetime: "2026-12-26T12:00:00Z" },
});
const parsed = (...a: Parameters<typeof entry>) => parseEccc({ type: "FeatureCollection", features: [entry(...a)] } as never, NOW)[0]!;
/** The level and the page's largest words. */
const shown = (...a: Parameters<typeof entry>) => {
  const w = parsed(...a);
  return [slabLevel(w), slabLevel(w) ? actionFor(w, en) : null];
};

describe("Canada's colors", () => {
  it("in yellow say what may happen, in a row of the page and not in its largest letters", () => {
    for (const name of ["storm surge warning", "coastal flooding warning", "wind warning", "Les Suêtes wind warning", "rainfall warning", "snowfall warning", "winter storm warning", "blizzard warning", "snow squall warning", "freezing rain warning", "hurricane warning", "extreme cold warning"]) expect(shown(name, "yellow"), name).toEqual([null, null]);
    const o = openingState({ place: GASPE, local: [], national: [parsed("storm surge warning", "yellow")], checkedAt: NOW, covered: false, canada: "some", theirAt: NOW } as never, { t: en, now: NOW, timeZone: "America/Toronto", units: {} } as never);
    expect(o.warning).toBeNull();
    expect(o.rows.map((r) => [r.level, r.alert.advice?.meaning])).toEqual([[null, "High water and waves can flood low shores. Stay back from the water."]]);
  });
  it("in orange and red say what to do, for every kind, and lead", () => {
    const table: [string, string, string][] = [
      ["storm surge warning", "Leave now if you are told to", "Leave now if you are told to"],
      ["coastal flooding warning", "Leave now if you are told to", "Leave now if you are told to"],
      ["hurricane warning", "Leave now if you are told to", "Leave now if you are told to"],
      ["blizzard warning", "Put off travel if you can", "Stay off the roads"],
      ["snow squall warning", "Put off travel if you can", "Stay off the roads"],
      ["freezing rain warning", "Put off travel if you can", "Stay off the roads"],
      ["flash freeze warning", "Put off travel if you can", "Stay off the roads"],
      ["rainfall warning", "Stay out of flood water", "Stay out of flood water"],
      ["Wreckhouse wind warning", "Stay indoors, away from windows", "Stay indoors, away from windows"],
      ["tropical storm warning", "Stay indoors, away from windows", "Stay indoors, away from windows"],
      ["extreme cold warning", "Stay indoors if you can", "Stay indoors if you can"],
      ["heat warning", "Stay out of the heat", "Stay out of the heat"],
      ["severe thunderstorm warning", "Move indoors now", "Take cover now"],
      ["a kind nobody knows warning", "Read the full text", "Follow local officials now"],
    ];
    for (const [name, orange, red] of table) {
      expect(shown(name, "orange"), name).toEqual(["orange", orange]);
      expect(shown(name, "red"), name).toEqual(["red", red]);
      expect(stepsFor(parsed(name, "red"), en).length, name).toBeGreaterThan(0);
    }
    expect(shown("blizzard warning", "Red")).toEqual(["red", "Stay off the roads"]);
  });
  it("make no tornado, tsunami or thunderstorm milder than they were", () => {
    for (const color of ["yellow", "orange", "red", null]) {
      expect(shown("tornado warning", color)).toEqual(["red", "Take cover now"]);
      expect(shown("tsunami warning", color)).toEqual(["orange", "Get away from the shore now"]);
    }
    expect(shown("severe thunderstorm warning", null)).toEqual(["orange", "Move indoors now"]);
    expect(shown("severe thunderstorm warning", "yellow")).toEqual(["orange", "Go indoors if a thunderstorm comes near"]);
  });
  it("of a watch, an advisory or a statement never lead, and an alert without a color stays as it was", () => {
    for (const type of ["watch", "advisory"]) expect(shown(`snow squall ${type}`, "red", type)[0], type).toBeNull();
    expect(parsed("special weather statement", null, "statement").advice).toBeUndefined();
    expect(shown("storm surge warning", null)).toEqual(["orange", "Leave now if you are told to"]);
  });
  it("have every word in Spanish too", () => {
    const words = { ...EVENTS, ...OPENING } as Record<string, string>;
    const names = "tornado,thunderstorm,storm surge,hurricane,freezing rain,blizzard,rainfall,dust storm,fog,wind,extreme cold,heat,air quality,other".split(",");
    for (const n of names)
      for (const severity of ["Moderate", "Severe", "Extreme"]) {
        const a = canadaAdvice(`${n} warning`, "warning", severity);
        if (a) for (const w of [a.action, a.short, a.meaning, ...a.steps.flatMap((s) => [s.title, s.text])].filter(Boolean)) expect(words[w], w).toBeTruthy();
      }
  });
});
