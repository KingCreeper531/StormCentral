import { describe, expect, it } from "vitest";
import { canadaAdvice, canadaSeverity } from "./canada-advice";
import { parseEccc } from "./feeds/hazards";
import { EVENTS } from "./i18n/es/events";
import { NOTIFY } from "./i18n/es/notify";
import { OPENING } from "./i18n/es/opening";
import { translator } from "./i18n/core";
import { openingState } from "./opening";
import { actionFor, creditLine, shortInstruction, slabLevel, stepsFor } from "./warning-advice";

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
    for (const name of ["storm surge warning", "coastal flooding warning", "wind warning", "Les Suêtes wind warning", "rainfall warning", "snowfall warning", "winter storm warning", "blizzard warning", "snow squall warning", "freezing rain warning", "extreme cold warning"]) expect(shown(name, "yellow"), name).toEqual([null, null]);
    const o = openingState({ place: GASPE, local: [], national: [parsed("storm surge warning", "yellow")], checkedAt: NOW, covered: false, canada: "some", theirAt: NOW } as never, { t: en, now: NOW, timeZone: "America/Toronto", units: {} } as never);
    expect(o.warning).toBeNull();
    expect(o.rows.map((r) => [r.level, r.alert.advice?.meaning])).toEqual([[null, "High water and waves can flood low shores. Stay back from the water."]]);
  });
  it("in orange and red say what to do, for every kind, and lead", () => {
    const table: [string, string, string][] = [
      ["storm surge warning", "Do what officials tell you", "Do what officials tell you"],
      ["coastal flooding warning", "Do what officials tell you", "Do what officials tell you"],
      ["hurricane warning", "Do what officials tell you", "Do what officials tell you"],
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
  it("let a yellow hurricane lead, for whoever has to leave", () => {
    expect(shown("hurricane warning", "yellow")).toEqual(["orange", "Do what officials tell you"]);
  });
  it("say in a storm surge what Environment Canada's own text says, as it stands and in its name", () => {
    // British Columbia, December 26, 2026, in orange, and December 28.
    const text = (tells: string) => `This warning is in effect for parts of the coast due to the following hazard(s): \n- High storm surge\n- Large waves\n\nUnsafe driving conditions due to flooded roads and/or debris, such as driftwood and rocks, is likely.\n\n${tells && `${tells}\n\n`}Please continue to monitor alerts and forecasts issued by Environment Canada. To report severe weather, send an email to BCstorm@ec.gc.ca or post reports on social media using #BCStorm.`;
    const line = (name: string, tells: string, t = en) => {
      const e = entry(name, "orange");
      const [w] = parseEccc({ type: "FeatureCollection", features: [{ ...e, properties: { ...e.properties, alert_text_en: text(tells) } }] } as never, NOW);
      return creditLine(shortInstruction(w!, t), t);
    };
    const own = "Do not attempt to travel across flooded roads as even shallow, fast-moving water can sweep a vehicle away.";
    expect(line("coastal flooding warning", own)).toBe(`Environment and Climate Change Canada: ${own}`);
    expect(line("storm surge warning", "Don't drive through flooded roadways.")).toBe("Environment and Climate Change Canada: Don't drive through flooded roadways.");
    expect(line("hurricane warning", "")).toBe("Read the full warning and follow instructions from local officials.");
    // Nobody translates it.
    expect(line("coastal flooding warning", own, translator("es"))).not.toMatch(/Do not|Canada/);
    // Any other kind keeps our own.
    expect(line("blizzard warning", "Secure loose objects.")).not.toContain("Secure");
  });
  it("never tell anybody in a hurricane or a storm surge to leave: no text of Canada's was found to", () => {
    for (const name of ["storm surge warning", "coastal flooding warning", "hurricane warning"])
      for (const color of ["yellow", "orange", "red"]) {
        const w = parsed(name, color);
        expect([w.advice!.action, w.advice!.meaning, w.advice!.short, ...stepsFor(w, en).flatMap((s) => [s.title, s.text])].join(" "), name).not.toMatch(/\bleave\b|evacuat|lowest level/i);
      }
  });
  it("send nobody driving into snow that hides the road or onto ice, and nobody into a basement that can flood", () => {
    for (const name of ["blizzard warning", "snow squall warning", "blowing snow advisory", "freezing rain warning", "flash freeze warning"]) expect(parsed(name, "yellow", name.split(" ").at(-1)).advice!.meaning, name).toMatch(/Put off travel if you can\.$/);
    for (const name of ["wind warning", "tropical storm warning", "severe thunderstorm warning", "hurricane warning"])
      for (const color of ["yellow", "orange", "red"]) expect(stepsFor(parsed(name, color), en).map((s) => s.text).join(" ").replace("Stay out of a basement that can flood.", ""), name).not.toMatch(/basement/);
    expect(parsed("wind warning", "red").advice!.short).toMatch(/leave right away/);
  });
  it("stay each region's own, though the text is the same", () => {
    const [a, b] = [entry("blizzard warning", "yellow"), { ...entry("blizzard warning", "red"), id: "1_blizzard warning_fea1-2" }];
    b.properties = { ...b.properties, feature_name_en: "Percé" };
    const both = parseEccc({ type: "FeatureCollection", features: [a, b] } as never, NOW);
    expect(both.map((w) => [w.areaDesc, slabLevel(w)]).sort()).toEqual([["Gaspé", null], ["Percé", "red"]]);
    expect(new Set(both.map((w) => w.id)).size).toBe(2);
  });
  it("that can't be read lead in orange, and are read with a space or in French", () => {
    expect(["red ", "ROUGE", "Jaune", "None", "", null, "purple"].map(canadaSeverity)).toEqual(["Extreme", "Extreme", "Moderate", "Minor", "Minor", "Minor", "Unknown"]);
    expect(shown("blizzard warning", "purple")).toEqual(["orange", "Put off travel if you can"]);
  });
  it("take cold with wind for cold, and wind of hurricane force for wind", () => {
    expect(shown("wind chill warning", "red")[1]).toBe("Stay indoors if you can");
    expect(shown("hurricane force wind warning", "red")[1]).toBe("Stay indoors, away from windows");
  });
  it("of a watch, an advisory or a statement never lead, and an alert without a color stays as it was", () => {
    for (const type of ["watch", "advisory"]) expect(shown(`snow squall ${type}`, "red", type)[0], type).toBeNull();
    expect(parsed("special weather statement", null, "statement").advice).toBeUndefined();
    expect(shown("storm surge warning", null)).toEqual(["orange", "Do what officials tell you"]);
  });
  it("have every word in Spanish too", () => {
    const words = { ...EVENTS, ...NOTIFY, ...OPENING } as Record<string, string>;
    const names = "tornado,thunderstorm,storm surge,hurricane,freezing rain,blizzard,rainfall,dust storm,fog,wind,extreme cold,heat,air quality,other".split(",");
    for (const n of names)
      for (const severity of ["Moderate", "Severe", "Extreme"]) {
        const a = canadaAdvice(`${n} warning`, "warning", severity);
        if (a) for (const w of [a.action, a.short, a.meaning, ...a.steps.flatMap((s) => [s.title, s.text])].filter(Boolean)) expect(words[w], w).toBeTruthy();
      }
  });
});
