import { describe, expect, it } from "vitest";
import type { WeatherAlert } from "../api/types";
import { translator } from "../i18n";
import "../i18n/all";
import { airColors } from "./kinds";
import { acrossBorder, pickLead } from "./lead";
import { cleanLook, DEFAULT_LOOK } from "./look";
import { airModel, quietWords, type AirInput, type Nearby } from "./model";
import { placeAlerts } from "./place-alerts";
import { canadaWarnings, together } from "./warnings";

const NOW = Date.parse("2027-07-01T20:10:00Z");
const TORONTO = { lat: 43.65, lon: -79.38 };
const box = (lat: number, lon: number): WeatherAlert["geometry"] => ({ type: "Polygon", coordinates: [[[lon - 0.3, lat - 0.3], [lon + 0.3, lat - 0.3], [lon + 0.3, lat + 0.3], [lon - 0.3, lat + 0.3], [lon - 0.3, lat - 0.3]]] });
/** As feeds/hazards `parseEccc` makes them. */
const canada = (event: string, severity: string, p: Partial<WeatherAlert> = {}): WeatherAlert =>
  ({
    id: `eccc-ON-x-${event}`, source: "eccc", category: "warning", event, severity, headline: null, urgency: "Unknown", certainty: "Unknown", sent: "2027-07-01T20:00:00Z", effective: "2027-07-01T20:00:00Z", expires: "2027-07-01T21:00:00Z", ends: null,
    areaDesc: "City of Toronto; Mississauga - Brampton", sender: "Environment and Climate Change Canada", description: "Take cover.", instruction: null, hazards: {}, tags: [], color: severity === "Extreme" ? "#dc2626" : "#f97316", rank: 100, motion: null, geometry: box(43.65, -79.38), ...p,
  }) as WeatherAlert;
const tornado = canada("Tornado Warning", "Extreme");
const storm = canada("Severe Thunderstorm Warning", "Severe", { rank: 90 });
const squall = canada("Snow Squall Warning", "Severe", { rank: 60 });
const redRain = canada("Rainfall Warning", "Extreme", { rank: 40 });
const buffalo = { ...storm, id: "us", source: "nws", severity: "Severe", areaDesc: "Erie, NY", geometry: box(42.9, -78.9) } as WeatherAlert;

describe("Canada's warnings on air", () => {
  it("lead like the U.S. ones: tornadoes, severe thunderstorms, and anything in red", () => {
    const on = canadaWarnings([tornado, storm, squall, redRain, canada("Tornado Watch", "Severe", { category: "watch" }), { ...tornado, id: "over", expires: "2027-07-01T20:00:00Z" }], NOW);
    expect(on).toEqual([tornado, storm, redRain]);
    const leads = (...warnings: WeatherAlert[]) => pickLead({ now: NOW, pick: "auto", warnings: together([buffalo], warnings), place: TORONTO })?.id;
    expect(leads(...on)).toBe(tornado.id);
    expect(leads(storm)).toBe(storm.id);
    expect(leads({ ...storm, severity: "Moderate" }, { ...storm, id: "orange" })).toBe("orange");
    expect(leads(redRain)).toBe(redRain.id);
    expect(leads()).toBe("us");
  });

  it("the others are named at the place, the worst color first", () => {
    expect(placeAlerts([canada("Wind Warning", "Moderate", { rank: 99 }), squall], NOW)).toEqual({ other: "Snow Squall Warning", color: "Orange", none: false });
    expect(placeAlerts([tornado, redRain], NOW)).toEqual({ other: null, none: false });
  });

  const input = (lead: WeatherAlert | null, lang: "en" | "es", nearby: Partial<Nearby> = {}, p: Partial<AirInput> = {}): AirInput => ({
    t: translator(lang), timeZone: "America/Toronto", now: NOW, dark: false, sign: "live", station: { name: "S", tagline: "", accent: "#1d3055" },
    parts: { bug: true, clock: true, counts: true, lower: true, ticker: true }, look: { ...DEFAULT_LOOK, tickerCodes: true }, radar: null, warnings: lead ? [lead, buffalo] : [buffalo], state: "ready", lead, place: "Toronto",
    nearby: { warnings: 0, other: null, all: false, covered: false, canada: "ready", ...nearby }, turn: 0, ...p,
  });
  const words = (r?: readonly { text: string }[] | null) => (r ?? []).map((x) => x.text).join(" ");

  it("say their color in words, where, until when and who says so, without the National Weather Service's name or advice", () => {
    const m = airModel(input(tornado, "en"));
    expect(m.lead).toMatchObject({ name: "Red: Tornado Warning", source: "Environment Canada", official: true, until: { time: "5:00 PM" }, advice: null });
    expect(m.lead!.places[0]).toBe("City of Toronto and Mississauga - Brampton, Ontario");
    expect(m.lead!.colors.slab).toBe("#dc2626");
    expect(airModel(input(storm, "es")).lead!.name).toMatch(/^Naranja: Aviso de tormenta/);
    expect(airColors(canada("Tornado Warning", "Moderate", { color: "#facc15" })).slab).toBe("#facc15");
    // Not among the U.S. ones, and credited.
    expect(m.counts!.items.map((x) => words(x.runs))).toEqual(["1 Severe"]);
    expect(JSON.stringify(m.credit)).toContain("Environment and Climate Change Canada");
    expect(JSON.stringify(m.ticker)).toContain("Red: Tornado Warning");
  });

  it("the place goes by Canada's list, whatever became of the U.S. one, and never says none without it", () => {
    const status = (nearby: Partial<Nearby>, p: Partial<AirInput> = {}) => words(airModel(input(null, "en", nearby, p)).place!.status);
    expect(status({ all: true })).toBe("No warnings for Toronto");
    expect(status({ all: true }, { state: "failed" })).toBe("No warnings for Toronto");
    expect(status({ other: "Snow Squall Warning", color: "Orange" })).toBe("Orange: Snow Squall Warning");
    expect(status({ canada: "loading", all: true })).toBe("Loading warnings");
    expect(status({ canada: "failed", all: true })).toBe("Warnings unavailable, check weather.gc.ca");
    expect(status({ all: true }, { scene: true })).toBe("No severe storm warnings in view");
    expect(status({ all: true }, { scene: true, state: "failed" })).not.toMatch(/^No /);
    expect(quietWords({ t: translator("es"), state: "ready", scene: false, nearby: { warnings: 0, other: "Snow Squall Warning", color: "Orange", all: false, covered: false, canada: "ready" } }, "Toronto")[0]).toMatch(/^Naranja: .*: Toronto$/);
    // One that leads goes on while the list can't be had, and the picture says so.
    expect(words(airModel(input(tornado, "en", { canada: "failed" })).counts!.note)).toBe("Warnings unavailable, check weather.gc.ca");
  });

  it("a red one or a tornado across the border is named beside a place in the U.S., and doesn't lead there", () => {
    const DETROIT = { lat: 42.33, lon: -83.05 };
    const windsor = canada("Tornado Warning", "Extreme", { areaDesc: "Windsor - Essex - Chatham-Kent", geometry: box(42.15, -82.9) });
    expect(acrossBorder([storm, squall, tornado, windsor], { place: DETROIT })).toBe(windsor);
    expect(acrossBorder([{ ...windsor, event: "Severe Thunderstorm Warning", severity: "Severe" }, tornado], { place: DETROIT })).toBeNull();
    expect(acrossBorder([tornado, windsor], { place: DETROIT, view: { west: -84, east: -82, south: 41.5, north: 43 } })).toBe(windsor);
    // All of the view lies in it.
    expect(acrossBorder([windsor], { place: DETROIT, view: { west: -82.95, east: -82.85, south: 42.1, north: 42.2 } })).toBe(windsor);
    const model = (more: Partial<Nearby>, p: Partial<AirInput> = {}, lang: "en" | "es" = "en") => airModel(input(null, lang, { all: true, covered: true, canada: undefined, across: windsor, ...more }, { warnings: [], place: "Detroit, MI", ...p })).place!;
    /** The place's own words, and what's across the border. */
    const near = (...a: Parameters<typeof model>) => [words(model(...a).status), words(model(...a).across ?? [])];
    const red = "Across the border: red, Tornado Warning, Windsor, Ontario";
    expect(near({})).toEqual(["No warnings for Detroit", red]);
    expect(near({}, { scene: true })).toEqual(["No U.S. severe storm warnings in view", red]);
    expect(near({}, {}, "es")).toEqual(["Sin avisos para Detroit", "Al otro lado de la frontera: rojo, Aviso de tornado, Windsor, Ontario"]);
    expect(near({ other: "Flood Warning", all: false })).toEqual(["Flood Warning", red]);
    expect(near({ across: null })).toEqual(["No warnings for Detroit", ""]);
    // What isn't known of the place stays unknown.
    expect(near({}, { state: "failed" })).toEqual(["Warnings unavailable, check weather.gov", ""]);
    expect(near({ all: false, old: true })).toEqual(["Warnings unavailable, check weather.gov", ""]);
    expect(near({}, { state: "loading" })).toEqual(["Loading warnings", ""]);
    // A box of the person's own says the place's name; the strip keeps the rest.
    const own = airModel(input(null, "en", { all: true, covered: true, canada: undefined, across: windsor }, { warnings: [], place: "Detroit, MI", look: cleanLook({ lowerSize: "l" }) }));
    expect([own.own!.line, own.place!.title, words(own.place!.status), words(own.place!.across!)]).toEqual(["", "", "No warnings for Detroit", red]);
    const card = (state: "ready" | "failed") => quietWords({ t: translator("en"), state, scene: false, nearby: { warnings: 0, other: null, all: true, covered: true, across: windsor } }, "Detroit");
    expect(card("ready")).toEqual(["No warnings for Detroit", `${red}. To have it lead, click it on the map.`]);
    expect(card("failed")[0]).toBe("Warnings couldn't be loaded");
  });
});
