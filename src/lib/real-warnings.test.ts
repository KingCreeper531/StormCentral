import { describe, expect, it } from "vitest";
import { alertCategory, HAZARD_COLORS } from "./alerts";
import type { WeatherAlert } from "./api/types";
import { barsFor, cautions, checkReal, countsAsReal, heard, isSameWarning, moreSerious, placeKey, realOnes, standing, standsBeside, uncheckedPlaces, wholePlaces, GO_ON_MS, START_MS, WAIT_MS, type Answer, type CheckedPlace } from "./real-warnings";
import { slabLevel } from "./warning-advice";

const alert = (event: string, over: Partial<WeatherAlert> = {}): WeatherAlert => ({
  id: event, event, headline: null, severity: "Severe", urgency: "Immediate", certainty: "Observed", sent: "2026-05-01T20:00:00Z", effective: "2026-05-01T20:00:00Z",
  expires: "2026-05-01T20:45:00Z", ends: null, areaDesc: "", sender: "NWS Norman OK", description: "", instruction: null, hazards: {}, tags: [], color: "#f00", rank: 90, motion: null, geometry: null,
  source: "nws", category: alertCategory(event), ...over,
});
const home: CheckedPlace = { name: "Norman, Oklahoma", lat: 35.22, lon: -97.44, selected: true };
const mom: CheckedPlace = { name: "Moore, Oklahoma", lat: 35.34, lon: -97.49, selected: false };
const T = 1_800_000_000_000;
const at = (own: number, even = own - T) => ({ own, even });
const answer = (alerts: WeatherAlert[], when = at(T), more: object = {}): Answer => ({ data: { alerts, updated: "", listChanged: "2026-05-01T20:00:00Z", ...more }, at: when });
const check = (list: [CheckedPlace, Answer | undefined][], now = at(T), maxAge = START_MS, askingSince: ReturnType<typeof at> | null = null) =>
  checkReal(list.map(([place, a]) => ({ place, answer: a })), { now, maxAge, askingSince });

describe("which real warning is shown", () => {
  const wind = alert("High Wind Warning", { rank: 60 });
  const tornado = alert("Tornado Warning", { rank: 100 });
  it("is the most serious one, also when it's for a saved place", () => {
    expect(check([[home, answer([wind])], [mom, answer([tornado])]])).toMatchObject({ kind: "real", alert: { event: "Tornado Warning" }, place: { name: mom.name } });
  });
  it("knows which lists are whole: only then is a warning that isn't in them over", () => {
    const now = { now: at(T + 30_000), maxAge: GO_ON_MS };
    const whole = (a: Answer | undefined) => wholePlaces([{ place: home, answer: a }], now);
    expect(whole(answer([wind]))).toEqual([placeKey(home)]);
    expect(whole(heard(undefined, { alerts: [wind], updated: "", partial: true }, at(T)))).toEqual([]);
    // Also right after a whole one, whose age still counts for the rest.
    expect(whole(heard(answer([tornado]), { alerts: [wind], updated: "", partial: true }, at(T + 30_000)))).toEqual([]);
    for (const a of [undefined, answer([], at(T - GO_ON_MS)), answer([], at(T), { covered: false }), answer([], at(T), { listChanged: undefined })]) expect(whole(a)).toEqual([]);
    expect(moreSerious(wind, tornado)).toBeLessThan(0);
    expect(moreSerious(tornado, tornado)).toBe(0);
  });
});

describe("what stays on the page after a real warning's screen was closed", () => {
  const tornado = alert("Tornado Warning", { id: "here", rank: 100 });
  const another = alert("Tornado Warning", { id: "there", rank: 100 });
  const orange = alert("Severe Thunderstorm Warning", { id: "orange", rank: 80 });
  const said = (list: [CheckedPlace, WeatherAlert[]][], told: string | null) => {
    const ones = realOnes(list.map(([place, alerts]) => ({ place, answer: answer(alerts) })));
    return barsFor(ones[0]!, ones, told).map((w) => `${w.alert.id}: ${w.place.name}`);
  };
  it("only a saved place is warned: it's said here, the page's red bar doesn't know it", () => expect(said([[home, []], [mom, [another]]], null)).toEqual([`there: ${mom.name}`]));
  it("the selected place's isn't said twice", () => {
    expect(said([[home, [tornado]], [mom, []]], "here")).toEqual([]);
    expect(said([[home, [tornado]], [mom, [tornado]]], "here")).toEqual([]);
    expect(said([[home, [orange]], [mom, [orange]]], null)).toEqual([`orange: ${home.name}`]);
  });
  it("both are warned: the saved place's stays", () => expect(said([[home, [tornado]], [mom, [another, orange]]], "here")).toEqual([`there: ${mom.name}`]));
  it("an orange one here and a red one at a saved place: both, the red one first", () => expect(said([[home, [orange]], [mom, [another]]], null)).toEqual([`there: ${mom.name}`, `orange: ${home.name}`]));
  it("the selected place's is said when the page's bar hasn't got it", () => {
    for (const told of [null, "true", "older"]) expect(said([[home, [tornado]], [mom, []]], told)).toEqual([`here: ${home.name}`]);
  });
});

describe("what counts as a real warning", () => {
  it.each(["Tornado Warning", "Severe Thunderstorm Warning", "Flash Flood Warning", "Extreme Wind Warning", "Tsunami Warning", "Hurricane Warning", "Storm Surge Warning", "Snow Squall Warning", "Dust Storm Warning", "Special Marine Warning", "Civil Danger Warning", "Evacuation Immediate", "Local Area Emergency", "Tornado Watch", "Severe Thunderstorm Watch"])("%s", (event) =>
    expect(countsAsReal(alert(event))).toBe(true),
  );
  it.each(["Tropical Storm Warning", "High Wind Warning", "Volcano Warning", "Avalanche Warning", "Some New Kind Of Warning"])("in doubt, too: %s", (event) => expect(countsAsReal(alert(event))).toBe(true));
  it.each(["Flood Warning", "Coastal Flood Warning", "Winter Storm Warning", "Blizzard Warning", "Red Flag Warning", "Extreme Heat Warning", "Excessive Heat Warning", "Gale Warning", "Freeze Warning"])("not one that runs for days, which stands beside it: %s", (event) => {
    expect(countsAsReal(alert(event))).toBe(false);
    expect(standsBeside(alert(event))).toBe(true);
  });
  it("whatever the app shows as one to act on now, by any name: a flood that is an emergency", () => {
    const worse = alert("Flood Warning", { tags: ["FLASH FLOOD EMERGENCY"] });
    expect([countsAsReal(worse), standsBeside(worse)]).toEqual([true, false]);
  });
  it("never leaves a warning out: each either counts or stands beside", () => {
    for (const event of Object.keys(HAZARD_COLORS).filter((e) => /Warning$|Emergency$/.test(e))) {
      expect(Number(countsAsReal(alert(event))) + Number(standsBeside(alert(event))), event).toBe(1);
      if (slabLevel(alert(event))) expect(countsAsReal(alert(event)), event).toBe(true);
    }
  });
  it("an emergency that is sent as a statement", () => expect(countsAsReal(alert("Severe Weather Statement", { tags: ["TORNADO EMERGENCY"] }))).toBe(true));
  it.each(["Heat Advisory", "Flood Watch", "Special Weather Statement", "Rip Current Statement", "Practice/Demo Warning", "Required Weekly Test"])("not: %s", (event) => expect(countsAsReal(alert(event))).toBe(false));
  it("not: the weather service's own test of one", () => expect(countsAsReal(alert("Tornado Warning", { headline: "THIS IS A TEST. Tornado Warning issued..." }))).toBe(false));
});

describe("whether something may run beside the real warnings", () => {
  it("may with a fresh list that has none", () => expect(check([[home, answer([])]]).kind).toBe("clear"));

  it("may not with a warning for the selected place, nor for a saved one", () => {
    expect(check([[home, answer([alert("Tornado Warning")])], [mom, answer([])]])).toMatchObject({ kind: "real", place: { name: "Norman, Oklahoma" } });
    expect(check([[home, answer([])], [mom, answer([alert("Tornado Warning")])]])).toMatchObject({ kind: "real", place: { name: "Moore, Oklahoma" } });
  });

  it("shows the selected place's before a saved one's, and the most serious first", () => {
    const flood = alert("Severe Thunderstorm Warning", { rank: 65 });
    expect(check([[mom, answer([alert("Tornado Warning")])], [home, answer([flood, alert("Tornado Warning", { id: "x" })])]])).toMatchObject({ place: { selected: true }, alert: { id: "x" } });
  });

  it("may beside a river flood, and names it with its place", () => {
    const list = [{ place: mom, answer: answer([alert("Red Flag Warning")]) }, { place: home, answer: answer([alert("Flood Warning")]) }];
    expect(check(list.map((x) => [x.place, x.answer])).kind).toBe("clear");
    expect(standing(list).map((w) => `${w.alert.event}, ${w.place.name}`)).toEqual(["Flood Warning, Norman, Oklahoma", "Red Flag Warning, Moore, Oklahoma"]);
  });

  it("takes the most serious wherever it is, by what the app calls urgent and not by rank alone", () => {
    const wind = alert("High Wind Warning", { rank: 99 });
    expect(check([[home, answer([wind])], [mom, answer([alert("Tornado Warning")])]])).toMatchObject({ alert: { event: "Tornado Warning" }, place: { name: "Moore, Oklahoma" } });
    // The same one in both: the place on the screen.
    expect(check([[mom, answer([alert("Tornado Warning")])], [home, answer([alert("Tornado Warning")])]])).toMatchObject({ place: { selected: true } });
  });

  it("knows a newer message of the same warning from another warning", () => {
    const first = { alert: alert("Tornado Warning", { id: "1" }), place: home };
    expect(isSameWarning(first, { alert: alert("Tornado Warning", { id: "2", references: ["1"] }), place: home })).toBe(true);
    expect(isSameWarning(first, { alert: alert("Tornado Warning", { id: "3" }), place: home })).toBe(false);
    // A few miles on, in the same warning: the screen stays as it is.
    expect(isSameWarning(first, { ...first, place: mom })).toBe(true);
  });

  it("knows in which long warnings nobody goes to a basement or out for an exercise, at the place itself", () => {
    const at = (event: string, place = home) => cautions([{ alert: alert(event), place }]);
    expect(at("Flood Warning")).toEqual({ flood: true, outside: true });
    expect(at("Coastal Flood Warning")).toEqual({ flood: true, outside: true });
    for (const event of ["Blizzard Warning", "Winter Storm Warning", "Ice Storm Warning", "Extreme Cold Warning", "Wind Chill Warning", "Extreme Heat Warning", "Hurricane Force Wind Warning", "Gale Warning"]) expect(at(event), event).toEqual({ flood: false, outside: true });
    expect(at("Red Flag Warning")).toEqual({ flood: false, outside: false });
    expect(at("Flood Warning", mom)).toEqual({ flood: false, outside: false });
  });

  it("names the saved places nobody checks", () => {
    expect(uncheckedPlaces([{ place: home, answer: answer([], at(T), { covered: false }) }, { place: mom, answer: answer([], at(T), { covered: false }) }])).toEqual(["Moore, Oklahoma"]);
  });

  it("knows a warning at once, while other places are still being asked for", () => {
    expect(check([[home, undefined], [mom, answer([alert("Tornado Warning")])]], at(T), START_MS, at(T)).kind).toBe("real");
  });

  it("may not while nothing is known: offline from the start, or one place without an answer", () => {
    expect(check([[home, undefined]]).kind).toBe("unknown");
    expect(check([[home, answer([])], [mom, undefined]]).kind).toBe("unknown");
    expect(check([]).kind).toBe("unknown");
  });

  it("waits a moment for the answer, and no longer", () => {
    expect(check([[home, undefined]], at(T), START_MS, at(T - WAIT_MS + 1)).kind).toBe("asking");
    expect(check([[home, undefined]], at(T), START_MS, at(T - WAIT_MS)).kind).toBe("unknown");
  });

  it("may not start on a list that is a moment too old, but may go on for a few minutes without a connection", () => {
    const got: [CheckedPlace, Answer][] = [[home, answer([])]];
    expect(check(got, at(T + START_MS)).kind).toBe("clear");
    expect(check(got, at(T + START_MS + 1)).kind).toBe("unknown");
    expect(check(got, at(T + GO_ON_MS), GO_ON_MS).kind).toBe("clear");
    expect(check(got, at(T + GO_ON_MS + 1), GO_ON_MS).kind).toBe("unknown");
  });

  it("counts how old the list was already when our server gave it out", () => {
    expect(check([[home, answer([], at(T), { old: 60 })]]).kind).toBe("clear");
    expect(check([[home, answer([], at(T), { old: 180 })]]).kind).toBe("unknown");
    expect(check([[home, answer([], at(T), { old: 180 })]], at(T + 3 * 60_000), GO_ON_MS).kind).toBe("unknown");
  });

  it("takes a part of a list for what's in it, never for an all-clear", () => {
    const part = (alerts: WeatherAlert[]) => ({ alerts, updated: "", partial: true as const });
    // From the start: a tornado watch could be missing.
    expect(check([[home, heard(undefined, part([]), at(T))]]).kind).toBe("unknown");
    expect(check([[home, heard(undefined, part([alert("Tornado Warning")]), at(T))]]).kind).toBe("real");
    // The archive never says that there are none.
    expect(check([[home, heard(undefined, { alerts: [], updated: "", from: "iem" }, at(T))]]).kind).toBe("unknown");
    // After a whole one, that one's age counts on.
    const later = heard(answer([]), part([]), at(T + 60_000));
    expect(check([[home, later]], at(T + 4 * 60_000), GO_ON_MS).kind).toBe("clear");
    expect(check([[home, later]], at(T + GO_ON_MS + 1), GO_ON_MS).kind).toBe("unknown");
  });

  it("isn't fooled by a clock that is wrong or is set", () => {
    // Hours fast: by it, the warning ended long ago. It's in the list, so it counts.
    expect(check([[home, answer([alert("Tornado Warning")], at(T + 5 * 3_600_000, 0))]], at(T + 5 * 3_600_000, 1000)).kind).toBe("real");
    // Set back while the list got old: the even clock knows.
    expect(check([[home, answer([], at(T, 0))]], at(T - 3_600_000, 10 * 60_000), GO_ON_MS).kind).toBe("unknown");
    // The phone slept, and its even clock with it: the device's knows.
    expect(check([[home, answer([], at(T, 0))]], at(T + 10 * 60_000, 1000), GO_ON_MS).kind).toBe("unknown");
  });

  it("says when the weather service doesn't cover the place on the screen", () => {
    expect(check([[home, answer([], at(T), { covered: false })]]).kind).toBe("abroad");
    // A saved place abroad is no reason: notifications don't come for it either.
    expect(check([[home, answer([])], [mom, answer([], at(T), { covered: false })]]).kind).toBe("clear");
  });
});
