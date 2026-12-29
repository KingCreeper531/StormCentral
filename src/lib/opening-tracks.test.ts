import { afterEach, describe, expect, it, vi } from "vitest";
import "./i18n/all";
import stories from "./alerting/warning-checks.json";
import { normalizeAlerts, type RawAlertFeature } from "./alerts";
import type { WeatherAlert } from "./api/types";
import { setTimePrefs } from "./clock";
import { translator } from "./i18n/core";
import { arrivingWords, trackingRows, type Speaking } from "./opening";
import { announceLonger } from "./calm-words";
import { canadaAdvice } from "./canada-advice";
import { announceNew, hasTrackedTime, mainTracks, MAX_TRACKS, saidByLead, sameMarks, seriousness, stormMarks, surelyMisses, trackLines, type Said } from "./opening-tracks";
import type { IncomingStorm, PassingStorm } from "./storm-eta";
import { slabLevel } from "./warning-advice";
import { UNIT_PRESETS } from "./weather/units";

vi.stubEnv("TZ", "America/Chicago");
afterEach(() => setTimePrefs({ clock: "auto", zone: "auto" }));

const NORMAN = { name: "Norman, OK", lat: 35.2226, lon: -97.4395 };
const NOW = Date.parse("2023-04-20T00:35:00Z");
const MIN = 60_000;
const say: Speaking = { t: translator("en"), units: { ...UNIT_PRESETS.imperial }, now: NOW, timeZone: "America/Chicago" };
const es: Speaking = { ...say, t: translator("es"), units: { ...UNIT_PRESETS.metric } };
const plain = (s: string) => s.replace(/[\u202f\u00a0]/g, " ").replace(/([ap])\.m\./g, "$1. m.");

/** West of Norman, moving east. */
const hail = (o: Partial<IncomingStorm> = {}): IncomingStorm => ({
  id: "a", etaMin: 13, arrivesAt: NOW + 13 * MIN, level: 2, distanceKm: 11, headingDeg: 90, speedKt: 27, maxHailIn: 1.5, maxDbz: 65, tvs: null, meso: null, radar: "KTLX", stormId: "A1",
  lat: 35.2226, lon: -97.56, ...o,
});
const pass = (o: Partial<PassingStorm> = {}): PassingStorm => ({
  id: "b", passesInMin: 25, passesAt: NOW + 25 * MIN, closestKm: 11.3, sideDeg: 180, level: 4, distanceKm: 30, headingDeg: 60, speedKt: 30, maxHailIn: null, maxDbz: 60, tvs: "TVS", meso: 10, radar: "KTLX", stormId: "B1",
  lat: 35.0, lon: -97.7, ...o,
} as PassingStorm);
const lines = (storms: IncomingStorm[], passing: PassingStorm[] = [], s = say) => trackLines(trackingRows(storms, passing, NORMAN, s), NORMAN, s, () => true);

describe("trackLines", () => {
  it("gives the list, the narrow list and the map the same storm in the same words", () => {
    const [a, b] = lines([hail()], [pass()]);
    expect(a).toMatchObject({ id: "arriving-a", kind: "hail", title: "Heaviest rain and hail", tag: "Rain, hail" });
    expect(a!.label[0]).toBe("Heaviest rain and hail,");
    expect(plain(a!.label[1]!)).toMatch(/^\d+ mi west now$/);
    expect(b).toMatchObject({ id: "passing-b", kind: "rotation", tag: "Rotating storm" });
    expect(b!.label.map(plain)).toEqual(["Rotating storm may pass", "7 mi south of Norman"]);
    expect(plain(a!.time)).toBe("7:48 PM");
  });

  it("only talks of hail when there is some worth naming, and of rotation when it's coming here", () => {
    expect(lines([hail({ maxHailIn: 0.25 })])[0]).toMatchObject({ kind: "rain", tag: "Rain" });
    expect(lines([hail({ maxHailIn: null })])[0]).toMatchObject({ kind: "rain", tag: "Rain" });
    expect(lines([hail({ level: 4, tvs: "TVS" })])[0]).toMatchObject({ kind: "rotation", tag: "Rotating storm" });
  });

  it("doesn't speak of a tornado warning as still to come under the one that's in effect for the place", () => {
    const at = (covered: boolean) => trackLines(trackingRows([hail({ level: 4, tvs: "TVS" })], [pass()], NORMAN, say), NORMAN, say, () => false, covered);
    for (const l of at(false)) expect(l.plain.act).toBe("If a tornado warning covers you, take cover at once.");
    for (const l of at(true)) expect(l.plain).toMatchObject({ act: null, risk: "The radar sees it spinning." });
  });

  it("is translated", () => {
    const [a, b] = lines([hail()], [pass()], es);
    for (const l of [a!, b!]) for (const s of [l.title, l.tag, ...l.label]) expect(s).not.toMatch(/rain|hail|Rotation|\bmi\b|south|west/);
    expect(plain(b!.plain.rest)).toMatch(/a cerca de 11 km al sur/i);
  });
});

describe("mainTracks", () => {
  it("keeps rotating storms, then the soonest, in order of time", () => {
    const many = lines([hail(), hail({ id: "c", arrivesAt: NOW + 20 * MIN }), hail({ id: "d", arrivesAt: NOW + 22 * MIN }), hail({ id: "e", arrivesAt: NOW + 30 * MIN })], [pass({ passesAt: NOW + 50 * MIN })]);
    expect(many).toHaveLength(5);
    expect(mainTracks(many).map((l) => l.id)).toEqual(["arriving-a", "arriving-c", "passing-b"]);
    expect(mainTracks(many)).toHaveLength(MAX_TRACKS);
    expect(mainTracks(many, 2).map((l) => l.id)).toEqual(["arriving-a", "passing-b"]);
    expect(mainTracks(many.slice(0, 2)).map((l) => l.id)).toEqual(["arriving-a", "arriving-c"]);
  });
  it("never leaves out the next storm to come for later rotating ones", () => {
    const some = lines([hail({ arrivesAt: NOW + 9 * MIN }), hail({ id: "r", level: 4, arrivesAt: NOW + 21 * MIN })], [pass({ passesAt: NOW + 44 * MIN })]);
    expect(mainTracks(some, 2).map((l) => l.id)).toEqual(["arriving-a", "arriving-r"]);
    expect(mainTracks(some, 1).map((l) => l.id)).toEqual(["arriving-r"]);
  });
});

describe("one storm, one time", () => {
  const box = (west: number, east: number, south = 35.1, north = 35.3) => ({ type: "Polygon" as const, coordinates: [[[west, south], [east, south], [east, north], [west, north], [west, south]]] });
  const here = { id: "w", geometry: box(-97.8, -97.3) };
  const elsewhere = { id: "x", geometry: box(-99, -98.5) };
  const tracked = (a: typeof here, ls = lines([hail()]), lead: typeof here | null = null) => hasTrackedTime(a, ls, lead, NORMAN, NOW);

  it("knows the warning whose storm has a time in the list", () => {
    expect(tracked(here)).toBe(true);
    expect(tracked(elsewhere)).toBe(false);
    // The storm that arrives is the leading warning's, even when it's just off its drawn area.
    expect(tracked(elsewhere, undefined, elsewhere)).toBe(true);
    expect(tracked(here, [], here)).toBe(false);
  });

  it("goes by where the storm is now, not at the scan", () => {
    const ahead = { id: "y", geometry: box(-97.5, -97.4) };
    expect(tracked(ahead)).toBe(false);
    expect(hasTrackedTime(ahead, lines([hail()]), null, NORMAN, NOW + 10 * MIN)).toBe(true);
  });

  it("counts a storm that passes only inside its own warning", () => {
    const by = lines([], [pass()]);
    expect(tracked(here, by, here)).toBe(false);
    expect(tracked({ id: "z", geometry: box(-98, -97.5, 34.8, 35.05) }, by)).toBe(true);
  });

  it("leaves the list out only when its single storm leads the page", () => {
    const storm = hail();
    const lead = { kind: "storm" as const, storm: arrivingWords(storm, NORMAN, say) };
    expect(saidByLead(lead, lines([storm]))).toBe(true);
    expect(saidByLead(lead, lines([storm, hail({ id: "c", arrivesAt: NOW + 20 * MIN })]))).toBe(false);
    expect(saidByLead({ ...lead, kind: "red" }, lines([storm]))).toBe(false);
  });
});

describe("the marks on the map", () => {
  const at = (now: number, storms = [hail()], s = say) => stormMarks(lines(storms, [], { ...s, now }), NORMAN, now);

  it("carry the list's time and words", () => {
    const l = lines([hail()]);
    const [m] = stormMarks(l, NORMAN, NOW);
    expect(m).toMatchObject({ id: l[0]!.id, kind: l[0]!.kind, time: l[0]!.time, lines: l[0]!.label, short: l[0]!.tag, scan: { lat: 35.2226, lon: -97.56 }, headingDeg: 90, speedKt: 27, at: l[0]!.at });
  });

  it("are the same while nothing one can see changes, so the clock alone doesn't draw the map again", () => {
    expect(sameMarks(at(NOW), at(NOW))).toBe(true);
    const slow = [hail({ speedKt: 5 })];
    expect(sameMarks(at(NOW, slow), at(NOW + MIN, slow))).toBe(true);
    expect(sameMarks(at(NOW), at(NOW + 5 * MIN))).toBe(false);
    expect(sameMarks(at(NOW), at(NOW, [hail({ arrivesAt: NOW + 15 * MIN })]))).toBe(false);
    expect(sameMarks(at(NOW), at(NOW, [hail()], es))).toBe(false);
    expect(sameMarks(at(NOW), [])).toBe(false);
  });

  it("know which storm of the radar's they're for, and what it found in it", () => {
    const [m] = at(NOW, [hail({ id: "TLX-A1", level: 4, tvs: "TVS" })]);
    expect(m).toMatchObject({ cell: "TLX-A1", tvs: "TVS", kind: "rotation" });
    // One that's found in the next scan is drawn at once.
    expect(sameMarks(at(NOW, [hail({ level: 4, meso: 9 })]), at(NOW, [hail({ level: 4, meso: 9, tvs: "TVS" })]))).toBe(false);
  });
});

describe("announceNew", () => {
  const AROUND = { type: "Polygon" as const, coordinates: [[[-97.72, 34.98], [-97.8, 35.16], [-97.67, 35.24], [-97.32, 35.37], [-97.19, 35.08], [-97.72, 34.98]]] };
  const alert = (id: string, event: string, o: Partial<WeatherAlert> = {}): WeatherAlert => ({
    id, event, headline: null, severity: "Extreme", urgency: "Immediate", certainty: "Observed", sent: new Date(NOW).toISOString(), effective: new Date(NOW).toISOString(),
    expires: new Date(NOW + 25 * MIN).toISOString(), ends: new Date(NOW + 25 * MIN).toISOString(), areaDesc: "", sender: "NWS Norman OK", description: "", instruction: null, hazards: {}, tags: [], color: "#f00", rank: 100, motion: null, geometry: AROUND, ...o,
  });

  it("says Canada's thunderstorm warning again when its yellow turns orange, and then red, but not when it goes back", () => {
    const said: Said = { ends: {}, levels: {} };
    const is = (severity: string) => announceNew([alert("eccc-on-1", "Severe Thunderstorm Warning", { source: "eccc", category: "warning", severity, advice: canadaAdvice("Severe Thunderstorm Warning", "warning", severity) })], said, NORMAN, say);
    expect(is("Moderate")).toMatch(/Go indoors if a thunderstorm comes near/);
    expect(is("Moderate")).toBeNull();
    expect(is("Severe")).toMatch(/Move indoors now/);
    expect(is("Severe")).toBeNull();
    expect(is("Moderate")).toBeNull();
    expect(is("Extreme")).toMatch(/Take cover now/);
  });
  it("a tornado warning of Canada's, red here by any color, is graver in orange and gravest in red", () => {
    const of = (severity: string) => seriousness(alert("eccc-on-2", "Tornado Warning", { source: "eccc", category: "warning", severity }));
    expect(of("Moderate")).toBeLessThan(of("Severe"));
    expect(of("Severe")).toBeLessThan(of("Extreme"));
  });

  it("says once, for each later end, that a warning lasts longer, in both languages", () => {
    const until = (min: number) => ({ expires: new Date(NOW + min * MIN).toISOString(), ends: new Date(NOW + min * MIN).toISOString() });
    const said: Said = { ends: {}, levels: {} };
    const both = (a: WeatherAlert, s = say) => [announceNew([a], said, NORMAN, s), announceLonger([a], said, NORMAN, s)].map((x) => x && plain(x));
    expect(both(alert("1", "Tornado Warning"))).toEqual([expect.stringMatching(/until 8:00 PM/), null]);
    expect(both(alert("2", "Tornado Warning", { references: ["1"], ...until(40) }))).toEqual([null, "Tornado Warning now until 8:15 PM."]);
    expect(both(alert("2", "Tornado Warning", { references: ["1"], ...until(40) }))).toEqual([null, null]);
    // Its next update names only the last message. A shorter end isn't said, nor the same one again.
    expect(both(alert("3", "Tornado Warning", { references: ["2"], ...until(30) }))).toEqual([null, null]);
    expect(both(alert("4", "Tornado Warning", { references: ["3"], ...until(40) }))).toEqual([null, null]);
    expect(both(alert("5", "Tornado Warning", { references: ["4"], ...until(55) }), { ...say, t: translator("es") })[1]).toMatch(/^Aviso de tornado: ahora hasta .*8:30/);
    // Worse and longer: the alarm says the new end, and that's enough.
    expect(both(alert("6", "Tornado Warning", { references: ["5"], tags: ["TORNADO EMERGENCY"], ...until(70) }))).toEqual([expect.stringMatching(/Emergency until 8:45 PM/), null]);
    expect(announceLonger([alert("9", "Tornado Warning", until(90))], said, NORMAN, say)).toBeNull();
  });

  it("says a new warning once: name, end, what to do and where", () => {
    const said: Said = { ends: {}, levels: {} };
    const a = alert("1", "Tornado Warning");
    expect(plain(announceNew([a], said, NORMAN, say)!)).toMatch(/^Tornado Warning until 8:00 PM\. Take cover now\. Norman is inside/);
    expect(announceNew([a], said, NORMAN, { ...say, now: NOW + MIN })).toBeNull();
    // An update of the same warning has an id of its own.
    expect(announceNew([alert("2", "Tornado Warning", { references: ["1"] })], said, NORMAN, say)).toBeNull();
    expect(announceNew([alert("3", "Tornado Warning", { references: ["1", "2"] })], said, NORMAN, say)).toBeNull();
  });

  it("says no time of the device's before the place's zone is known, and the end once it is", () => {
    const said: Said = { ends: {}, levels: {} };
    const a = alert("1", "Tornado Warning", { source: "eccc" });
    const unknown = { ...say, timeZone: null };
    expect(announceNew([a], said, NORMAN, unknown)).toMatch(/^Tornado Warning\. Take cover now\. Norman is inside/);
    expect(announceLonger([a], said, NORMAN, unknown)).toBeNull();
    expect(announceNew([a], said, NORMAN, say)).toBeNull();
    expect(plain(announceLonger([a], said, NORMAN, say)!)).toBe("Tornado Warning red, until 8:00 PM.");
    expect(announceLonger([a], said, NORMAN, say)).toBeNull();
    // Somebody who chose the device's zone hears it at once.
    setTimePrefs({ clock: "auto", zone: "device" });
    expect(plain(announceNew([alert("2", "Tornado Warning")], { ends: {}, levels: {} }, NORMAN, unknown)!)).toMatch(/^Tornado Warning until 8:00 PM\./);
  });

  it("says once, and never again each minute, one whose end can't be read", () => {
    const said: Said = { ends: {}, levels: {} };
    const a = alert("1", "Tornado Warning", { source: "eccc", ends: null, expires: "" });
    expect(announceNew([a], said, NORMAN, say)).toMatch(/^Tornado Warning red\. Take cover now/);
    for (const min of [1, 2, 10, 60]) for (const say2 of [announceNew, announceLonger]) expect(say2([a], said, NORMAN, { ...say, now: NOW + min * MIN })).toBeNull();
  });

  it("speaks up again when it became worse, or for another warning", () => {
    const said: Said = { ends: {}, levels: {} };
    announceNew([alert("1", "Tornado Warning")], said, NORMAN, say);
    expect(announceNew([alert("2", "Tornado Warning", { references: ["1"], tags: ["TORNADO EMERGENCY"] })], said, NORMAN, say)).toMatch(/Tornado Emergency/i);
    expect(announceNew([alert("9", "Severe Thunderstorm Warning")], said, NORMAN, say)).toMatch(/Severe Thunderstorm Warning/);
  });

  it("gives one joint instruction for a tornado and a flash flood at once, never two that contradict", () => {
    const said: Said = { ends: {}, levels: {} };
    const tor = alert("t", "Tornado Warning", { tags: ["OBSERVED"] }), flood = alert("f", "Flash Flood Warning", { tags: ["FLASH FLOOD EMERGENCY"] });
    const text = announceNew([tor, flood], said, NORMAN, say)!;
    expect(text).toMatch(/Take cover now\..*Flash Flood Emergency until.*Shelter in an inside room on the lowest floor that stays dry, not in a basement that can flood\.$/);
    expect(text).not.toMatch(/higher ground/);
    expect(announceNew([tor, flood], said, NORMAN, say)).toBeNull();
    // The flood warning comes later: said with what to do about both.
    const later: Said = { ends: {}, levels: {} };
    announceNew([tor], later, NORMAN, say);
    expect(announceNew([tor, flood], later, NORMAN, say)).toMatch(/^Flash Flood Emergency.*stays dry/);
  });

  type Story = { name: string; messages: Record<string, RawAlertFeature["properties"]>; checks: { at: string; places: { home?: string[] }; tells: { home?: string[] } }[] };

  it("goes by the same rules as the notifications (alerting/told.ts)", () => {
    let spoken = 0;
    for (const { name, messages, checks } of stories.real as unknown as Story[]) {
      const said: Said = { ends: {}, levels: {} };
      for (const { at, places, tells } of checks) {
        for (const now of [Date.parse(at), Date.parse(at) + MIN]) {
          const here = normalizeAlerts((places.home ?? []).map((m) => ({ geometry: null, properties: messages[m]! })), now);
          // Only the ones to act on right away are said: not a winter storm warning.
          const news = now === Date.parse(at) && !!tells.home && here.some(slabLevel);
          expect(announceNew(here, said, NORMAN, { ...say, now }) != null, `${name}, ${at}`).toBe(news);
          spoken += +news;
        }
      }
    }
    expect(spoken).toBeGreaterThan(3);
  });

  it("isn't said again when it's lowered", () => {
    const said: Said = { ends: {}, levels: {} };
    announceNew([alert("1", "Severe Thunderstorm Warning", { tags: ["DESTRUCTIVE"] })], said, NORMAN, say);
    expect(announceNew([alert("2", "Severe Thunderstorm Warning", { references: ["1"] })], said, NORMAN, say)).toBeNull();
  });

  it("leaves watches and advisories alone", () => {
    expect(announceNew([alert("1", "Tornado Watch"), alert("2", "Wind Advisory")], { ends: {}, levels: {} }, NORMAN, say)).toBeNull();
  });
});

describe("what a storm means, in plain words", () => {
  const plain1 = (l: ReturnType<typeof lines>[number]) => `${l.plain.head} | ${plain(l.plain.rest)}`;
  it("says what comes, and when", () => {
    expect(plain1(lines([hail()])[0]!)).toBe("Heavy rain and hail here | About 7:48 PM.");
    expect(plain1(lines([hail({ maxHailIn: null })])[0]!)).toBe("Heavy rain here | About 7:48 PM.");
    expect(plain1(lines([hail({ level: 4, tvs: "TVS" })])[0]!)).toBe("Rotating storm heading here | About 7:48 PM. The radar sees it spinning. Most storms like it don't make a tornado.");
  });
  it("speaks of a tornado only where the radar shows rotation, and never says there is one", () => {
    for (const level of [0, 1, 2] as const) expect(JSON.stringify(lines([hail({ level })]).map((l) => l.plain))).not.toMatch(/tornado|rotat/i);
    for (const l of [...lines([hail({ level: 3, meso: 8 })]), ...lines([], [pass()])]) expect(JSON.stringify(l.plain)).toMatch(/spinning\. Most storms like it don't make a tornado/);
  });
  it("says it passes by only when the miss is larger than the track can be off", () => {
    const at = (min: number, closestKm: number) => lines([], [pass({ passesInMin: min, passesAt: NOW + min * MIN, closestKm })])[0]!;
    // 9 miles off in 20 minutes, when a track may be off by 10 km; in 40 minutes it may be off by 20.
    expect(plain1(at(20, 14.5))).toBe("Rotating storm passes by | 9 mi south. The radar sees it spinning. Most storms like it don't make a tornado.");
    expect(plain1(at(40, 14.5))).toBe("Rotating storm may pass close by | About 9 mi south. The radar sees it spinning. Most storms like it don't make a tornado.");
    expect(surelyMisses(10, 20)).toBe(false);
    expect(surelyMisses(10.1, 20)).toBe(true);
  });
  it("says it in Spanish, with one full stop", () => {
    expect(lines([hail({ level: 4 })], [pass({ passesInMin: 5, passesAt: NOW + 5 * MIN })], es).map(plain1)).toEqual([
      "Tormenta con rotación pasa cerca | A 11 km al sur. El radar ve vientos que giran dentro de la tormenta. La mayoría de las tormentas así no producen un tornado.",
      "Tormenta con rotación viene hacia aquí | Hacia las 7:48 p. m. El radar ve vientos que giran dentro de la tormenta. La mayoría de las tormentas así no producen un tornado.",
    ]);
  });
});
