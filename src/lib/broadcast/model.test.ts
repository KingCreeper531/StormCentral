import { describe, expect, it } from "vitest";
import type { WeatherAlert } from "../api/types";
import { setTimePrefs } from "../clock";
import { translator } from "../i18n";
import "../i18n/all";
import { KINDS } from "./kinds";
import { cleanLook, DEFAULT_LOOK } from "./look";
import { ageText, airClock, airModel, leftText, quietWords, runs, type AirInput } from "./model";

const en = translator("en");
const es = translator("es");
/** 5:40 PM CDT, May 17, 2019. */
const NOW = Date.parse("2019-05-17T22:40:00Z");
const alert = (p: Partial<WeatherAlert> = {}): WeatherAlert =>
  ({
    id: "t",
    event: "Tornado Warning",
    tags: [],
    hazards: {},
    color: "#ff0000",
    rank: 9,
    areaDesc: "Red Willow, NE; Hitchcock, NE",
    description: "* Locations impacted include...\nCulbertson, McCook and Perry.\n",
    sent: "2019-05-17T22:24:00Z",
    expires: "2019-05-17T23:00:00Z",
    ends: null,
    ...p,
  }) as WeatherAlert;
const tor = alert();
const svr = alert({ id: "s", event: "Severe Thunderstorm Warning", rank: 5, areaDesc: "Pecos, TX", description: "" });
const ffw = alert({ id: "f", event: "Flash Flood Warning", rank: 4, areaDesc: "Caddo, LA", description: "" });

const input = (p: Partial<AirInput> = {}): AirInput => ({
  t: en,
  timeZone: "America/Chicago",
  now: NOW,
  dark: false,
  sign: "live",
  station: { name: "Storm Central", tagline: "Radar and warnings", accent: "#1d3055" },
  parts: { bug: true, clock: true, counts: true, lower: true, ticker: true },
  look: DEFAULT_LOOK,
  radar: { family: "reflectivity", tileUrl: null, frame: { time: Date.parse("2019-05-17T22:35:00Z"), kind: "radar" }, frames: [] },
  warnings: [tor, svr, ffw],
  state: "ready",
  lead: tor,
  place: "Culbertson, NE",
  nearby: { warnings: 1, other: null, all: true, covered: true },
  turn: 1,
  ...p,
});
const quiet = (p: Partial<AirInput> = {}) => input({ warnings: [], lead: null, nearby: { warnings: 0, other: null, all: true, covered: true }, turn: 0, ...p });
/** Every text of the picture, without the names of the fields. */
const texts = (v: unknown): string[] => (typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(texts) : []);
const said = (m: ReturnType<typeof airModel>) => texts(m).join("\n");
const words = (r?: { text: string }[] | null) => (r ?? []).map((x) => x.text).join(" ");

describe("a warning with less in its message", () => {
  const less = (more: Partial<WeatherAlert>) => alert(more);
  it("whose end can't be read has a line in the ticker and leads the picture, with no time", () => {
    for (const lang of [en, es]) for (const mode of ["one", "scroll"] as const) {
      const a = less({ ends: null, expires: "" });
      const m = airModel(input({ t: lang, warnings: [a], lead: a, look: { ...DEFAULT_LOOK, tickerMode: mode } }));
      expect(m.lead!.until).toBeNull();
      expect(JSON.stringify([m.ticker, m.lead])).not.toMatch(/Invalid|NaN|undefined|until |hasta /i);
      expect(JSON.stringify(m.ticker)).toContain("Culbertson");
    }
  });
  it("and without its outline has the advice that is safe beside a flash flood warning for the same county, not for one elsewhere", () => {
    const flood = alert({ ...ffw, areaDesc: "Hitchcock, NE" });
    const advice = (warnings: WeatherAlert[]) => airModel(input({ warnings, lead: tor })).lead!.advice;
    expect(advice([tor, flood])).not.toEqual(advice([tor]));
    expect(advice([tor, ffw])).toEqual(advice([tor]));
  });
  it("says that warnings can't be had where one is out that nobody can read, not that there are none", () => {
    const words = (nearby: object) => JSON.stringify(airModel(input({ warnings: [], lead: null, nearby: { warnings: 0, other: null, all: false, covered: true, ...nearby } })));
    expect(words({ old: true })).toContain("Warnings unavailable");
    expect(words({ old: true })).not.toMatch(/No (storm )?warnings/);
  });
});

describe("what the picture says", () => {
  it("has its times in the person's own clock and time zone, and names the zone once", () => {
    const zone = process.env.TZ;
    try {
      setTimePrefs({ clock: "24" });
      const m = airModel(input({ look: cleanLook({ tickerMode: "scroll" }) }));
      expect(m.lead!.until!.time).toBe("18:00");
      expect(m.radar!.label).toBe("Radar 17:35");
      expect(m.clock).toMatchObject({ time: "17:40", zone: "CDT" });
      expect(said(m)).toContain("until 18:00");
      expect(said(m)).not.toMatch(/[AP]M/);
      expect(said(airModel(input({ sign: "paused" })))).toContain("radar 17:35");
      // The device's own zone, wherever the place is.
      process.env.TZ = "America/Denver";
      setTimePrefs({ zone: "device" });
      const mine = airModel(input());
      expect(mine.lead!.until!.time).toBe("17:00");
      expect(mine.clock).toMatchObject({ time: "16:40", zone: "MDT" });
      expect(said(mine).match(/MDT/g)).toHaveLength(1);
      expect(said(mine)).not.toContain("CDT");
      setTimePrefs({ clock: "12", zone: "auto" });
      expect(airModel(input({ t: es })).lead!.until!.time).toMatch(/^6:00/);
    } finally {
      process.env.TZ = zone;
      setTimePrefs({ clock: "auto", zone: "auto" });
    }
  });

  it("in a storm", () => {
    const m = airModel(input());
    expect(m.lead).toMatchObject({
      source: "National Weather Service",
      official: true,
      name: "Tornado Warning",
      until: { label: "Until", time: "6:00 PM" },
      left: "20 min left",
      pct: 56,
      advice: { lead: "Take cover now!", rest: "Move to a basement or an interior room on the lowest floor." },
      colors: KINDS.tor,
    });
    expect(m.lead!.places[0]).toBe("Culbertson, McCook and Perry, Nebraska");
    expect(m.place).toBeNull();
    expect(m.counts!.label).toBe("U.S. warnings");
    expect(m.counts!.items.map((c) => words(c.runs))).toEqual(["1 Tornado", "1 Severe", "1 Flash flood"]);
    expect(m.ticker).toMatchObject({ mode: "one", tick: { name: "Severe Thunderstorm Warning", count: "2 of 3" } });
    expect(m.radar).toMatchObject({ label: "Radar 5:35 PM", age: "5 min ago" });
    expect(m.clock).toEqual({ time: "5:40 PM", zone: "CDT", date: "Fri, May 17" });
    expect(airModel(input({ sign: "replay" })).clock!.date).toBe("Fri, May 17, 2019");
    expect([m.live, m.sign]).toEqual([{ word: "LIVE", on: true }, null]);
  });

  it("in Spanish, with nothing left in English", () => {
    const m = airModel(input({ t: es, sign: "replay" }));
    expect(m.sign).toMatchObject({ word: "REPETICIÓN", detail: "17 de mayo de 2019" });
    expect(m.lead).toMatchObject({ name: "Aviso de tornado", source: "Servicio Nacional de Meteorología", left: "Quedan 20 min" });
    expect(m.lead!.until).toEqual({ label: "Hasta las", time: "6:00 p.m." });
    // "La una", not "las una", and a day takes an article too.
    const ends = (iso: string) => airModel(input({ t: es, lead: alert({ ends: iso, expires: iso }) })).lead!.until!.label;
    expect(ends("2019-05-18T06:30:00Z")).toBe("Hasta el sáb");
    expect(airModel(input({ t: es, lead: alert({ ends: "2019-05-18T05:00:00Z" }) })).lead!.until).toEqual({ label: "Hasta la medianoche", time: "de hoy" });
    expect(m.counts!.label).toBe("Avisos en EE. UU.");
    expect(said(m)).not.toMatch(/Warning|Until|left|warnings|ago|Severe|Heavy|Hail/);
  });

  it("names an end at midnight by the day that ends with it, in the large time and in the ticker", () => {
    const until = (ends: string) => { const lead = alert({ ends, expires: ends }); const m = airModel(input({ lead, warnings: [lead], turn: 0 })); return [m.lead!.until, said(m)] as const; };
    const [tonight, all] = until("2019-05-18T05:00:00Z");
    expect(tonight).toEqual({ label: "Until midnight", time: "tonight" });
    expect(all).toContain("until midnight tonight");
    expect(until("2019-05-20T05:00:00Z")[0]).toEqual({ label: "Until midnight", time: "Sunday" });
  });

  it("says REPLAY with its date also when the clock is off, and never LIVE then", () => {
    const m = airModel(input({ sign: "replay", parts: { bug: true, clock: false, counts: true, lower: true, ticker: true } }));
    expect(m.sign).toMatchObject({ word: "REPLAY", detail: "May 17, 2019" });
    expect(m.clock).toBeNull();
    expect(said(m)).not.toContain("LIVE");
    expect(airModel(input({ sign: "paused" })).sign).toMatchObject({ word: "PAUSED", detail: "radar 5:35 PM" });
  });

  it("says FORECAST over an hour that's still to come, and that it is one while the picture is held", () => {
    for (const kind of ["forecast", "extrapolated"] as const) {
      const radar = { ...input().radar!, frame: { time: Date.parse("2019-05-18T01:00:00Z"), kind } };
      expect(airModel(input({ sign: "paused", radar })).sign).toMatchObject({ word: "FORECAST", detail: "8:00 PM", large: true });
      expect(airModel(input({ sign: "held", radar })).sign).toMatchObject({ word: "PICTURE HELD", detail: "forecast 8:00 PM", large: true });
      expect(airModel(input({ t: es, sign: "paused", radar })).sign).toMatchObject({ word: "PRONÓSTICO", detail: "8:00 p.m." });
    }
    expect(airModel(input({ sign: "paused" })).sign!.large).toBeUndefined();
  });

  it("says once which time zone it means, also when the clock is off", () => {
    const parts = { bug: true, clock: false, counts: true, lower: true, ticker: true };
    const frames = [{ time: Date.parse("2019-05-17T22:30:00Z"), kind: "radar" as const }];
    const m = airModel(input({ parts, radar: { ...input().radar!, frames } }));
    expect(m.radar).toMatchObject({ label: "Radar 5:35 PM CDT", labels: ["Radar 5:30 PM CDT"] });
    expect(m.lead!.until!.time).toBe("6:00 PM");
    expect(said(airModel(input())).match(/CDT/g)).toHaveLength(1);
    // The Pro view's panels have their own times: there it stands by the warning's end, or in the ticker.
    expect(airModel(input({ parts, radar: null })).lead!.until!.time).toBe("6:00 PM CDT");
    expect(said(airModel(input({ parts, radar: null, lead: null, turn: 0 })))).toContain("until 6:00 PM CDT");
  });

  it("tells no warnings, still loading and couldn't load apart", () => {
    const status = (p: Partial<AirInput>) => words(airModel(quiet(p)).place!.status);
    expect(status({})).toBe("No warnings for Culbertson");
    expect(status({ state: "loading" })).toBe("Loading warnings");
    expect(status({ state: "failed" })).toBe("Warnings unavailable, check weather.gov");
    expect(status({ nearby: { warnings: 0, other: "Winter Storm Warning", all: true, covered: true } })).toBe("Winter Storm Warning");
    // Only the storm warnings were looked at: it doesn't claim more.
    expect(status({ nearby: { warnings: 0, other: null, all: false, covered: true } })).toBe("No severe storm warnings for Culbertson");
    expect(status({ nearby: { standsIn: true, warnings: 0, other: null, all: false, covered: true } })).toBe("Warnings unavailable, check weather.gov");
    expect(status({ nearby: { old: true, warnings: 0, other: null, all: false, covered: true } })).toBe("Warnings unavailable, check weather.gov");
    expect(status({ nearby: { warnings: 2, other: null, all: true, covered: true } })).toBe("2 storm warnings nearby");
    expect(status({ nearby: { warnings: 0, other: null, all: true, covered: false } })).toBe("Warnings are for the U.S. only");
    // Germany's are drawn there.
    expect(status({ nearby: { warnings: 0, other: null, all: true, covered: false, theirs: true } })).toBe("On the map: Germany's warnings");
    expect(status({ nearby: { warnings: 0, other: null, all: false, covered: "loading" } })).toBe("Loading warnings");
    expect(status({ nearby: { warnings: 0, other: null, all: false, covered: "failed" } })).toBe("Warnings unavailable, check weather.gov");
  });

  it("tells the person at the controls the same, never \"no warning\" where nobody knows or another kind is in effect", () => {
    const card = (nearby: Partial<AirInput["nearby"]>, lang: "en" | "es" = "en", scene = false) => quietWords({ t: translator(lang), state: "ready", scene, nearby: { warnings: 0, other: null, all: false, covered: true, ...nearby } }, "Toronto");
    expect(card({ covered: false, all: true })).toEqual(["Warnings are for the U.S. only", "There may be one for Toronto. The picture says so too."]);
    expect(card({ covered: false }, "es")[1]).toBe("Puede haber uno para Toronto. La imagen también lo dice.");
    expect(card({ covered: false, theirs: true })).toEqual(["On the map: Germany's warnings", "They are only drawn: none of them comes on by itself."]);
    expect(card({ covered: false, theirs: true }, "es")[0]).toBe("En el mapa: los avisos de Alemania");
    expect(card({ other: "Flood Warning" })).toEqual(["Flood Warning: Toronto", "To have it lead, click it on the map."]);
    expect(card({ covered: "loading" })[0]).toBe("Warnings are loading");
    for (const unknown of [{ covered: "failed" as const }, { standsIn: true }, { old: true }]) expect(card(unknown)[0]).toBe("Warnings couldn't be loaded");
    expect(card({ all: true })).toEqual(["No warnings for Toronto", "A storm warning that starts comes on by itself."]);
    expect(card({})[0]).toBe("No severe storm warnings for Toronto");
    expect(card({}, "en", true)[0]).toBe("No U.S. severe storm warnings in view");
    expect(card({ covered: false }, "en", true)[0]).toBe("Warnings are for the U.S. only");
  });

  it("says so somewhere whichever parts are on", () => {
    const only = (...on: string[]) => Object.fromEntries(["bug", "clock", "counts", "lower", "ticker"].map((k) => [k, on.includes(k)])) as unknown as AirInput["parts"];
    for (const on of [["lower"], ["counts"], ["ticker"], ["lower", "counts", "ticker"], ["counts", "ticker"]])
      for (const state of ["failed", "loading"] as const) {
        const text = said(airModel(quiet({ state, parts: only(...on) })));
        expect(text.match(state === "failed" ? /Warnings unavailable/g : /Loading warnings/g), `${on} ${state}`).toHaveLength(1);
      }
    // A warning that leads goes on when the list can't be loaded any more: the picture says that it's old, also without the counts.
    for (const on of [["lower"], ["lower", "ticker"], ["lower", "counts"]]) {
      const old = airModel(input({ state: "failed", parts: only(...on) }));
      expect([old.lead!.name, words(old.counts!.note)], on.join()).toEqual(["Tornado Warning", "Warnings unavailable, check weather.gov"]);
    }
    expect(airModel(input({ parts: only("lower") })).counts).toBeNull();
    expect(words(airModel(quiet({ parts: only("counts") })).counts!.note)).toBe("None in effect");
    // Everything off: the radar's time stays.
    const bare = airModel(quiet({ parts: only() }));
    expect([bare.station, bare.place, bare.counts, bare.ticker, bare.clock, bare.lead]).toEqual([null, null, null, null, null, null]);
    expect(bare.radar!.label).toBe("Radar 5:35 PM CDT");
  });

  it("knows a forecast, a scene, a radar that's down and the Pro view, which has no radar of its own", () => {
    const radar = input().radar!;
    const ahead = airModel(input({ radar: { ...radar, frame: { time: Date.parse("2019-05-17T23:30:00Z"), kind: "forecast" } } }));
    expect([ahead.live, ahead.radar!.label, ahead.radar!.age]).toEqual([{ word: "LIVE", on: false }, "Forecast 6:30 PM", "In 50 min"]);
    expect(airModel(input({ radar: { ...radar, frame: null } })).radar!.label).toBe("Loading radar");
    expect(airModel(input({ radar: { ...radar, frame: null, failed: true, none: true } })).radar!.label).toBe("No radar here");
    expect(airModel(input({ radar: { ...radar, frame: null, failed: true } })).radar!.label).toBe("Radar unavailable");
    expect(airModel(input({ radar: null })).radar).toBeNull();
    expect(words(airModel(quiet({ scene: true, place: "Wide view", nearby: { warnings: 0, other: null, all: false, covered: true } })).place!.status)).toBe("No U.S. severe storm warnings in view");
  });

  it("credits the map, the radar and every layer on it, each once", () => {
    const credit = (credits: string[]) => airModel(input({ credits })).credit;
    expect(airModel(input()).credit).toBe("Map © OpenStreetMap, CARTO, radar NOAA");
    // Only while it stands in for the weather service's list.
    expect(airModel(input({ nearby: { ...input().nearby, standsIn: true } })).credit).toBe("Map © OpenStreetMap, CARTO, radar NOAA, warnings from the Iowa State University archive");
    // The weather service's own list from a while ago is still the weather service's.
    expect(airModel(input({ nearby: { ...input().nearby, old: true } })).credit).toBe("Map © OpenStreetMap, CARTO, radar NOAA");
    expect(credit(["© CARTO, © OpenStreetMap contributors", "NEXRAD via Iowa Environmental Mesonet", "Radar: NOAA/NWS (MRMS, NEXRAD)"])).toBe("Map © OpenStreetMap, CARTO, radar NOAA");
    expect(credit(["© OpenStreetMap contributors", "Radar: NOAA/NWS (MRMS, NEXRAD)"])).toBe("Map © OpenStreetMap, radar NOAA");
    expect(credit(["© OpenStreetMap contributors © CARTO", "© Overture Maps Foundation"])).toBe("Map © OpenStreetMap, Overture, CARTO, radar NOAA");
    expect(credit(["© MapTiler", "© OpenStreetMap contributors", "GOES imagery: NASA GIBS / NOAA"])).toBe("Map © OpenStreetMap, MapTiler, radar NOAA, GOES imagery: NASA GIBS / NOAA");
  });

  it("names Canada's radars when they are in the picture, once", () => {
    // NOAA's own credit names Canada wherever its mosaic is on, over Kansas too.
    const mosaic = "Radar: NOAA/NWS (MRMS, NEXRAD), Environment and Climate Change Canada";
    const credit = (canada: boolean, credits: string[]) => airModel(input({ credits, radar: { ...input().radar!, canada } })).credit;
    expect(credit(false, [mosaic])).toBe("Map © OpenStreetMap, CARTO, radar NOAA");
    expect(credit(true, [mosaic])).toBe("Map © OpenStreetMap, CARTO, radar NOAA, Environment and Climate Change Canada");
    expect(credit(true, [mosaic, "Radar: Environment and Climate Change Canada"])).toBe("Map © OpenStreetMap, CARTO, radar NOAA, Radar: Environment and Climate Change Canada");
  });

  it("marks a particularly dangerous situation and the emergencies in words", () => {
    const pds = airModel(input({ lead: alert({ tags: ["PDS"] }) })).lead!;
    expect(pds).toMatchObject({ name: "PDS Tornado Warning", source: "National Weather Service: particularly dangerous situation", colors: KINDS.emg });
    const flood = airModel(input({ lead: alert({ event: "Flash Flood Warning", tags: ["FLASH FLOOD EMERGENCY"] }) })).lead!;
    expect(flood).toMatchObject({ name: "Flash Flood Emergency", advice: { lead: "Move to higher ground now." }, colors: KINDS.emg });
  });

  it("leaves the basement out of a tornado's line while a flash flood warning covers the same ground, in the Weather Service's words", () => {
    const box = (lon: number) => ({ type: "Polygon" as const, coordinates: [[[lon, 40], [lon + 1, 40], [lon + 1, 41], [lon, 41], [lon, 40]]] });
    const lead = alert({ geometry: box(-101) });
    const rest = (lon: number) => airModel(input({ lead, warnings: [lead, alert({ id: "ff", event: "Flash Flood Warning", geometry: box(lon) })] })).lead!.advice!.rest;
    expect(rest(-100.5)).toBe("Move to an interior room of a sturdy building, away from windows.");
    expect(rest(-90)).toMatch(/basement/);
  });
  it("never puts a spotter's word under the Weather Service's name, nor advice under another kind of alert", () => {
    expect(airModel(input({ lead: alert({ source: "spotter" }) })).lead).toMatchObject({ source: "From a spotter, not official", official: false, advice: null });
    expect(airModel(input({ lead: alert({ event: "Winter Storm Warning", color: "#ff69b4" }) })).lead!.advice).toBeNull();
  });

  it("gives another day's end its day, and an open end its words", () => {
    const later = airModel(input({ lead: alert({ event: "Flood Warning", ends: "2019-05-19T15:00:00Z" }) })).lead!;
    expect(later.until).toEqual({ label: "Until Sun", time: "10:00 AM" });
    expect(leftText(NOW + 35 * 60_000 + 2 * 3_600_000, NOW, en)).toBe("2 h 35 min left");
    expect(leftText(NOW + 30_000, NOW, en)).toBe("Ending now");
    expect(ageText(NOW - 3 * 3_600_000, NOW, en)).toBe("3 h ago");
    expect(ageText(NOW + 320 * 60_000, NOW, en)).toBe("In 5 h 20 min");
    expect(ageText(NOW + 2 * 3_600_000, NOW, en)).toBe("In 2 h");
  });

  it("keeps the person's words, and still says whether there are warnings", () => {
    const m = airModel(quiet({ look: cleanLook({ lowerTitle: "Severe coverage", lowerSubtitle: "With Dana", lowerBg: "#ffd400" }) }));
    expect(m.own).toMatchObject({ title: "Severe coverage", line: "With Dana", fill: "#ffd400", ink: "#0b1220" });
    expect(m.place).toMatchObject({ title: "Culbertson, Nebraska" });
    expect(words(m.place!.status)).toBe("No warnings for Culbertson");
    // Only another colour: the place in it, said once.
    const color = airModel(quiet({ look: cleanLook({ lowerBg: "#003300" }) }));
    expect(color.own).toMatchObject({ title: "Culbertson, Nebraska", line: "No warnings for Culbertson" });
    expect(color.place).toBeNull();
    // A leading warning keeps its own colours and words.
    expect(airModel(input({ look: cleanLook({ lowerTitle: "Severe coverage", lowerBg: "#ffd400" }) }))).toMatchObject({ own: null, lead: { colors: KINDS.tor } });
    // A scene's name is the title while it's on.
    expect(airModel(quiet({ scene: true, place: "Wichita", look: cleanLook({ lowerTitle: "Severe coverage" }) })).own!.title).toBe("Wichita");
  });

  it("gives the person's message its turn, and a place of its own on a quiet day", () => {
    const look = cleanLook({ tickerMessage: "drycreek.example | Stay safe" });
    expect(airModel(input({ look, turn: 0 })).ticker).toMatchObject({ tick: { key: "message", name: "drycreek.example  Stay safe" } });
    expect(airModel(input({ look, turn: 1 })).ticker).toMatchObject({ tick: { name: "Tornado Warning", count: "1 of 3" } });
    expect(airModel(quiet({ look }))).toMatchObject({ ticker: null, message: ["drycreek.example", "Stay safe"] });
    expect(airModel(quiet({ look: { ...look, tickerQuiet: false } })).message).toBeNull();
    // It starts over after the last warning.
    expect(airModel(input({ look, turn: 4 })).ticker).toMatchObject({ tick: { key: "message" } });
  });

  it("runs every warning past for whoever chose that", () => {
    const m = airModel(input({ look: cleanLook({ tickerMode: "scroll", tickerCodes: true, tickerMessage: "Hello" }) }));
    expect(m.ticker!.mode).toBe("scroll");
    expect(m.ticker).toMatchObject({ ticks: [{ name: "Hello" }, { name: "TOR" }, { name: "SVR" }, { name: "FFW" }] });
  });

  it("splits bold words out", () => {
    expect(runs("**3** Tornado")).toEqual([
      { text: "3", bold: true },
      { text: "Tornado", bold: false },
    ]);
  });
});

it("a hurricane warning has no end on the air, in the lead or the ticker", () => {
  const hurricane = alert({ event: "Hurricane Warning", description: "", areaDesc: "Highlands, FL" });
  for (const [t, label, end] of [[en, "Until further notice", "until further notice"], [es, "Hasta nuevo aviso", "hasta nuevo aviso"]] as const) {
    const m = airModel(input({ t, warnings: [hurricane], lead: hurricane, turn: 0 }));
    expect(m.lead).toMatchObject({ until: { label, time: null }, left: "", pct: null });
    const { ticks } = airModel(input({ t, warnings: [hurricane], lead: null, look: cleanLook({ tickerMode: "scroll" }) })).ticker as unknown as { ticks: { texts: string[] }[] };
    expect(ticks[0]!.texts.at(-1)).toBe(end);
    expect(texts(ticks).join()).not.toMatch(/6:00/);
  }
});

it("names the zones of Guam, Saipan and Samoa as people there do", () => {
  const zone = (z: string) => airClock(NOW, z, en).zone;
  expect(["Pacific/Guam", "Pacific/Saipan", "Pacific/Pago_Pago", "America/Puerto_Rico"].map(zone)).toEqual(["ChST", "ChST", "SST", "AST"]);
});
