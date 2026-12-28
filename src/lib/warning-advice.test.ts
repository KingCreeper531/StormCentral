import { describe, expect, it } from "vitest";
import "./i18n/all";
import { impactTags } from "./alerts";
import type { WeatherAlert } from "./api/types";
import { translate, translator } from "./i18n/core";
import { actionFor, ADVICE, agencyOf, BOTH_ADVICE, creditLine, inEnglish, langOf, officialText, shortInstruction, slabLevel, stepsFor, warningKind, wordsOf } from "./warning-advice";

const en = translator("en");
const es = translator("es");

const alert = (event: string, o: Partial<WeatherAlert> = {}): WeatherAlert => ({
  id: event, event, headline: null, severity: "Extreme", urgency: "Immediate", certainty: "Observed", sent: "2023-04-20T00:21:00Z", effective: "2023-04-20T00:21:00Z", expires: "2023-04-20T01:00:00Z", ends: null,
  areaDesc: "", sender: "NWS Norman OK", description: "", instruction: null, hazards: {}, tags: [], color: "#f00", rank: 100, motion: null, geometry: null, ...o,
});

// Instruction fields as api.weather.gov sent them in December 2026, line breaks and all.
const TORNADO =
  "TAKE COVER NOW! Move to a basement or an interior room on the lowest\nfloor of a sturdy building. Avoid windows. If you are outdoors, in a\nmobile home, or in a vehicle, move to the closest substantial shelter\nand protect yourself from flying debris.";
const TORNADO_NIGHT =
  "Move to an interior room on the lowest floor of a well-built building\naway from windows. If you are outdoors, in a mobile home, or in a\nvehicle, move to the closest substantial shelter and protect yourself\nfrom flying debris.\n\nTornadoes are difficult to observe at night. Take cover now!";
const THUNDER = "Seek shelter inside a well-built structure and stay away from\nwindows. This storm is capable of producing damaging winds.";
const THUNDER_RAIN =
  "For your protection move to an interior room on the lowest floor of a\nbuilding.\n\nTorrential rainfall is occurring with this storm, and may lead to\nflash flooding. Do not drive your vehicle through flooded roadways.";
const THUNDER_TORNADO =
  "Remain alert for a possible tornado! Tornadoes can develop quickly\nfrom severe thunderstorms. If you spot a tornado go at once into the\nbasement or small central room in a sturdy structure.\n\nFor your protection move to an interior room on the lowest floor of a\nbuilding.";
const FLOOD =
  "Turn around, don't drown when encountering flooded roads. Most flood\ndeaths occur in vehicles.\n\nBe especially cautious at night when it is harder to recognize the\ndangers of flooding.\n\nPlease report observed flooding to local emergency services or law\nenforcement and request they pass this information to the National\nWeather Service when you can do so safely.";
const SQUALL =
  "Slow Down! Rapid changes in visibility and road conditions are\nexpected with this dangerous snow squall. Be alert for sudden\nwhiteout conditions.\n\nWet roadways will quickly freeze. Black ice will cause roads, bridges\nand overpasses to become slick and dangerous. Slow down and be\nprepared for sudden loss of traction.\n\nConsider avoiding or delaying travel until the snow squall passes\nyour location. If you must travel, use extra caution and allow extra\ntime. Rapid changes in visibility and slick road conditions may lead\nto accidents.";
const MARINE = "Move to safe harbor until hazardous weather passes.\n\nBoaters should seek safe harbor immediately until this storm passes.\nWind gusts 34 knots or greater, high waves, dangerous lightning, and\nheavy rain are possible with this storm.";

describe("warningKind", () => {
  it.each([
    ["Tornado Warning", "tornado"],
    ["Extreme Wind Warning", "wind"],
    ["Severe Thunderstorm Warning", "thunderstorm"],
    ["Flash Flood Warning", "flashFlood"],
    ["Flood Warning", "flood"],
    ["Coastal Flood Warning", "flood"],
    ["Snow Squall Warning", "squall"],
    ["Dust Storm Warning", "dust"],
    ["Special Marine Warning", "marine"],
    ["Tsunami Warning", "tsunami"],
    ["Hurricane Warning", "hurricane"],
    ["Typhoon Warning", "hurricane"],
    ["Hurricane Force Wind Warning", "other"],
    ["Storm Surge Warning", "surge"],
    ["Evacuation Immediate", "official"],
    ["Shelter In Place Warning", "official"],
    ["Fire Warning", "official"],
    ["Winter Storm Warning", "other"],
    ["Red Flag Warning", "other"],
    ["Tornado Watch", "watch"],
    ["Flood Watch", "watch"],
    ["Flood Advisory", "other"],
    ["Special Weather Statement", "other"],
  ])("%s → %s", (event, kind) => expect(warningKind(alert(event))).toBe(kind));

  it("knows other countries' names", () => {
    expect(warningKind(alert("Severe thunderstorm warning (DWD)", { source: "dwd", category: "warning" }))).toBe("thunderstorm");
    expect(warningKind(alert("Severe thunderstorm pre-warning (DWD)", { source: "dwd", category: "watch" }))).toBe("watch");
    expect(warningKind(alert("Orange Warning - Tornado", { source: "eccc", category: "warning" }))).toBe("tornado");
  });

  it("goes by the emergency when a statement carries it", () => {
    expect(warningKind(alert("Severe Weather Statement", { tags: ["TORNADO EMERGENCY"] }))).toBe("tornado");
    expect(warningKind(alert("Flash Flood Statement", { tags: ["FLASH FLOOD EMERGENCY"] }))).toBe("flashFlood");
  });
});

describe("slabLevel", () => {
  const level = (event: string, o: Partial<WeatherAlert> = {}) => slabLevel(alert(event, o));
  it("is red only for take cover now", () => {
    expect(level("Tornado Warning")).toBe("red");
    expect(level("Extreme Wind Warning")).toBe("red");
    expect(level("Severe Thunderstorm Warning", { tags: ["DESTRUCTIVE"] })).toBe("red");
    expect(level("Tornado Warning", { tags: ["PDS", "OBSERVED"] })).toBe("red");
    expect(level("Flash Flood Warning", { tags: ["FLASH FLOOD EMERGENCY"] })).toBe("red");
    expect(level("Severe Weather Statement", { tags: ["TORNADO EMERGENCY"] })).toBe("red");
  });
  it("gives the answers Android has (WarningRulesTest.java)", () => {
    for (const e of ["Tornado Warning", "Extreme Wind Warning", "Severe Thunderstorm Warning", "Flash Flood Warning", "Special Marine Warning", "Snow Squall Warning", "Dust Storm Warning", "Tsunami Warning", "Storm Surge Warning", "Hurricane Warning", "Typhoon Warning", "Evacuation Immediate", "Shelter In Place Warning", "Civil Danger Warning", "Fire Warning"])
      expect(level(e), e).not.toBeNull();
    for (const e of ["Tornado Watch", "Flood Watch", "Flash Flood Statement", "Flood Warning", "Flood Advisory", "Winter Storm Warning", "Tropical Storm Warning", "Hurricane Force Wind Warning", "Red Flag Warning", "High Wind Warning", "Extreme Heat Warning", "Special Weather Statement"])
      expect(level(e), e).toBeNull();
  });
  it("is orange for the other warnings to act on now, severe thunderstorms among them", () => {
    for (const e of ["Severe Thunderstorm Warning", "Flash Flood Warning", "Snow Squall Warning", "Dust Storm Warning", "Special Marine Warning", "Tsunami Warning", "Hurricane Warning", "Storm Surge Warning", "Evacuation Immediate"])
      expect([e, level(e)]).toEqual([e, "orange"]);
    expect(level("Severe Thunderstorm Warning", { tags: ["CONSIDERABLE", "TORNADO POSSIBLE"] })).toBe("orange");
    expect(level("Flash Flood Warning", { tags: ["CONSIDERABLE"] })).toBe("orange");
  });
  it("is never a slab for watches, advisories, statements and warnings that run for days", () => {
    for (const e of ["Tornado Watch", "Flood Watch", "Wind Advisory", "Special Weather Statement", "Flood Warning", "Coastal Flood Warning", "Winter Storm Warning", "Blizzard Warning", "High Wind Warning", "Red Flag Warning", "Gale Warning", "Mesoscale Discussion", "Air Quality Alert", "Local Area Emergency"])
      expect([e, level(e)]).toEqual([e, null]);
    expect(level("Tornado Watch", { tags: ["PDS"] })).toBeNull();
  });
  it("never leads with an unofficial warning, an outlook or a watch box", () => {
    expect(level("Tornado Warning", { source: "spotter" })).toBeNull();
    expect(level("Tornado Watch", { source: "spc" })).toBeNull();
    expect(level("Mesoscale Precipitation Discussion", { source: "wpc", tags: ["FLASH FLOOD EMERGENCY"] })).toBeNull();
  });
  it("weighs Canada's and Germany's warnings", () => {
    const ca = (e: string) => level(e, { source: "eccc", category: "warning", severity: "Moderate" });
    expect(ca("Tornado Warning")).toBe("red");
    expect(ca("Severe Thunderstorm Warning")).toBe("orange");
    // Lake-effect squalls: a day or more.
    expect(ca("Snow Squall Warning")).toBeNull();
    expect(ca("Rainfall Warning")).toBeNull();
    const de = (e: string, severity: string) => level(e, { source: "dwd", category: "warning", severity });
    expect(de("Extreme thunderstorm warning (DWD)", "Extreme")).toBe("orange");
    expect(de("Severe thunderstorm warning (DWD)", "Severe")).toBe("orange");
    expect(de("Strong thunderstorm warning (DWD)", "Moderate")).toBeNull();
    expect(de("Wind gusts warning (DWD)", "Moderate")).toBeNull();
    expect(level("Severe thunderstorm pre-warning (DWD)", { source: "dwd", category: "watch", severity: "Severe" })).toBeNull();
  });
  it("reads the tags the feed really gives", () => {
    const { tags } = impactTags({ event: "Severe Thunderstorm Warning", tstmThreat: "DESTRUCTIVE" });
    expect(level("Severe Thunderstorm Warning", { tags })).toBe("red");
    expect(level("Tornado Watch", { tags: impactTags({ event: "Tornado Watch", pds: true }).tags })).toBeNull();
  });
});

describe("actionFor", () => {
  it("says what to do now", () => {
    expect(actionFor(alert("Tornado Warning"), en)).toBe("Take cover now");
    expect(actionFor(alert("Severe Thunderstorm Warning"), en)).toBe("Move indoors now");
    expect(actionFor(alert("Severe Thunderstorm Warning", { tags: ["DESTRUCTIVE"] }), en)).toBe("Take cover now");
    expect(actionFor(alert("Flash Flood Warning", { tags: ["FLASH FLOOD EMERGENCY"] }), en)).toBe("Move to higher ground now");
    expect(actionFor(alert("Snow Squall Warning"), en)).toBe("Stay off the roads now");
    expect(actionFor(alert("Tornado Warning"), es)).toBe("Refúgiate ahora");
  });
  it("never sends anyone to the basement for a watch or an advisory", () => {
    expect(actionFor(alert("Tornado Watch", { tags: ["PDS"] }), en)).toBe("Be ready to act");
    expect(actionFor(alert("Wind Advisory"), en)).toBe("Read the full text");
  });
});

describe("agencyOf", () => {
  it("names whoever issued it", () => {
    expect(agencyOf(alert("Tornado Warning"), en)).toBe("National Weather Service");
    expect(agencyOf(alert("Tornado Warning", { source: "nws" }), es)).toBe("Servicio Nacional de Meteorología");
    expect(agencyOf(alert("Tornado Warning", { source: "eccc", sender: "Environment and Climate Change Canada" }), en)).toBe("Environment and Climate Change Canada");
    expect(agencyOf(alert("x", { source: "dwd", sender: "Deutscher Wetterdienst" }), en)).toBe("Deutscher Wetterdienst");
    expect(agencyOf(alert("Tornado Warning", { source: "spotter", sender: "someone" }), en)).toBe("Spotter network, not an official warning");
  });
});

describe("officialText", () => {
  it("joins hard-wrapped lines, keeps paragraphs and stops shouting", () => {
    expect(officialText(TORNADO)).toEqual([
      [
        "Take cover now.",
        "Move to a basement or an interior room on the lowest floor of a sturdy building.",
        "Avoid windows.",
        "If you are outdoors, in a mobile home, or in a vehicle, move to the closest substantial shelter and protect yourself from flying debris.",
      ],
    ]);
    expect(officialText(TORNADO_NIGHT)).toHaveLength(2);
  });
  it("undoes bullets, ellipses, product codes and decimals", () => {
    expect(officialText("PRECAUTIONARY/PREPAREDNESS ACTIONS...\n\n* Hail to 1.75 in is possible...stay inside.\n* Go to St. Mary's shelter off Hwy. 9.\n\n&&\n")).toEqual([
      ["Hail to 1.75 in is possible, stay inside."],
      ["Go to St. Mary's shelter off Hwy. 9."],
    ]);
    expect(officialText("Stay inside")).toEqual([["Stay inside."]]);
    expect(officialText("Move to higher ground NOW! Act quickly!!")).toEqual([["Move to higher ground now.", "Act quickly."]]);
  });
  it("is empty for nothing", () => {
    expect(officialText(null)).toEqual([]);
    expect(officialText(undefined)).toEqual([]);
    expect(officialText(" \n\n ")).toEqual([]);
    expect(officialText("&&")).toEqual([]);
  });
});

describe("shortInstruction", () => {
  const short = (event: string, instruction: string | null, o: Partial<WeatherAlert> = {}, t = en) => shortInstruction(alert(event, { instruction, ...o }), t);
  const NWS = "National Weather Service";
  it("takes the warning's own words, credited", () => {
    expect(short("Tornado Warning", TORNADO)).toEqual({ text: "Move to a basement or an interior room on the lowest floor of a sturdy building. Avoid windows.", credit: NWS });
    expect(short("Tornado Warning", TORNADO_NIGHT)).toEqual({ text: "Move to an interior room on the lowest floor of a well-built building away from windows.", credit: NWS });
    expect(short("Severe Thunderstorm Warning", THUNDER)).toEqual({ text: "Seek shelter inside a well-built structure and stay away from windows.", credit: NWS });
    expect(short("Severe Thunderstorm Warning", THUNDER_RAIN).text).toBe("For your protection move to an interior room on the lowest floor of a building. Do not drive your vehicle through flooded roadways.");
    expect(short("Flash Flood Warning", FLOOD).text).toMatch(/^Turn around, don't drown when encountering flooded roads\./);
    expect(short("Special Marine Warning", MARINE)).toEqual({ text: "Move to safe harbor until hazardous weather passes. Boaters should seek safe harbor immediately until this storm passes.", credit: NWS });
  });
  it("prefers what everybody should do over an if", () => {
    expect(short("Severe Thunderstorm Warning", THUNDER_TORNADO).text).toMatch(/^For your protection move to an interior room/);
  });
  it("starts with what fits the headline, and doesn't say it twice", () => {
    // The headline is "Stay off the roads now".
    expect(short("Snow Squall Warning", SQUALL).text).toBe("Consider avoiding or delaying travel until the snow squall passes your location. If you must travel, use extra caution and allow extra time.");
    expect(short("Special Marine Warning", "Move to safe harbor until hazardous weather passes.\n\nThunderstorms can produce sudden waterspouts. Seek safe harbor\nimmediately.").text).toBe("Move to safe harbor until hazardous weather passes.");
    expect(short("Severe Thunderstorm Warning", `${THUNDER}\n\nTornadoes can develop quickly from severe thunderstorms. Seek shelter\nimmediately in an interior room on the lowest floor of a well-built\nstructure.`).text).toBe(
      "Seek shelter inside a well-built structure and stay away from windows.",
    );
    // "Use extra caution." means nothing without the sentence before it.
    expect(short("High Wind Warning", "Winds this strong can make driving difficult, especially for high\nprofile vehicles. Use extra caution.").credit).toBeNull();
  });
  it("isn't fooled by text that doesn't say what to do", () => {
    const ours = { text: ADVICE.tornado.short, credit: null };
    expect(short("Tornado Warning", null)).toEqual(ours);
    expect(short("Tornado Warning", "TAKE COVER NOW!")).toEqual(ours);
    expect(short("Tornado Warning", "Please report damage to the National Weather Service. Visit weather.gov/oun for details.")).toEqual(ours);
    expect(short("Severe Thunderstorm Warning", "Do not drive your vehicle through flooded roadways.")).toEqual({ text: ADVICE.thunderstorm.short, credit: null });
  });
  it("never leaves out half the message to save room, and never runs long", () => {
    for (const [event, text] of [["Tornado Warning", TORNADO], ["Snow Squall Warning", SQUALL], ["Flash Flood Warning", FLOOD], ["Special Marine Warning", MARINE]] as const) {
      const s = short(event, text);
      expect(s.credit).toBe(NWS);
      expect(s.text.length).toBeLessThanOrEqual(171);
      expect(s.text).toMatch(/\.$/);
      expect(s.text).not.toMatch(/!|\n/);
      // Their sentences, whole and unchanged but for the shouting.
      for (const sentence of s.text.split(/(?<=\.) /)) expect(officialText(text).flat()).toContain(sentence);
    }
  });
  it("never puts an agency's name on our words", () => {
    for (const e of ["Tornado Warning", "Flash Flood Warning", "Tornado Watch", "Wind Advisory", "Evacuation Immediate"]) expect(short(e, null).credit).toBeNull();
    expect(creditLine(short("Tornado Warning", null), en)).toBe(ADVICE.tornado.short);
    expect(creditLine(short("Severe Thunderstorm Warning", THUNDER), en)).toBe(`${NWS}: Seek shelter inside a well-built structure and stay away from windows.`);
  });
  it("gives Spanish readers Spanish, and doesn't pass off German as English", () => {
    const s = short("Tornado Warning", TORNADO, {}, es);
    expect(s.credit).toBeNull();
    expect(s.text).toMatch(/sótano/);
    const de = short("Severe thunderstorm warning (DWD)", "Schließen Sie alle Fenster und Türen!", { source: "dwd", category: "warning", sender: "Deutscher Wetterdienst" });
    expect(de).toEqual({ text: ADVICE.thunderstorm.short, credit: null });
  });
  it("credits Canada for Canada's words", () => {
    const ca = short("Tornado Warning", "Go indoors to a room on the lowest floor, away from outside walls and windows, such as a basement.", { source: "eccc", category: "warning", sender: "Environment and Climate Change Canada" });
    expect(ca.credit).toBe("Environment and Climate Change Canada");
  });
});

describe("stepsFor", () => {
  const steps = (event: string, instruction: string | null, o: Partial<WeatherAlert> = {}, t = en) => stepsFor(alert(event, { instruction, ...o }), t);
  it("sorts the official words by where someone is, and fills in the rest with ours", () => {
    const s = steps("Tornado Warning", TORNADO);
    expect(s.map((x) => x.title)).toEqual(["In a building", "In a mobile home, a vehicle or outdoors", "Only if you can't get to a shelter", "Stay away from windows"]);
    expect(s[0]).toEqual({ title: "In a building", text: "Move to a basement or an interior room on the lowest floor of a sturdy building. Avoid windows.", credit: "National Weather Service" });
    expect(s[1]!.text).toMatch(/^If you are outdoors, in a mobile home, or in a vehicle, move to/);
    expect(s[1]!.credit).toBe("National Weather Service");
    expect(s[2]!.credit).toBeNull();
    expect(s[3]!.credit).toBeNull();
  });
  it("puts driving advice under driving", () => {
    const s = steps("Snow Squall Warning", SQUALL);
    expect(s[0]!.text).toMatch(/^Consider avoiding or delaying travel/);
    expect(s[1]!.text).toBe("Slow down and be prepared for sudden loss of traction.");
    const flood = steps("Flash Flood Warning", FLOOD);
    expect(flood.find((x) => x.title === "On foot or driving")!.text).toMatch(/^Turn around/);
    // Their text says nothing on high ground: ours does, without their name.
    expect(flood[0]).toMatchObject({ title: "Where water can reach you", credit: null });
  });
  it("uses all reviewed steps without an instruction, for a watch, or in Spanish", () => {
    expect(steps("Tornado Warning", null).every((x) => x.credit === null)).toBe(true);
    expect(steps("Tornado Warning", TORNADO, {}, es).every((x) => x.credit === null && x.text !== "")).toBe(true);
    expect(steps("Tornado Watch", null)).toEqual([{ title: "Wherever you are", text: "Stay informed and be ready to act if a warning is issued.", credit: null }]);
  });
  it("doesn't take 'Avoid windows.' alone for an answer", () => {
    expect(steps("Severe Thunderstorm Warning", "Avoid windows.")[0]!.credit).toBeNull();
  });
  it("keeps everything another kind of warning says to do", () => {
    const s = steps("Winter Storm Warning", "Slow down and use caution while traveling. The latest road conditions\nfor the state you are calling from can be obtained by calling 5 1 1.");
    expect(s).toEqual([{ title: "Wherever you are", text: "Slow down and use caution while traveling.", credit: "National Weather Service" }]);
  });
});

describe("the reviewed advice", () => {
  const strings = [
    ...Object.values(ADVICE).flatMap((a) => [a.action, a.short, ...a.steps.flatMap((s) => [s.title, s.text, ...(s.flooding ? [s.flooding] : [])])]),
    BOTH_ADVICE.tornadoLeads, BOTH_ADVICE.floodLeads, BOTH_ADVICE.tornadoShort, BOTH_ADVICE.floodShort, ...BOTH_ADVICE.steps.flatMap((s) => [s.title, s.text]),
  ];
  it("is all in Spanish too", () => {
    expect([...new Set(strings)].filter((s) => translate("es", s) === s)).toEqual([]);
  });
  it("is plain: no exclamation marks, no middots, no agency claimed", () => {
    for (const s of [...strings, ...strings.map((x) => translate("es", x))]) expect(s).not.toMatch(/!|·|National Weather Service|NWS/);
  });
  it("doesn't send anyone to the lowest level for storm surge, or into a basement for a flood", () => {
    expect(JSON.stringify(ADVICE.surge)).not.toMatch(/lowest|basement/i);
    expect(ADVICE.flashFlood.steps.map((s) => s.text).join(" ")).not.toMatch(/go to a basement/i);
  });
  it("has actions short enough for a slab", () => {
    for (const a of Object.values(ADVICE)) for (const l of ["en", "es"] as const) expect(translate(l, a.action).length).toBeLessThanOrEqual(42);
  });
});

describe("whose words they are, in Spanish", () => {
  it("says the service's name as Spanish does, and that the text is English", () => {
    expect(wordsOf("Servicio Nacional de Meteorología", es)).toBe("En palabras del Servicio Nacional de Meteorología");
    expect(wordsOf("Environment Canada", es, "Aviso de tornado")).toBe("Aviso de tornado, en palabras de Environment Canada");
    expect([inEnglish({ source: "nws" }, es), inEnglish({ source: "dwd" }, es), inEnglish({ source: "nws" }, translator("en"))]).toEqual([true, false, false]);
    // And to a screen reader, which else reads it with the page's voice.
    expect([langOf({ source: "nws" }, es), langOf({ source: "dwd" }, es), langOf({ source: "nws" }, translator("en"))]).toEqual(["en", "de", undefined]);
  });
});
