import { afterEach, describe, expect, it, vi } from "vitest";
import "./i18n/all";
import { alertsUnknown, normalizeAlerts } from "./alerts";
import type { WeatherAlert } from "./api/types";
import { setTimePrefs } from "./clock";
import type { StormCell } from "./feeds/storm-cells";
import { destination } from "./geo";
import { translator } from "./i18n/core";
import {
  alertsFor, arrivingWords, byUrgency, coverageOf, describeWarning, endsLine, FRESH_MS, insideLine, isAnswered, isOver, isTest, noArrivalLine, officialNow, openingState, passingWords, placeInSentence, threatLine, trackingRows, untilText, warningArrival, warningName, whatToDo,
  type OpeningInput, type Speaking,
  moreWords,
} from "./opening";
import { allWeak, onlyRainAt } from "./only-rain";
import { incomingStorms, passingStorms } from "./storm-eta";
import { UNIT_PRESETS } from "./weather/units";

/** No official warning at any storm. */
const NONE = { inside: () => false, clear: () => true };

// As if the phone were in Norman, so times carry no zone name.
vi.stubEnv("TZ", "America/Chicago");
afterEach(() => setTimePrefs({ clock: "auto", zone: "auto" }));

const en = translator("en");
const es = translator("es");
const NORMAN = { name: "Norman, OK", lat: 35.2226, lon: -97.4395 };
/** Wednesday 19 April 2023, 7:35 PM in Norman. */
const NOW = Date.parse("2023-04-20T00:35:00Z");
const MIN = 60_000;
const at = (min: number) => new Date(NOW + min * MIN).toISOString();
const say: Speaking = { t: en, units: { ...UNIT_PRESETS.imperial }, now: NOW, timeZone: "America/Chicago" };
const metric: Speaking = { ...say, units: { ...UNIT_PRESETS.metric } };
/** Engines differ in the spaces around "PM" and "p. m.". */
const plain = (s: string | null | undefined) => (s ?? "").replace(/[\u202f\u00a0]/g, " ").replace(/([ap])\.m\./g, "$1. m.");

const AROUND = { type: "Polygon" as const, coordinates: [[[-97.72, 34.98], [-97.8, 35.16], [-97.67, 35.24], [-97.32, 35.37], [-97.19, 35.08], [-97.72, 34.98]]] };
const ELSEWHERE = { type: "Polygon" as const, coordinates: [[[-99, 34], [-99, 34.4], [-98.6, 34.4], [-98.6, 34], [-99, 34]]] };

let n = 0;
const RANK: Record<string, number> = { "Tornado Warning": 120, "Severe Thunderstorm Warning": 95, "Flash Flood Warning": 90, "Extreme Wind Warning": 115, "Tornado Watch": 85, "Flood Warning": 58, "Wind Advisory": 24 };
const alert = (event: string, o: Partial<WeatherAlert> = {}): WeatherAlert => ({
  id: `${event}-${++n}`, event, headline: null, severity: "Extreme", urgency: "Immediate", certainty: "Observed", sent: at(-14), effective: at(-14), expires: at(25), ends: at(25), areaDesc: "Cleveland, OK", sender: "NWS Norman OK",
  description: "", instruction: null, hazards: {}, tags: [], color: "#f00", rank: RANK[event] ?? 30, motion: null, geometry: AROUND, ...o,
});
const tornado = alert("Tornado Warning", {
  hazards: { tornado: "RADAR INDICATED", maxHail: "2.00" },
  instruction: "TAKE COVER NOW! Move to a basement or an interior room on the lowest\nfloor of a sturdy building. Avoid windows.",
});

const open = (o: Partial<OpeningInput> = {}, s: Speaking = say) => openingState({ place: NORMAN, local: [], unknown: false, checkedAt: NOW - 20_000, country: { at: NOW - 20_000, whole: true }, ...o }, s);

describe("placeInSentence", () => {
  it("uses short names, and 'your area' for long or missing ones", () => {
    expect(placeInSentence("Norman, OK")).toBe("Norman");
    expect(placeInSentence("San Luis Obispo, CA")).toBe("San Luis Obispo");
    expect(placeInSentence("Wayne Township, Noble County, OH")).toBe("Wayne Township");
    expect(placeInSentence("Llanfairpwllgwyngyllgogerychwyrndrobwllllantysiliogogoch")).toBeNull();
    expect(placeInSentence("My location")).toBeNull();
    expect(placeInSentence("Mi ubicación")).toBeNull();
    expect(placeInSentence("35.22, -97.44")).toBeNull();
    expect(placeInSentence("")).toBeNull();
  });
});

describe("which alerts count", () => {
  it("drops tests, drills and exercises, and only those", () => {
    expect(isTest(alert("Required Weekly Test"))).toBe(true);
    expect(isTest(alert("Tornado Warning", { headline: "THIS IS A TEST. Tornado Warning issued..." }))).toBe(true);
    expect(isTest(alert("Tornado Warning", { description: "...THIS IS ONLY A TEST..." }))).toBe(true);
    expect(isTest(alert("Tsunami Warning", { description: "TEST...TSUNAMI EXERCISE...TEST" }))).toBe(false);
    expect(isTest(alert("Tsunami Warning", { description: "TEST... TEST... this is an exercise" }))).toBe(true);
    expect(isTest(alert("Tornado Warning", { description: "This storm will test the drainage in Norman. HAZARD...Tornado." }))).toBe(false);
  });

  it("knows a headline that says it's over from one that says it goes on", () => {
    const over = (event: string, headline: string | null) => isOver(alert(event, { headline }));
    expect(over("Tornado Warning", "The Tornado Warning has been cancelled.")).toBe(true);
    expect(over("Tornado Warning", "THE TORNADO WARNING HAS EXPIRED")).toBe(true);
    expect(over("Winter Weather Advisory", "WINTER WEATHER ADVISORY NO LONGER IN EFFECT")).toBe(true);
    expect(over("Tornado Warning", "Tornado Warning cancelled for Cleveland County, remains in effect for McClain County")).toBe(false);
    expect(over("Wind Advisory", "HIGH WIND WARNING CANCELLED, WIND ADVISORY IN EFFECT UNTIL 6 PM")).toBe(false);
    expect(over("Tornado Warning", "THE TORNADO WARNING WILL EXPIRE AT 8 PM")).toBe(false);
    expect(over("Tornado Warning", null)).toBe(false);
  });

  it("puts the most urgent first, by color before rank", () => {
    const ffe = alert("Flash Flood Warning", { tags: ["FLASH FLOOD EMERGENCY"], rank: 160 });
    const svr = alert("Severe Thunderstorm Warning", { rank: 200 });
    const watch = alert("Tornado Watch", { rank: 300 });
    expect([watch, svr, tornado, ffe].sort(byUrgency)).toEqual([ffe, tornado, svr, watch]);
    const [older, newer] = [alert("Tornado Warning", { sent: at(-20) }), alert("Tornado Warning", { sent: at(-2) })];
    expect([older, newer].sort(byUrgency)).toEqual([newer, older]);
  });

  it("joins the point's alerts with the national ones around it, each once", () => {
    const local = [alert("Tornado Watch", { geometry: null })];
    const far = alert("Tornado Warning", { geometry: ELSEWHERE });
    const list = alertsFor(NORMAN, local, [tornado, far, local[0]!], NOW);
    expect(list).toEqual([tornado, local[0]]);
  });

  it("drops the ended and the replaced, also when the update leaves the place out", () => {
    const old = alert("Tornado Warning", { id: "v1" });
    const ended = alert("Tornado Warning", { ends: at(-1), expires: at(5) });
    const update = alert("Tornado Warning", { id: "v2", references: ["v1"], geometry: ELSEWHERE });
    expect(alertsFor(NORMAN, [old, ended], [update], NOW)).toEqual([]);
    const here = { ...update, geometry: AROUND };
    expect(alertsFor(NORMAN, [old], [here], NOW)).toEqual([here]);
  });

  it("leaves out outlooks, watch boxes and the unofficial spotter network", () => {
    const list = [alert("Mesoscale Discussion", { source: "spc", category: "discussion" }), alert("Tornado Watch", { source: "spc" }), alert("Tornado Warning", { source: "spotter" })];
    expect(alertsFor(NORMAN, [], list, NOW)).toEqual([]);
  });

  it("takes what the feed's own parser gives, cancellations gone", () => {
    const raw = (messageType: string) => ({
      geometry: AROUND,
      properties: { id: messageType, event: "Tornado Warning", severity: "Extreme", sent: at(-5), effective: at(-5), expires: at(20), messageType, description: "TORNADO EMERGENCY for Norman", parameters: { tornadoDetection: ["OBSERVED"], tornadoDamageThreat: ["CATASTROPHIC"] } },
    });
    const list = alertsFor(NORMAN, normalizeAlerts([raw("Alert"), raw("Cancel")], NOW), [], NOW);
    expect(list.map((a) => a.id)).toEqual(["Alert"]);
    expect(openingState({ place: NORMAN, local: list, unknown: false, checkedAt: NOW }, say).warning!.name).toBe("Tornado Emergency");
  });
});

describe("the inside line", () => {
  const line = (a: WeatherAlert, place = NORMAN, applies = false) => insideLine(a, place, en, applies);
  it("says inside only when the drawn area holds the place", () => {
    expect(line(tornado)).toBe("Norman is inside the warning area.");
    expect(line({ ...tornado, geometry: ELSEWHERE })).toBe("Norman is outside the warning area.");
    expect(line(tornado, { ...NORMAN, name: "My location" })).toBe("Your area is inside the warning area.");
    expect(line({ ...tornado, geometry: ELSEWHERE }, { ...NORMAN, name: "" })).toBe("Your area is outside the warning area.");
  });
  it("is honest about warnings issued for whole counties", () => {
    const county = alert("Hurricane Warning", { geometry: null });
    expect(line(county, NORMAN, true)).toBe("It covers the county or zone Norman is in.");
    expect(line({ ...county, geometry: AROUND, area: true })).toBe("It covers the county or zone Norman is in.");
    // Picked on the map, with no area to go by: nothing to claim.
    expect(line(county)).toBeNull();
    expect(line({ ...county, source: "eccc" }, { ...NORMAN, name: "Toronto" }, true)).toBe("It covers the region Toronto is in.");
    expect(line({ ...county, geometry: AROUND, area: true, source: "dwd" }, { ...NORMAN, name: "" })).toBe("It covers the region you are looking at.");
  });
  it("doesn't call a place outside when the NWS lists the warning for it and it's just off the edge", () => {
    expect(coverageOf({ geometry: ELSEWHERE }, NORMAN, true)).toBe("area");
    expect(line({ ...tornado, geometry: ELSEWHERE }, NORMAN, true)).toBe("It covers the county or zone Norman is in.");
  });
  it("doesn't call a watch a warning", () => {
    expect(line(alert("Flood Advisory"))).toBe("Norman is inside the area it covers.");
    expect(line(alert("Flood Advisory", { geometry: ELSEWHERE }))).toBe("Norman is outside the area it covers.");
  });
});

describe("the end", () => {
  const until = (o: Partial<WeatherAlert>, s = say) => plain(untilText(alert("Flood Warning", o), s));
  it("gives the clock today, the day later, and the message's expiry when there's no end", () => {
    expect(until({ ends: at(25) })).toBe("until 8:00 PM");
    expect(until({ ends: "2023-04-26T17:00:00Z" })).toBe("until Apr 26 12:00 PM");
    expect(until({ ends: "2023-04-22T17:00:00Z" })).toBe("until Sat 12:00 PM");
    expect(until({ ends: null, expires: at(40) })).toBe("until 8:15 PM");
    expect(until({ ends: at(25) }, { ...say, t: es })).toBe("hasta las 8:00 p. m.");
    setTimePrefs({ clock: "24" });
    expect(until({ ends: at(25) })).toBe("until 20:00");
  });
  it("doesn't invent an end for a flood without one", () => {
    const o = { ends: null, expires: at(40), description: "...FLOOD WARNING IN EFFECT UNTIL FURTHER NOTICE..." };
    expect(until(o)).toBe("until further notice");
    expect(endsLine(alert("Flood Warning", o), say)).toBe("In effect until further notice.");
    expect(until({ ends: null, expires: "not a date" })).toBe("");
    expect(endsLine(alert("Flood Warning", { ends: null, expires: "" }), say)).toBeNull();
  });
  it("says when one sent ahead of time begins", () => {
    const o = { onset: "2023-04-22T11:00:00Z", ends: "2023-04-22T23:00:00Z" };
    expect(until(o)).toBe("from Sat 6:00 AM until 6:00 PM");
    expect(plain(endsLine(alert("Wind Advisory", o), say))).toBe("In effect from Sat 6:00 AM until 6:00 PM unless it is extended.");
    const open = { ...o, ends: null, description: "...IN EFFECT UNTIL FURTHER NOTICE..." };
    expect(plain(endsLine(alert("Storm Surge Warning", open), say))).toBe("In effect from Sat 6:00 AM until further notice.");
    expect(endsLine(alert("Flood Warning", { ...o, ends: null, expires: at(40) }), say)).toBeNull();
  });
  it("words the sheet's last line", () => {
    expect(plain(endsLine(tornado, say))).toBe("The warning ends at 8:00 PM unless it is extended.");
    expect(plain(endsLine(tornado, { ...say, t: es }))).toBe("El aviso termina a las 8:00 p. m., a menos que se extienda.");
    expect(plain(endsLine(alert("Flood Warning", { ends: "2023-04-22T17:00:00Z" }), say))).toBe("In effect until Sat 12:00 PM unless it is extended.");
    expect(plain(endsLine(alert("Tornado Watch"), say))).toBe("In effect until 8:00 PM unless it is extended.");
  });
});

describe("the threat", () => {
  const threat = (o: Partial<WeatherAlert>, s = say) => plain(threatLine(alert("Severe Thunderstorm Warning", o), s));
  it("reads the warning's own tags in the person's units", () => {
    const o = { hazards: { maxHail: "1.75", maxWind: "60 MPH" } };
    expect(threat(o)).toBe("Hail to 1.75 in and 60 mph wind.");
    expect(threat(o, metric)).toMatch(/^Hail to 44\.[45] mm and 97 km\/h wind\.$/);
    expect(threat({ hazards: { maxHail: "1.00" } })).toBe("Hail to 1.00 in.");
    expect(threat({ hazards: { maxWind: "34 knots" } })).toBe("Wind to 39 mph.");
    expect(threat({ hazards: { maxWind: "90 km/h" } }, metric)).toBe("Wind to 90 km/h.");
    expect(threat({ hazards: { tornado: "POSSIBLE", maxWind: "70 MPH" } })).toBe("A tornado is possible. Wind to 70 mph.");
  });
  it("tells a tornado that's been seen from one on radar", () => {
    expect(plain(threatLine(tornado, say))).toBe("Radar indicated tornado. Hail to 2.00 in.");
    expect(threat({ hazards: { tornado: "OBSERVED" }, tags: ["PDS", "OBSERVED"] })).toBe("Particularly dangerous situation. Tornado observed.");
  });
  it("says the damage threat, which sets one flash flood or storm apart from the next", () => {
    expect(threatLine(alert("Flash Flood Warning", { tags: ["CONSIDERABLE"] }), say)).toBe("Considerable flash flood damage is possible.");
    expect(threat({ hazards: { maxWind: "70 MPH" }, tags: ["CONSIDERABLE"] })).toBe("Wind to 70 mph. Considerable damage is possible.");
    expect(threat({ hazards: { maxHail: "2.75", maxWind: "80 MPH" }, tags: ["DESTRUCTIVE"] })).toBe("Hail to 2.75 in and 80 mph wind. Destructive damage is possible.");
  });
  it("is nothing without tags, or with nonsense in them", () => {
    expect(threatLine(alert("Tornado Warning"), say)).toBeNull();
    expect(threatLine(alert("Tornado Warning", { hazards: { maxHail: "none", maxWind: "0 MPH", tornado: "" } }), say)).toBeNull();
  });
});

describe("a warning in words", () => {
  it("matches the picture: a tornado warning for Norman", () => {
    const w = describeWarning(tornado, NORMAN, say, { applies: true });
    expect(w).toMatchObject({ level: "red", name: "Tornado Warning", action: "Take cover now", inside: "Norman is inside the warning area.", untilBelow: false, agency: "National Weather Service", coverage: "inside" });
    expect(plain(w.until)).toBe("until 8:00 PM");
    expect(plain(w.timing)).toBe("Issued 7:21 PM, 25 min left.");
    expect(w.instructionLine).toBe("National Weather Service: Move to a basement or an interior room on the lowest floor of a sturdy building. Avoid windows.");
  });
  it("puts until on its own line under a long name", () => {
    expect(describeWarning(alert("Severe Thunderstorm Warning"), NORMAN, say).untilBelow).toBe(true);
    expect(describeWarning(alert("Flash Flood Warning"), NORMAN, say).untilBelow).toBe(false);
    expect(describeWarning(alert("Tornado Warning"), NORMAN, { ...say, t: es }).untilBelow).toBe(false);
  });
  it("goes by the emergency's name, and keeps the first time it was issued", () => {
    const e = alert("Tornado Warning", { tags: ["TORNADO EMERGENCY", "OBSERVED"], issued: at(-30), sent: at(-3) });
    const w = describeWarning(e, NORMAN, say);
    expect(w.name).toBe("Tornado Emergency");
    expect(w.tags).toEqual(["Tornado emergency", "Tornado observed"]);
    expect(plain(w.timing)).toBe("Issued 7:05 PM, 25 min left.");
    expect(warningName(alert("Flash Flood Warning", { tags: ["FLASH FLOOD EMERGENCY"] }), es)).toBe("Emergencia de inundaciones repentinas");
  });
  it("counts minutes only when they help", () => {
    const timing = (o: Partial<WeatherAlert>) => plain(describeWarning(alert("Flood Warning", o), NORMAN, say).timing);
    expect(timing({ ends: at(90) })).toBe("Issued 7:21 PM, 90 min left.");
    expect(timing({ ends: at(91) })).toBe("Issued 7:21 PM.");
    expect(timing({ ends: at(0.5) })).toBe("Issued 7:21 PM, less than a minute left.");
    expect(timing({ sent: "2023-04-18T15:00:00Z", ends: "2023-04-23T17:00:00Z" })).toBe("Issued Tue 10:00 AM.");
    expect(timing({ sent: "?" })).toBe("");
    const spanish = describeWarning(alert("Flood Warning", { ends: at(300) }), NORMAN, { ...say, t: es }).timing;
    expect(plain(spanish)).toBe("Se emitió a las 7:21 p. m.");
  });
  it("describes one picked on the map that isn't here", () => {
    const w = describeWarning(alert("Tornado Warning", { geometry: ELSEWHERE }), NORMAN, say);
    expect(w.inside).toBe("Norman is outside the warning area.");
    expect(w.level).toBe("red");
  });
  it("credits other countries' agencies, and never the NWS for them", () => {
    const ca = alert("Tornado Warning", { source: "eccc", category: "warning", sender: "Environment and Climate Change Canada", description: "Take cover immediately." });
    const w = describeWarning(ca, { ...NORMAN, name: "Toronto" }, say);
    expect(w.agency).toBe("Environment and Climate Change Canada");
    expect(w.instruction.credit).toBeNull();
    expect(JSON.stringify([w.inside, w.instructionLine, w.timing, w.threat])).not.toMatch(/National Weather Service/);
  });
});

describe("What to do", () => {
  it("gives steps, the end, and the other warnings to act on", () => {
    const storm = alert("Severe Thunderstorm Warning");
    const watch = alert("Tornado Watch");
    const s = whatToDo(tornado, [tornado, watch, storm], say);
    expect(s.title).toBe("Take cover now");
    expect(s.steps[0]).toEqual({ title: "In a building", text: "Move to a basement or an interior room on the lowest floor of a sturdy building. Avoid windows.", credit: "National Weather Service" });
    expect(s.ours).toBe(true);
    expect(s.ourNote).toMatch(/^Steps without an agency's name/);
    expect(plain(s.ends)).toBe("The warning ends at 8:00 PM unless it is extended.");
    expect(s.also).toEqual([{ alert: storm, name: "Severe Thunderstorm Warning", action: "Move indoors now", instructionLine: "Go inside a sturdy building and stay away from windows." }]);
    expect(s.official).toEqual(["Take cover now. Move to a basement or an interior room on the lowest floor of a sturdy building. Avoid windows."]);
  });
  it("says all of it is ours when the warning gives no instruction", () => {
    const s = whatToDo(alert("Severe Thunderstorm Warning"), [], say);
    expect(s.official).toEqual([]);
    expect(s.ourNote).toBe("This is general safety advice, not part of the warning.");
    expect(s.steps.every((x) => x.credit === null)).toBe(true);
  });
  it("keeps the official text in its own language for the sheet", () => {
    const de = alert("Severe thunderstorm warning (DWD)", { source: "dwd", category: "warning", sender: "Deutscher Wetterdienst", instruction: "Schließen Sie alle Fenster und Türen!" });
    const s = whatToDo(de, [], say);
    expect(s.official).toEqual(["Schließen Sie alle Fenster und Türen."]);
    expect(s.agency).toBe("Deutscher Wetterdienst");
    expect(s.steps.every((x) => !x.credit)).toBe(true);
  });
});

/* ---------- Storms ---------- */

const SCAN = "2023-04-20T00:27:00Z";
const cell = (o: Partial<StormCell>) => ({ id: "TLX-A0", radar: "TLX", stormId: "A0", time: SCAN, tvs: null, meso: null, maxHailIn: 2, severeHailProb: 90, hailProb: 100, maxDbz: 66, motion: { fromDeg: 270, speedKt: 26 }, ...destination(NORMAN, 270, 17), ...o }) as unknown as StormCell;
const core = incomingStorms([cell({})], NORMAN, NOW, NONE);
const rotating = incomingStorms([cell({ id: "R", tvs: "TVS" as StormCell["tvs"], ...destination(NORMAN, 270, 30) })], NORMAN, NOW, NONE);
const strong = incomingStorms([cell({ id: "S", maxHailIn: null, severeHailProb: null, ...destination(NORMAN, 270, 12) })], NORMAN, NOW, NONE);
const passing = passingStorms([cell({ id: "P", tvs: "TVS" as StormCell["tvs"], meso: 9, lat: 35.075, lon: -97.648, motion: { fromDeg: 256, speedKt: 26 } })], NORMAN, NOW, NONE);

describe("storms in words", () => {
  it("says when it arrives, where it is, and that it's our estimate", () => {
    const w = arrivingWords(core[0]!, NORMAN, say);
    expect(plain(w.title)).toBe("Rain and hail about 7:48 PM");
    expect(plain(w.detail)).toBe("7 mi west now, arrives in 13 min. Our estimate from radar.");
    expect(w.note).toBe("Follow official warnings.");
    expect(plain(arrivingWords(rotating[0]!, NORMAN, say).title)).toMatch(/^Rotating storm about 8:/);
    expect(plain(arrivingWords(strong[0]!, NORMAN, say).title)).toMatch(/^Strong storm about 7:/);
  });
  it("counts on from the answer, not from when it was made", () => {
    const later = arrivingWords(core[0]!, NORMAN, { ...say, now: NOW + 5 * MIN });
    expect(plain(later.title)).toBe("Rain and hail about 7:48 PM");
    expect(plain(later.detail)).toMatch(/^4\.\d mi west now, arrives in 8 min\./);
    expect(arrivingWords(core[0]!, NORMAN, { ...say, now: core[0]!.arrivesAt }).detail).toBe("Arriving now. Our estimate from radar.");
  });
  it("works in Spanish, km and on a 24-hour clock", () => {
    setTimePrefs({ clock: "24" });
    const w = arrivingWords(core[0]!, NORMAN, { ...metric, t: es });
    expect(w.title).toBe("Lluvia y granizo a eso de las 19:48");
    expect(plain(w.detail)).toBe("Está a 11 km al oeste y llega en 13 min. Estimación nuestra según el radar.");
  });
  it("tells how close a passing storm comes and on which side", () => {
    const w = passingWords(passing[0]!, NORMAN, say);
    // Its time isn't when a storm gets here: the sentence about the radar leaves it alone.
    expect(w.passes).toBe(true);
    expect(plain(w.title)).toMatch(/^Rotating storm passes 7 mi south about 7:5\d PM$/);
    expect(plain(w.detail)).toMatch(/^12 mi southwest now, closest in \d+ min\. Our estimate from radar\.$/);
    expect(passingWords(passing[0]!, NORMAN, { ...say, now: passing[0]!.passesAt }).detail).toBe("Closest now. Our estimate from radar.");
  });
  it("lists every storm to come, soonest first, and lets go of the ones that came", () => {
    const rows = trackingRows([...rotating, ...core], passing, NORMAN, say);
    expect(rows.map((r) => r.from)).toEqual(["arriving", "passing", "arriving"]);
    expect(rows[0]).toMatchObject({ title: "Heaviest rain and hail", minutes: 13 });
    expect(plain(rows[0]!.detail)).toBe("7 mi west now. Hail up to 2 in.");
    expect(rows[1]!.title).toBe("Rotation passes south");
    expect(plain(rows[1]!.detail)).toBe("Radar-detected rotation. 12 mi southwest now, 7 mi south at its closest.");
    expect(rows[2]!.title).toBe("Rotating storm");
    expect(trackingRows(core, undefined, NORMAN, { ...say, now: core[0]!.arrivesAt + 2 * MIN })).toEqual([]);
    expect(trackingRows([], passing, NORMAN, { ...say, now: passing[0]!.passesAt + 2 * MIN })).toEqual([]);
  });
  it("gives the real reason when there's no arrival time", () => {
    // Never the reason alone: under a warning, "no arrival time" would read as "it won't come".
    const why = (tracksAt: number, failing = false, t = en) => /^(?:It can be here any minute|Puede llegar en cualquier momento)\. (.*)$/.exec(noArrivalLine({ ...say, t }, { tracksAt, failing }))?.[1];
    expect(why(NOW - MIN)).toBe("The radar track isn't clear enough for a time.");
    // Offline, or not refreshed for a while: the time of the last answer went by, the radar has nothing to do with it.
    expect(why(NOW - MIN, true)).toBe("No time can be told: storm tracking couldn't be updated.");
    expect(why(NOW - 14 * MIN)).toBe("No time can be told: storm tracking couldn't be updated.");
    expect(why(0, true)).toBe("No time can be told: storm tracking couldn't be loaded.");
    expect(why(NOW - MIN, false, es)).toBe("La trayectoria en el radar no es lo bastante clara para dar una hora.");
  });
  it("says that a storm is here, not that its track is unclear, while one is", () => {
    const line = (o: Partial<Parameters<typeof noArrivalLine>[1]>, s = say) => plain(noArrivalLine(s, { tracksAt: NOW - MIN, failing: false, ...o }));
    const OVER = "A storm is over you or right beside you now.";
    const [seen, long] = [NOW - 9 * MIN, NOW - 11 * MIN];
    expect(line({ over: seen, warned: 0.4 })).toBe(OVER);
    expect(line({ over: seen, warned: null })).toBe(OVER);
    // Moved on by its track alone for longer, it may have turned or died.
    expect(line({ over: long })).toBe("A storm may be over you now.");
    // The warning's own storm: its spot is some kilometers back, and it isn't "another".
    for (const warned of [1, 3, 10]) expect(line({ over: seen, warned })).toBe(OVER);
    expect(line({ over: long, warned: 3 })).toBe("It can be here any minute. The middle of the storm about 7:38 PM.");
    expect(line({ over: seen, warned: 10.5 })).toMatch(/^It can be here any minute\. The middle of the storm about .* Another storm is over you now\.$/);
    // An old motion line has no clock time.
    expect(line({ over: long, warned: 3, timed: false })).toBe("It can be here any minute.");
    expect(line({ over: long, warned: 0.4 })).toBe("The storm is arriving now, by its motion in the warning.");
    // By an old answer nobody knows that any more: at 60 knots it's 9 km further after five minutes.
    expect(line({ over: seen, tracksAt: NOW - 4 * MIN })).toContain("isn't clear enough");
    expect(line({ over: seen, failing: true })).toContain("couldn't be updated");
    expect(line({ over: seen, tracksAt: NOW - 14 * MIN })).toContain("couldn't be updated");
    // By a recent answer only while it has one near, and not for long; without one it may be here for half an hour.
    expect(line({ came: NOW - 8 * MIN, near: true })).toBe("A storm was due here about 7:27 PM. It may be over you now.");
    expect(line({ came: NOW - 8 * MIN, near: false })).toContain("isn't clear enough");
    expect(line({ came: NOW - 12 * MIN, near: true })).toContain("isn't clear enough");
    expect(line({ came: NOW - 12 * MIN, tracksAt: NOW - 14 * MIN })).toBe("A storm was due here about 7:23 PM. It may be over you now.");
    expect(line({ came: NOW - 12 * MIN, failing: true })).toContain("was due here about");
    expect(line({ came: NOW - 12 * MIN, warned: 0.4 })).toBe("The storm is arriving now, by its motion in the warning.");
    expect(line({ came: NOW - 31 * MIN, failing: true })).toContain("couldn't be updated");
    expect(line({ came: NOW - 12 * MIN, failing: true }, { ...say, t: es })).toMatch(/^Una tormenta debía llegar a eso de las 7:23 p\.\s?m\. Puede que ahora esté sobre ti\.$/);
  });
  it("has it in one short sentence too, the strongest first", () => {
    const line = (o: Partial<Parameters<typeof noArrivalLine>[1]>) => plain(noArrivalLine(say, { tracksAt: NOW - MIN, failing: false, brief: true, ...o }));
    const ANY = "It can be here any minute.";
    const [seen, long] = [NOW - 9 * MIN, NOW - 11 * MIN];
    for (const o of [{}, { failing: true }, { tracksAt: 0 }, { warned: 22 }, { warned: 3 }, { warned: 22, over: long }]) expect(line(o), JSON.stringify(o)).toBe(ANY);
    expect(line({ over: seen })).toBe("A storm is over you or right beside you now.");
    expect(line({ over: seen, warned: 3 })).toBe("A storm is over you or right beside you now.");
    expect(line({ over: seen, warned: 22 })).toBe("Another storm is over you now.");
    expect(line({ over: long })).toBe("A storm may be over you now.");
    expect(line({ came: NOW - 8 * MIN, near: true })).toBe("A storm may be over you now.");
    expect(line({ failing: true, wasOver: NOW - 5 * MIN, same: true })).toBe("A storm may be over you now.");
    for (const warned of [undefined, 8, 22]) expect(line({ failing: true, wasOver: NOW - 45 * MIN, warned })).toBe(ANY);
    expect(line({ lostDue: NOW + 8 * MIN })).toBe(ANY);
    expect(line({ warned: 0.4 })).toBe("The storm is arriving now, by its motion in the warning.");
  });
  it("says what may come before what was here, while the warning holds", () => {
    const line = (o: Partial<Parameters<typeof noArrivalLine>[1]>) => plain(noArrivalLine(say, { tracksAt: NOW - 46 * MIN, failing: true, ...o }));
    const WAS = "A storm was over you at 6:50 PM. We can't see where it is now.";
    const wasOver = NOW - 45 * MIN;
    expect(line({ wasOver, warned: 8 })).toBe(`It can be here any minute. The middle of the storm about 7:43 PM. ${WAS}`);
    expect(line({ wasOver, warned: 0.4 })).toBe(`The storm is arriving now, by its motion in the warning. ${WAS}`);
    expect(line({ wasOver, warned: null })).toBe(`It can be here any minute. ${WAS}`);
    expect(line({ lostDue: NOW - 25 * MIN })).toBe("It can be here any minute. A storm was due here about 7:10 PM. Its radar has gone silent, so we can't see it now.");
    // It's the warned one itself.
    expect(line({ wasOver, warned: 8, same: true })).toBe(WAS);
  });
  it("never lets another storm overhead take the warned storm's time away", () => {
    const warned = /^It can be here any minute\. The middle of the storm about 7:57 PM\./;
    const line = (o: Partial<Parameters<typeof noArrivalLine>[1]>, s = say) => plain(noArrivalLine(s, { tracksAt: NOW - MIN, failing: false, warned: 22, ...o }));
    for (const over of [undefined, NOW - MIN, NOW - 11 * MIN])
      for (const came of [undefined, NOW - 12 * MIN])
        for (const failing of [false, true])
          for (const tracksAt of [0, NOW - MIN, NOW - 14 * MIN]) expect(line({ over, came, failing, tracksAt }), JSON.stringify({ over, came, failing, tracksAt })).toMatch(warned);
    expect(line({ over: NOW - MIN })).toBe("It can be here any minute. The middle of the storm about 7:57 PM. Another storm is over you now.");
    expect(line({ over: NOW - 11 * MIN })).toBe("It can be here any minute. The middle of the storm about 7:57 PM. Another storm may be over you now.");
    expect(line({ over: NOW - MIN }, { ...say, t: es })).toMatch(/^Puede llegar en cualquier momento\. El centro de la tormenta, a eso de las 7:57 p\.\s?m\. Otra tormenta está ahora sobre ti\.$/);
    // Its own core, 14 minutes from its middle: a slow one.
    expect(line({ over: NOW - MIN, same: true })).toBe("A storm is over you or right beside you now.");
    expect(line({ failing: true, wasOver: NOW - 5 * MIN })).toBe("It can be here any minute. The middle of the storm about 7:57 PM. A storm was over you at 7:30 PM. We can't see where it is now.");
    expect(line({ failing: true, wasOver: NOW - 5 * MIN, same: true })).toBe("A storm was over you at 7:30 PM. We can't see where it is now.");
  });
  it("has the warning's own time for its storm when the radar has none", () => {
    // 20 km west, moving east at 40 km/h: half an hour.
    const from = { lon: NORMAN.lon - 0.22, lat: NORMAN.lat };
    const a = (o: object = {}) => ({ event: "Tornado Warning", ends: null, expires: new Date(NOW + 45 * MIN).toISOString(), motion: { time: new Date(NOW).toISOString(), headingDeg: 90, speedKt: 21.6, positions: [[from.lon, from.lat]] }, ...o }) as unknown as WeatherAlert;
    const said = (o?: object) => warningArrival(a(o), NORMAN, NOW);
    expect(said()).toBeGreaterThan(20);
    expect(said()).toBeLessThan(35);
    // It goes elsewhere, the warning ends before, or it isn't a storm's.
    for (const o of [{ motion: { ...a().motion, headingDeg: 270 } }, { expires: new Date(NOW + 20 * MIN).toISOString() }, { event: "Flash Flood Warning" }, { motion: null }]) expect(said(o)).toBeNull();
  });
  it("says in Spanish on which side a storm is, not where it's going", () => {
    const spoken = { ...say, t: es };
    const rows = trackingRows(core, passing, NORMAN, spoken);
    const all = [arrivingWords(core[0]!, NORMAN, spoken), passingWords(passing[0]!, NORMAN, spoken), ...rows].map((x) => plain(`${x.title}. ${x.detail}`)).join(" ");
    expect(all).toContain("pasa a 7 mi al sur a eso de las 7:5");
    expect(all).toContain("Está a 12 mi al suroeste");
    expect(all).toContain("La rotación pasa al sur de aquí");
    expect(all).not.toMatch(/hacia/);
  });
});

/* ---------- What leads ---------- */

describe("openingState", () => {
  it("leads with a red warning", () => {
    const o = open({ local: [tornado], storms: core, passing });
    expect(o.kind).toBe("red");
    expect(o.calm).toBe(false);
    expect(o.warning!.action).toBe("Take cover now");
    expect(o.noWarnings).toBeNull();
    expect(o.stale).toBeNull();
  });

  it("is orange for a severe thunderstorm warning, red for a destructive one", () => {
    expect(open({ local: [alert("Severe Thunderstorm Warning")] }).kind).toBe("orange");
    expect(open({ local: [alert("Severe Thunderstorm Warning", { tags: ["DESTRUCTIVE"] })] }).kind).toBe("red");
  });

  it("puts the others under it: two rows, then how many more", () => {
    const o = open({ local: [alert("Tornado Watch"), alert("Flash Flood Warning"), tornado, alert("Flood Warning"), alert("Wind Advisory")] });
    expect(o.warning!.alert).toBe(tornado);
    expect(o.rows.map((r) => [r.name, r.level])).toEqual([["Flash Flood Warning", "orange"], ["Tornado Watch", null]]);
    expect(plain(o.rows[0]!.until)).toBe("until 8:00 PM");
    expect([o.more, o.moreText]).toEqual([2, "2 more"]);
    expect(o.alerts).toHaveLength(5);
    expect(open({ local: [tornado] }).moreText).toBeNull();
  });

  it("keeps showing a warning it already has when the feed fails, and says how old it is", () => {
    const o = open({ local: [tornado], unknown: true, checkedAt: NOW - 14 * MIN });
    expect(o.kind).toBe("red");
    expect(plain(o.stale)).toBe("Last checked 7:21 PM, 14 min ago. There may be a newer warning we can't see.");
    // Led by the national list alone, for a place whose own warnings never loaded.
    expect(open({ national: [tornado], unknown: true, checkedAt: 0 })).toMatchObject({ kind: "red", stale: "Other warnings can't be checked right now. There may be a newer warning we can't see." });
    expect(open({ local: [tornado] }).stale).toBeNull();
  });

  it("says of a warning from before the device slept when it was checked, while that's asked for again", () => {
    const before = { checkedAt: NOW - 3 * MIN, old: true };
    const o = open({ local: [tornado], ...before });
    expect(o.kind).toBe("red");
    expect(plain(o.stale)).toBe("Last checked 7:32 PM, 3 min ago. There may be a newer warning we can't see.");
    expect(isAnswered(o)).toBe(false);
    // Also without having noticed any sleep, once the list is old.
    expect(plain(open({ local: [tornado], checkedAt: NOW - 12 * MIN }).stale)).toMatch(/^Last checked 7:23 PM, 12 min ago/);
    expect(open({ local: [tornado], checkedAt: NOW - 9 * MIN }).stale).toBeNull();
    // "None" from before says nothing about now.
    const none = open(before);
    expect(none).toMatchObject({ kind: "checking", calm: false, noWarnings: null });
    expect([none.notice!.title, plain(none.notice!.detail)]).toEqual(["Checking warnings", "Last checked 7:32 PM, 3 min ago."]);
    const es = { ...say, t: translator("es") };
    expect(openingState({ place: NORMAN, local: [], unknown: false, ...before }, es).notice).toMatchObject({ title: "Comprobando los avisos", detail: expect.stringMatching(/^Última comprobación .*hace 3 min\.$/) });
    expect(openingState({ place: NORMAN, local: [tornado], unknown: false, ...before }, es).stale).toMatch(/hace 3 min\. Puede haber un aviso más reciente que no vemos\.$/);
  });

  it("knows an answer from no answer, for a sheet that asks whether its warning is still listed", () => {
    expect(isAnswered(open())).toBe(true);
    expect(isAnswered(open({ storms: core }))).toBe(true);
    expect(isAnswered(open({ local: [tornado] }))).toBe(true);
    for (const o of [{ checkedAt: 0 }, { unknown: true }, { unknown: true, local: [tornado] }, { storms: core, checkedAt: NOW - FRESH_MS - 1 }]) expect(isAnswered(open(o))).toBe(false);
  });

  it("says it can't check warnings, before any storm", () => {
    const o = open({ unknown: true, checkedAt: NOW - 14 * MIN, storms: core });
    expect(o.kind).toBe("unknown");
    expect(o.calm).toBe(false);
    expect(o.noWarnings).toBeNull();
    expect(o.notice!.title).toBe("We can't check warnings right now");
    expect(plain(o.notice!.detail)).toBe("Last checked 7:21 PM, 14 min ago. There may be a warning we can't see. Use a weather radio, local TV or weather.gov.");
    expect(o.storm!.from).toBe("arriving");
    const never = open({ unknown: true, checkedAt: 0 });
    expect(never.notice!.detail).toBe("There may be a warning we can't see. Use a weather radio, local TV or weather.gov.");
    expect(plain(open({ unknown: true, checkedAt: Date.parse("2023-04-18T15:00:00Z") }).notice!.detail)).toMatch(/^Last checked Tue 10:00 AM\. There may be/);
  });

  it("keeps a watch in sight while warnings can't be checked", () => {
    const o = open({ local: [alert("Tornado Watch")], unknown: true, checkedAt: NOW - 14 * MIN });
    expect(o.kind).toBe("unknown");
    expect(o.rows).toHaveLength(1);
  });

  it("leads with a storm when there's no warning, rotation first", () => {
    expect(plain(open({ storms: core }).storm!.title)).toBe("Rain and hail about 7:48 PM");
    const o = open({ storms: [...core, ...rotating] });
    expect(o.kind).toBe("storm");
    expect(o.calm).toBe(false);
    expect(o.storm!.title).toMatch(/^Rotating storm/);
    expect(open({ passing }).storm!.from).toBe("passing");
    expect(open({ passing, storms: core }).storm!.from).toBe("arriving");
    // Once it should be here, the estimate is spent.
    const after = core[0]!.arrivesAt + 2 * MIN;
    expect(open({ storms: core, checkedAt: after - MIN }, { ...say, now: after }).kind).toBe("quiet");
  });

  it("still says what is known about warnings under a storm that leads, and never more", () => {
    const say1 = open({ storms: core });
    expect(say1).toMatchObject({ kind: "storm", calm: false, notice: null, noWarnings: { title: "No warnings for Norman", detail: "National Weather Service, checked just now" } });
    const old = open({ storms: core, checkedAt: NOW - FRESH_MS - 1 });
    expect(old).toMatchObject({ kind: "storm", noWarnings: null, notice: { about: "checking", title: "Checking warnings" } });
    expect(open({ storms: core, covered: false })).toMatchObject({ kind: "storm", noWarnings: null, notice: { title: "Check your national weather service" } });
    expect(open({ storms: core, local: [alert("Tornado Watch")] })).toMatchObject({ kind: "storm", noWarnings: null, notice: null });
    // Beside the storm: whether a warning is out (every state: none-out.test.ts).
    const official = (o: Partial<OpeningInput>) => officialNow(open({ storms: core, ...o }), NORMAN, say);
    expect(official({})).toEqual({ now: "An official warning can come any minute. None is out for Norman right now.", more: "", detail: "National Weather Service, checked just now." });
    expect(official({ country: undefined })).toEqual({ now: "An official warning can come any minute.", more: "Follow official warnings." });
    // Then nothing further down says it instead.
    expect(open({ storms: core, country: undefined }).noWarnings).toBeNull();
  });

  it("leads with a warned storm heading here, as the banner always did", () => {
    const motion = { headingDeg: 90, speedKt: 30, positions: [[NORMAN.lon - 0.3, NORMAN.lat]] as [number, number][], time: at(0) };
    const coming = alert("Tornado Warning", { geometry: ELSEWHERE, motion });
    const o = open({ national: [coming], storms: core });
    expect(o.kind).toBe("storm");
    expect({ ...o.storm, detail: plain(o.storm!.detail) }).toMatchObject({ from: "warning", title: "Tornado Warning approaching", detail: "It can be here any minute. The middle of the storm about 8:04 PM. Our estimate from the storm's motion in the warning.", alert: coming });
    // Not one that's over, replaced, a test, unofficial or going elsewhere.
    for (const bad of [{ ends: at(-1) }, { headline: "The Tornado Warning has been cancelled." }, { description: "THIS IS A TEST" }, { source: "spotter" as const }, { motion: { ...motion, headingDeg: 270 } }, { event: "Flash Flood Warning" }])
      expect(open({ national: [{ ...coming, ...bad }] }).kind).toBe("quiet");
    expect(open({ national: [coming, alert("Tornado Warning", { geometry: ELSEWHERE, references: [coming.id] })] }).kind).toBe("quiet");
    // Still told under a warning that leads, and while the place's own can't be checked.
    expect(open({ local: [alert("Severe Thunderstorm Warning")], national: [coming] }).storm!.from).toBe("warning");
    expect(open({ national: [coming], unknown: true, checkedAt: 0 })).toMatchObject({ kind: "unknown", storm: { from: "warning", alert: coming } });
  });

  it("gives a warned storm the time the radar's track has for it, never a second one", () => {
    const motion = { headingDeg: 90, speedKt: 20, positions: [[NORMAN.lon - 0.3, NORMAN.lat]] as [number, number][], time: at(0) };
    const around = (west: number, east: number) => ({ type: "Polygon" as const, coordinates: [[[west, 35], [east, 35], [east, 35.4], [west, 35.4], [west, 35]]] });
    const coming = alert("Tornado Warning", { geometry: around(-97.9, -97.5), motion });
    const o = open({ national: [coming], storms: core });
    expect(plain(o.storm!.detail)).toBe("7 mi west now, arrives in 13 min. Our estimate from radar.");
    expect(o.storm!.at).toBe(trackingRows(core, undefined, NORMAN, say)[0]!.at);
    // Going by, as the list says then.
    expect(plain(open({ national: [{ ...coming, geometry: around(-98, -97.5) }], passing }).storm!.detail)).toMatch(/^12 mi southwest now, closest in \d+ min\./);
    // Another storm's time isn't this one's.
    expect(plain(open({ national: [{ ...coming, geometry: ELSEWHERE }], storms: core }).storm!.detail)).toMatch(/^It may come this way\. The middle of the storm about [\d:]+ PM\. Our estimate from the storm's motion/); // over half an hour ahead
  });

  it("doesn't call the last warning of a storm approaching to those under its next one", () => {
    // Culbertson, Nebraska, May 17, 2019, 5:40 PM: the NWS Goodland's tornado warnings 7 (until 5:45) and 8 (from 5:37), as issued.
    const now = Date.parse("2019-05-17T22:40:00Z");
    const place = { name: "Culbertson, NE", lat: 40.2286, lon: -100.8382 };
    const area = (ring: [number, number][]) => ({ type: "Polygon" as const, coordinates: [ring] });
    const until = (time: string) => ({ expires: time, ends: time });
    const last = alert("Tornado Warning", {
      sent: "2019-05-17T22:33:00Z", effective: "2019-05-17T22:33:00Z", ...until("2019-05-17T22:45:00Z"),
      geometry: area([[-100.79, 40.09], [-100.94, 40], [-101.04, 40.08], [-100.93, 40.22], [-100.79, 40.09]]),
      motion: { headingDeg: 46, speedKt: 28, positions: [[-100.91, 40.08]], time: "2019-05-17T22:32:00Z" },
    });
    const next = alert("Tornado Warning", {
      sent: "2019-05-17T22:37:00Z", effective: "2019-05-17T22:37:00Z", ...until("2019-05-17T23:00:00Z"),
      geometry: area([[-100.87, 40.01], [-100.99, 40.08], [-100.76, 40.33], [-100.54, 40.2], [-100.87, 40.01]]),
      motion: { headingDeg: 46, speedKt: 25, positions: [[-100.85, 40.09]], time: "2019-05-17T22:37:00Z" },
    });
    const there = (o: Partial<OpeningInput>) => openingState({ place, local: [], unknown: false, checkedAt: now - 20_000, ...o }, { ...say, now });
    expect(there({ national: [last] }).storm).toMatchObject({ from: "warning", alert: last });
    const o = there({ local: [next], national: [last, next] });
    expect(o).toMatchObject({ kind: "red", storm: null });
    expect(o.warning!.alert).toBe(next);
    // Another storm still is, and so is a warning more serious than the one here.
    const other = { ...last, motion: { ...last.motion!, positions: [[-101.2, 39.9]] as [number, number][] } };
    expect(there({ local: [next], national: [other] }).storm).toMatchObject({ from: "warning", alert: other });
    const milder = { ...next, event: "Severe Thunderstorm Warning" };
    expect(there({ local: [milder], national: [last] }).storm).toMatchObject({ from: "warning", alert: last });
    const emergency = { ...last, rank: last.rank + 10 };
    expect(there({ local: [next], national: [emergency] }).storm).toMatchObject({ from: "warning", alert: emergency });
    // A warning here that says nothing of a storm's place can't be compared.
    expect(there({ local: [{ ...next, motion: null }], national: [last] }).storm).toMatchObject({ from: "warning", alert: last });
  });

  it("says it's about now while the map looks back at an old storm, and still leads with today's warnings", () => {
    expect(open({ lookingBack: true }).noWarnings).toEqual({ title: "No warnings for Norman right now", detail: "This is about today, not the time on the map. National Weather Service, checked just now" });
    expect(open({ lookingBack: true, local: [alert("Tornado Warning")] })).toMatchObject({ kind: "red", noWarnings: null });
    expect(open({ lookingBack: true, unknown: true })).toMatchObject({ kind: "unknown", noWarnings: null });
  });

  it("is quiet, and calm, only on a recent answer", () => {
    const o = open();
    expect(o).toMatchObject({ kind: "quiet", calm: true, noWarnings: { title: "No warnings for Norman", detail: "National Weather Service, checked just now" }, notice: null, storm: null, rows: [] });
    expect(open({ checkedAt: NOW - 4 * MIN }).noWarnings!.detail).toBe("National Weather Service, checked 4 min ago");
    expect(open({ place: { ...NORMAN, name: "My location" } }).noWarnings!.title).toBe("No warnings for your area");
    for (const checkedAt of [0, NOW - FRESH_MS - 1, NOW - 86_400_000]) {
      const old = open({ checkedAt });
      expect(old).toMatchObject({ kind: "checking", calm: false, noWarnings: null });
      expect(old.notice!.title).toBe("Checking warnings");
    }
  });

  it("doesn't say 'no warnings' next to a watch", () => {
    const o = open({ local: [alert("Tornado Watch")] });
    expect(o).toMatchObject({ kind: "quiet", noWarnings: null });
    expect(o.rows[0]!.name).toBe("Tornado Watch");
    expect(open({ local: [alert("Flood Warning", { ends: "2023-04-23T17:00:00Z" })] }).kind).toBe("quiet");
  });

  it("says what Environment Canada says in Canada, and 'no warnings' only when its list is here", () => {
    const place = { name: "Edmonton", lat: 53.55, lon: -113.49 };
    const none = open({ place, covered: false, canada: "none", theirAt: NOW - 4 * MIN });
    expect(none).toMatchObject({ kind: "uncovered", calm: false, noWarnings: null });
    expect(none.notice).toEqual({ about: "uncovered", title: "Environment Canada lists no warnings for Edmonton", detail: "Environment Canada, checked 4 min ago. Its own page is weather.gc.ca." });
    const unknown = open({ place, covered: false, canada: "unknown" });
    expect(unknown.notice).toEqual({ about: "uncovered", title: "Check Environment Canada", detail: "We can't tell you there are no warnings for Edmonton. They're at weather.gc.ca." });
    const loading = open({ place, covered: false, canada: "loading" });
    expect(loading.notice).toMatchObject({ about: "uncovered", title: "Checking warnings" });
    for (const o of [none, unknown, loading]) expect(o.calm).toBe(false);
    // Our own check of the NWS isn't in, or failed: that comes first.
    expect(open({ place, covered: false, canada: "none", theirAt: NOW, unknown: true }).kind).toBe("unknown");
  });

  it("says how old Environment Canada's list is once it's old, though the NWS has just answered, beside a warning that leads and one that doesn't", () => {
    const place = { name: "Toronto", lat: 43.65, lon: -79.38 };
    const box = { type: "Polygon" as const, coordinates: [[[-80, 43], [-80, 44], [-79, 44], [-79, 43], [-80, 43]]] };
    const at = (event: string, min: number) => open({ place, covered: false, canada: min > 10 ? "unknown" : "none", theirAt: NOW - min * MIN, national: [alert(event, { source: "eccc", category: "warning", geometry: box })] });
    expect(at("Tornado Warning", 9).stale).toBeNull();
    expect(at("Tornado Warning", 12).stale).toMatch(/^Last checked .*, 12 min ago\. There may be a newer warning we can't see\.$/);
    expect(at("Tornado Warning", 12).kind).toBe("red");
    expect(at("Rainfall Warning", 9).notice).toBeNull();
    const rain = at("Rainfall Warning", 12);
    expect(rain.rows[0]!.name).toBe("Rainfall Warning");
    expect(rain.notice).toMatchObject({ title: "Check Environment Canada", detail: expect.stringMatching(/12 min ago\. There may be a newer warning we can't see\.$/) as string });
    // The same of Germany's.
    const berlin = open({ place: { name: "Berlin", lat: 52.52, lon: 13.4 }, covered: false, theirAt: NOW - 40 * MIN, national: [alert("Extreme hurricane-force gusts warning (DWD)", { source: "dwd", category: "warning", geometry: { type: "Polygon", coordinates: [[[13, 52], [14, 52], [14, 53], [13, 53], [13, 52]]] } })] });
    expect(JSON.stringify([berlin.stale, berlin.notice])).toMatch(/40 min ago\. There may be a newer warning we can't see/);
    // A US warning's age is its own list's.
    expect(open({ local: [alert("Tornado Warning")], theirAt: NOW - 60 * MIN }).stale).toBeNull();
  });

  it("never reads as an all-clear where the NWS doesn't answer", () => {
    const toronto = { name: "Toronto", lat: 43.65, lon: -79.38 };
    const o = open({ place: toronto, covered: false });
    expect(o).toMatchObject({ kind: "uncovered", calm: false, noWarnings: null });
    expect(open({ covered: false, mexico: true }).notice).toMatchObject({ title: "Check Mexico's weather service", link: { label: "Servicio Meteorológico Nacional", href: "https://smn.conagua.gob.mx/es/" } });
    expect(o.notice).toEqual({ about: "uncovered", title: "Check your national weather service", detail: "The National Weather Service doesn't cover Toronto, so we can't tell you there are no warnings." });
    const box = { type: "Polygon" as const, coordinates: [[[-80, 43], [-80, 44], [-79, 44], [-79, 43], [-80, 43]]] };
    const ca = alert("Tornado Warning", { source: "eccc", category: "warning", sender: "Environment and Climate Change Canada", geometry: box });
    const w = open({ place: toronto, covered: false, national: [ca] });
    expect(w.kind).toBe("red");
    expect(w.warning!.agency).toBe("Environment and Climate Change Canada");
    const rain = open({ place: toronto, covered: false, national: [{ ...ca, event: "Rainfall Warning" }] });
    expect(rain).toMatchObject({ kind: "quiet", calm: false, noWarnings: null });
    expect(rain.rows[0]!.name).toBe("Rainfall Warning");
  });

  it("agrees with alertsUnknown: whatever that can't vouch for is never calm", () => {
    const errors = [null, new Error("down")];
    for (const error of errors)
      for (const fetchStatus of ["idle", "fetching", "paused"])
        for (const data of [undefined, { alerts: [] }])
          for (const age of [0, 5, 9, 11, 45, 6000]) {
            const q = { data, error, errorUpdateCount: error ? 1 : 0, fetchStatus, dataUpdatedAt: data ? NOW - age * MIN : 0 };
            const o = open({ unknown: alertsUnknown(q, NOW), checkedAt: q.dataUpdatedAt });
            const failing = !!error || fetchStatus === "paused";
            const reliable = !!data && age <= (failing ? 2 : 10);
            expect([q, o.calm, !!o.noWarnings]).toEqual([q, reliable, reliable]);
          }
  });

  it("doesn't wait for the last try to say the warnings can't be checked", () => {
    const first = { data: undefined, error: null, errorUpdateCount: 0, fetchStatus: "fetching", dataUpdatedAt: 0 };
    expect([0, 1, 2, 4].map((failureCount) => alertsUnknown({ ...first, failureCount }, NOW))).toEqual([false, false, true, true]);
    // With warnings from a moment ago, failed tries change nothing.
    expect(alertsUnknown({ ...first, data: { alerts: [] }, dataUpdatedAt: NOW - 2 * MIN, failureCount: 3 }, NOW)).toBe(false);
  });

  it("never mixes states: one lead, and its own words with it", () => {
    const pool = [tornado, alert("Severe Thunderstorm Warning"), alert("Tornado Watch"), alert("Flood Warning"), alert("Tornado Warning", { ends: at(-3) }), alert("Tornado Warning", { description: "THIS IS A TEST" })];
    for (let i = 0; i < 2 ** pool.length; i++)
      for (const unknown of [false, true])
        for (const storms of [[], core]) {
          const local = pool.filter((_, k) => i & (1 << k));
          const o = open({ local, unknown, storms });
          expect(!!o.warning).toBe(o.kind === "red" || o.kind === "orange");
          expect(!!o.notice).toBe(o.kind === "unknown");
          expect(o.noWarnings !== null).toBe((o.kind === "quiet" || o.kind === "storm") && o.alerts.length === 0);
          // A storm that stays under an official warning which doesn't lead by itself (a Flood Warning) isn't calm.
          expect(o.calm).toBe(o.kind === "quiet" && !storms.length);
          expect((o.warning ? 1 : 0) + o.rows.length + o.more).toBe(o.alerts.length);
          if (local.includes(tornado)) expect(o.kind).toBe("red");
          if (o.kind === "quiet") expect([unknown, !storms.length || o.alerts.some((a) => a.event === "Flood Warning")]).toEqual([false, true]);
          if (o.kind === "storm") expect(o.alerts.some((a) => /Warning/.test(a.event))).toBe(false);
          expect(o.alerts.every((a) => Date.parse(a.ends!) > NOW && !isTest(a))).toBe(true);
        }
  });

  it("speaks Spanish throughout", () => {
    const o = open({ local: [tornado, alert("Tornado Watch")] }, { ...say, t: es });
    expect(o.warning).toMatchObject({ name: "Aviso de tornado", action: "Refúgiate ahora", inside: "Norman está dentro del área del aviso." });
    expect(plain(o.warning!.until)).toBe("hasta las 8:00 p. m.");
    expect(o.rows[0]!.name).toBe("Vigilancia de tornado");
    expect(open({}, { ...say, t: es }).noWarnings).toEqual({ title: "Sin avisos para Norman", detail: "Servicio Nacional de Meteorología, comprobado hace un momento" });
  });
});

describe("a tornado warning and a flash flood warning at once", () => {
  const tor = (...tags: string[]) => alert("Tornado Warning", { tags, rank: 120 + (tags.includes("TORNADO EMERGENCY") ? 70 : tags.length * 10), instruction: "TAKE COVER NOW! Move to a basement or an interior room on the lowest floor of a sturdy building." });
  const flood = (...tags: string[]) => alert("Flash Flood Warning", { tags, rank: tags.length ? 160 : 90, instruction: "Move to higher ground now. Act quickly to protect your life." });
  const EMERGENCY = "FLASH FLOOD EMERGENCY";
  const lead = (local: WeatherAlert[], s = say) => open({ local }, s).warning!;
  const DRY = "Shelter in an inside room on the lowest floor that stays dry, not in a basement that can flood.";
  const SHORT = "Lowest floor that stays dry, away from windows.";

  it("leads with a tornado that's there, before a flash flood emergency", () => {
    for (const t of [tor("OBSERVED"), tor("PDS"), tor("TORNADO EMERGENCY")]) {
      expect(lead([flood(EMERGENCY), t])).toMatchObject({ alert: t, action: "Take cover now", both: { text: DRY, short: SHORT } });
    }
  });
  it("leads with the emergency before a tornado only the radar indicates", () => {
    const f = flood(EMERGENCY);
    expect(lead([tor(), f])).toMatchObject({ alert: f, action: "Move to higher ground now", both: { text: "Go to the lowest floor that stays dry, and shelter in an inside room away from windows.", short: "Shelter on the lowest floor that stays dry." } });
  });
  it("leads with any tornado warning before a plain flash flood warning", () => {
    expect(lead([flood(), tor()])).toMatchObject({ action: "Take cover now", both: { text: DRY, short: SHORT } });
  });
  it("adds nothing with one of them alone, or with other warnings", () => {
    expect(lead([tor("OBSERVED"), alert("Severe Thunderstorm Warning"), alert("Flood Warning"), alert("Flash Flood Watch")]).both).toBeNull();
    expect(lead([flood(EMERGENCY), alert("Tornado Watch")]).both).toBeNull();
  });
  it("never sends anyone to a basement or a ditch in the joint steps, and keeps both warnings' own words", () => {
    const [t, f, svr] = [tor("OBSERVED"), flood(EMERGENCY), alert("Severe Thunderstorm Warning")];
    for (const [a, b] of [[t, f], [f, t]] as const) {
      const w = whatToDo(a, [a, b, svr], say);
      expect(w.steps.every((x) => x.credit === null)).toBe(true);
      expect(w.steps.map((x) => x.text).join(" ")).not.toMatch(/(go|move|get down) (in)?to a (basement|ditch)|low ground such as/i);
      expect(w.both!.texts.map((x) => x.official.join(" "))).toEqual([a, b].map((x) => (x === t ? "Take cover now. Move to a basement or an interior room on the lowest floor of a sturdy building." : "Move to higher ground now. Act quickly to protect your life.")));
      expect(w.also.map((x) => x.name)).toEqual(["Severe Thunderstorm Warning"]);
    }
    expect(whatToDo(svr, [t, f, svr], say)).toMatchObject({ both: null, also: [{ instructionLine: DRY }, {}] });
  });
  it("says it all in Spanish", () => {
    const s = { ...say, t: es };
    expect(lead([tor("OBSERVED"), flood()], s).both).toEqual({ text: "Refúgiate en un cuarto interior del piso más bajo que siga seco, no en un sótano que pueda inundarse.", short: "Piso más bajo que siga seco, lejos de ventanas." });
    expect(plain(whatToDo(tor(), [flood()], s).both!.line)).toMatch(/^También vigente: Aviso de inundaciones repentinas hasta las 8:00 p\. m\.$/);
    expect(whatToDo(tor(), [flood()], s).steps.map((x) => x.title + x.text).join(" ")).not.toMatch(/\b(the|floor|water|shelter)\b/);
  });
});

describe("the example: a place nobody chose", () => {
  const watch = alert("Tornado Watch");
  it("says nothing of warnings on a quiet day, whatever is known of them", () => {
    for (const o of [open({ example: true }), open({ example: true, unknown: true }), open({ example: true, partial: true })])
      expect(o).toMatchObject({ kind: "quiet", noWarnings: null, notice: null, stale: null, warning: null, example: "Norman, OK" });
    expect(open({ example: true, checkedAt: 0 })).toMatchObject({ kind: "checking", notice: null, calm: false });
    expect(open({ example: true }).calm).toBe(true);
    expect(open({ example: true, unknown: true }).calm).toBe(false);
  });
  it("never leads with its warning: a plain row that says where", () => {
    const o = open({ example: true, local: [tornado, watch] });
    expect(o).toMatchObject({ kind: "quiet", calm: false, warning: null, storm: null });
    expect(o.rows.map((r) => [r.name, r.level])).toEqual([["Norman, OK: Tornado Warning", null], ["Norman, OK: Tornado Watch", null]]);
  });
  it("isn't calm with a storm on its way or going by, which isn't shown", () => {
    for (const near of [{ storms: core }, { passing }, { turning: passing }]) expect(open({ example: true, ...near })).toMatchObject({ kind: "quiet", calm: false, storm: null });
    expect(open({ example: true, storms: core }).unled).toEqual(open({ storms: core }).storm);
    expect(open({ storms: core }).unled).toBeNull();
  });
  it("is the reader's own as soon as they choose it", () => {
    expect(open({ local: [tornado] })).toMatchObject({ kind: "red", example: null });
    expect(open().noWarnings?.title).toBe("No warnings for Norman");
  });
});

describe("a tornado warning for those who aren't in a building", () => {
  const words = (a: WeatherAlert, local = [a], s = say) => open({ local }, s).warning!;
  it("says where to go from a mobile home or outdoors, beside the agency's words for buildings", () => {
    expect(words(tornado).outside).toBe("In a mobile home or outdoors: go to the closest sturdy building.");
    expect(words(tornado, [tornado], { ...say, t: es }).outside).toMatch(/^En una casa móvil o al aire libre: /);
  });
  it("sends nobody to a low spot when it floods too", () => {
    expect(words(tornado, [tornado, alert("Flash Flood Warning")]).outside).toMatch(/that isn't in a low spot\.$/);
  });
  it("isn't said twice, nor for other warnings", () => {
    expect(words(alert("Tornado Warning", { instruction: "If you are in a mobile home or outdoors, move to the closest substantial shelter now." })).outside).toBeNull();
    expect(words(alert("Severe Thunderstorm Warning")).outside).toBeNull();
    expect(words(alert("Extreme Wind Warning")).outside).toBeNull();
  });
});

describe("a storm that is here and has an arrival all the same", () => {
  it("leads without a time: \"arrives in 14 min\" would read as time left", () => {
    const slow = { ...core[0]!, over: NOW - 2 * MIN, arrivesAt: NOW + 14 * MIN };
    const o = open({ storms: [slow] });
    expect(o.storm).toMatchObject({ here: true, title: "Strong storm over you now", detail: "It's over you or right beside you. Our estimate from radar." });
    expect(open({ storms: [{ ...slow, level: 3, meso: 8 }] }).storm!.title).toBe("Rotating storm over you now");
    expect(trackingRows([slow], undefined, NORMAN, say)).toEqual([]);
  });
  it("says where hail can't be told", () => {
    const [row] = trackingRows([{ ...core[0]!, maxHailIn: null, hailUnseen: true }], undefined, NORMAN, say);
    expect(row!.detail).toContain("Too far from the radar to tell hail.");
  });
});

describe("an ordinary storm, told for its rain alone (lib/only-rain)", () => {
  const rain = (min: number) => ({ ...core[0]!, level: 0 as const, maxHailIn: null, tvs: null, meso: null, onlyRain: true as const, arrivesAt: NOW + min * MIN });
  it("is near you with rain: with its minutes up to 15, then within the hour, without a clock time", () => {
    const near = open({ storms: [rain(11)] }).storm!;
    expect([near.title, near.detail].map(plain)).toEqual([expect.stringMatching(/^Storm with rain near you about 7:46 PM$/), expect.stringMatching(/ now, near you in about 11 min\. Our estimate from radar\.$/)]);
    expect(plain(open({ storms: [rain(15)] }).storm!.title)).toContain("about 7:50 PM");
    const far = open({ storms: [rain(16)] }).storm!;
    expect(far.title).toBe("Storm with rain near you within the hour, maybe soon");
    expect(open({ storms: [rain(30)] }).storm!.title).toMatch(/maybe soon$/);
    expect(open({ storms: [rain(31)] }).storm!.title).toBe("Storm with rain near you within the hour");
    expect(trackingRows([rain(24)], undefined, NORMAN, say)[0]).toMatchObject({ vague: true, time: "Within the hour, maybe soon" });
    expect(plain(`${far.title} ${far.detail}`)).not.toMatch(/\d+ min|:\d\d/);
    const [row] = trackingRows([rain(47)], undefined, NORMAN, say);
    expect(row).toMatchObject({ title: "Storm with rain", vague: true, time: "Within the hour" });
    expect(plain(open({ storms: [rain(47)] }, { ...say, t: es }).storm!.title)).toBe("Tormenta con lluvia cerca de ti en menos de una hora");
  });
  it("others keep their words and times", () => {
    for (const o of [{ maxHailIn: 1 }, { level: 3 as const, meso: 8 }, {}]) {
      const s = { ...rain(40), onlyRain: undefined, ...o };
      expect(plain(open({ storms: [s] }).storm!.title), JSON.stringify(o)).toMatch(/about 8:15 PM$/);
      expect(trackingRows([s], undefined, NORMAN, say)[0]).not.toHaveProperty("vague");
    }
  });
  it("is one without hail, rotation or a warning, at it or for the place", () => {
    const s = rain(30);
    const is = (o: object, warnings: WeatherAlert[] = [], known = true, told?: true) => onlyRainAt(NORMAN, warnings, NOW, () => known)({ ...s, onlyRain: told, ...o });
    expect(is({})).toBe(true);
    for (const o of [{ maxHailIn: 0.5 }, { level: 2 }, { level: 3 }, { tvs: "TVS" }, { turns: true }, { hailUnseen: true, maxDbz: 60 }]) expect(is(o), JSON.stringify(o)).toBe(false);
    expect(is({ hailUnseen: true, maxDbz: 52 })).toBe(true);
    expect(is({}, [alert("Severe Thunderstorm Warning")])).toBe(false);
    expect(is({}, [alert("Flood Warning")])).toBe(true);
    expect(is({}, [alert("Severe Thunderstorm Warning", { geometry: ELSEWHERE })])).toBe(true);
    // While the lists aren't known, only if our server, which asked for them, said so; and not in a warning that is.
    expect(is({}, [], false)).toBe(false);
    expect(is({}, [], false, true)).toBe(true);
    expect(is({}, [alert("Severe Thunderstorm Warning")], false, true)).toBe(false);
  });
});

describe("winter rain or snow on its way", () => {
  const echo = { ...core[0]!, level: 0 as const, maxHailIn: null, tvs: null, meso: null, onlyRain: true as const, echo: true as const };
  const said = (o: Partial<OpeningInput>, s = say) => {
    const w = officialNow(open({ storms: [echo], ...o }), NORMAN, s)!;
    return plain(`${w.now} ${w.more}`.trim());
  };

  it("leads without a word that a warning can come any minute, but says what's known of them", () => {
    expect(said({})).toBe("No warning is out for Norman right now.");
    expect(said({}, { ...say, t: es })).not.toMatch(/en cualquier momento/);
    expect(said({ country: undefined })).toBe("Follow official warnings.");
    expect(said({ storms: [{ ...echo, echo: undefined }] })).toBe("An official warning can come any minute. None is out for Norman right now.");
  });

  it("nor is it said of weak rain alone, which goes on leading where it rains; of anything more it is", () => {
    const weak = { ...echo, echo: undefined, maxDbz: 40 };
    const can = /^An official warning can come any minute\./;
    // Boston, December 29, 2026: 40 dBZ of steady rain, with a Flood Watch.
    expect(said({ storms: [weak], weak: true })).toBe("No warning is out for Norman right now.");
    expect(said({ storms: [weak], weak: true, local: [alert("Flood Watch")], wet: true })).toBe("No warning is out for Norman right now.");
    expect(open({ storms: [weak], weak: true, wet: true })).toMatchObject({ kind: "storm", storm: { storm: weak } });
    // Not without the word that all is weak, also what the list leaves out, nor where the page's own warnings make one of them more.
    expect(said({ storms: [weak] })).toMatch(can);
    for (const storms of [[{ ...weak, onlyRain: undefined }], [weak, ...core]]) expect(said({ storms, weak: true })).toMatch(can);
    expect([allWeak([weak]), allWeak([weak, { ...weak, maxDbz: 45 }]), allWeak([{ ...weak, maxDbz: null }]), allWeak([weak, ...core])]).toEqual([true, false, false, false]);
    for (const o of [{ stormHere: true }, { turning: rotating }, { local: [alert("Severe Thunderstorm Watch")] }] as const) expect(said({ storms: [weak], weak: true, ...o }), Object.keys(o)[0]).toMatch(can);
    // Nor while it isn't known that none is out, or with one to act on nearby.
    const beyond = (event: string, km: number) => {
      const south = NORMAN.lat - km / 111.2;
      return alert(event, { geometry: { type: "Polygon", coordinates: [[[NORMAN.lon - 0.2, south - 0.2], [NORMAN.lon + 0.2, south - 0.2], [NORMAN.lon + 0.2, south], [NORMAN.lon - 0.2, south], [NORMAN.lon - 0.2, south - 0.2]]] } });
    };
    const unsure = [
      { national: [beyond("Tornado Warning", 5)] }, { national: [beyond("Severe Thunderstorm Warning", 8)] }, { national: [beyond("Flash Flood Warning", 6)] },
      { partial: true }, { unread: 1 }, { old: true }, { checkedAt: NOW - FRESH_MS - 1 }, { country: undefined },
    ] as unknown as Partial<OpeningInput>[];
    for (const o of unsure) {
      expect(said({ storms: [weak], weak: true, ...o }), JSON.stringify(o).slice(0, 60)).toMatch(can);
      // Winter rain on its way was counted by itself.
      expect(said(o), JSON.stringify(o).slice(0, 60)).not.toMatch(can);
    }
    expect(said({ storms: [weak], weak: true, national: [beyond("Tornado Warning", 30)] })).toBe("No warning is out for Norman right now.");
    // Abroad nobody counted.
    expect(said({ storms: [weak], weak: true, covered: false })).toMatch(can);
  });

  it("doesn't lead where something falls already, and the page still isn't calm", () => {
    expect(open({ storms: [echo], wet: true })).toMatchObject({ kind: "quiet", calm: false, storm: null, official: null, noWarnings: { title: "No warnings for Norman" } });
    // Where it's dry, or nobody knows, it leads.
    for (const wet of [false, undefined]) expect(open({ storms: [echo], wet }), String(wet)).toMatchObject({ kind: "storm", calm: false, storm: { storm: echo } });
  });

  it("is as before beside a storm over the place, one that turns nearby or a watch for storms, which weren't counted", () => {
    const can = /^An official warning can come any minute\./;
    for (const o of [{ overhead: true, stormHere: true }, { turning: rotating }, { local: [alert("Tornado Watch")] }, { local: [alert("Severe Thunderstorm Watch")] }] as const) {
      expect(said(o), Object.keys(o)[0]).toMatch(can);
      expect(open({ storms: [echo], ...o, wet: true }).storm, Object.keys(o)[0]).toMatchObject({ storm: echo });
    }
    // One that is only near, or rain over the place, was counted: the page isn't calm, but the milder words stand.
    expect(said({ overhead: true })).toBe("No warning is out for Norman right now.");
    expect(open({ storms: [echo], overhead: true, wet: true })).toMatchObject({ storm: null, calm: false });
    // Another alert takes nothing back.
    expect(said({ local: [alert("Winter Weather Advisory")] })).toBe("No warning is out for Norman right now.");
  });

  it("takes nothing from any other storm", () => {
    for (const other of [core, rotating, [{ ...echo, echo: undefined }], [echo, ...core], [echo, ...rotating]]) expect(open({ storms: other, wet: true })).toEqual(open({ storms: other }));
    expect(open({ storms: [echo], passing, wet: true }).storm!.from).toBe("passing");
    // One in an official warning's path is that warning's.
    const coming = alert("Severe Thunderstorm Warning", { geometry: ELSEWHERE, motion: { time: new Date(NOW).toISOString(), headingDeg: 90, speedKt: 40, positions: [[NORMAN.lon - 0.3, NORMAN.lat]] } as WeatherAlert["motion"] });
    const warned = open({ storms: [echo], national: [coming], wet: true });
    expect(warned.storm!.from).toBe("warning");
    expect(officialNow(warned, NORMAN, say)!.now).toMatch(/^An official warning can come any minute\./);
  });
});

describe("with a warning to act on nearby, as for a county or a large town whose other end may be in it", () => {
  const beyond = (km: number) => {
    const south = NORMAN.lat + km / 111.2;
    return alert("Tornado Warning", { geometry: { type: "Polygon", coordinates: [[[NORMAN.lon - 0.2, south], [NORMAN.lon + 0.2, south], [NORMAN.lon + 0.2, south + 0.2], [NORMAN.lon - 0.2, south + 0.2], [NORMAN.lon - 0.2, south]]] } });
  };
  const title = (o: Partial<OpeningInput>, s?: Speaking) => open(o, s).noWarnings?.title;

  it('"no warnings" is said of the one point we check', () => {
    expect(title({ national: [beyond(7)] })).toBe("No warnings at the point we check for Norman");
    expect(title({ national: [beyond(7)], place: { ...NORMAN, name: "My location" } })).toBe("No warnings at the point we check for your place");
    expect(title({ national: [beyond(20)] })).toBe("No warnings for Norman");
    expect(title({ national: [{ ...beyond(7), event: "Flood Watch" }] })).toBe("No warnings for Norman");
    // Its list is too old for the rest of the page, but the line about it still stands.
    expect(title({ country: { at: NOW - 14 * 60_000, whole: true, all: [beyond(7)] } })).toBe("No warnings at the point we check for Norman");
  });

  it("beside a storm that leads too", () => {
    expect(officialNow(open({ national: [beyond(7)], storms: core }), NORMAN, say)).toEqual({ now: "An official warning can come any minute.", more: "Follow official warnings." });
  });
});

it("names a watch that a line has no room for, and only counts the others", () => {
  const t = translator("en");
  const [watch, wind, frost] = ["Winter Storm Watch", "Wind Advisory", "Frost Advisory"].map((event) => ({ event, tags: [] }));
  expect(moreWords([wind!, watch!], t)).toBe("Winter Storm Watch and 1 more");
  expect(moreWords([watch!], t)).toBe("Winter Storm Watch");
  expect(moreWords([wind!, frost!], t)).toBeNull();
  // Warnings among them: then only the count, or the watch would pass for the worst of it.
  expect(moreWords([{ event: "Flood Warning", tags: [] }, watch!, wind!], t)).toBeNull();
});
