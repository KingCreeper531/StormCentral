import { describe, expect, it } from "vitest";
import type { WeatherAlert } from "./api/types";
import type { StormCell } from "./feeds/storm-cells";
import { destination } from "./geo";
import { translator } from "./i18n/core";
import { openingState, trackingRows, type Speaking } from "./opening";
import { mainTracks, ownLines, saidByLead, stormMarks, trackLines } from "./opening-tracks";
import { stormWarned, withCanada, type StormWarned } from "./rotation-rule";
import { pageStorm } from "./radar/reading-storm";
import { incomingStorms, passingStorms, turningStorms } from "./storm-eta";
import { UNIT_PRESETS } from "./weather/units";

const NOW = Date.parse("2026-12-24T20:06:00Z");
const PROVIDENCE = { name: "Providence, RI", lat: 41.824, lon: -71.413 };
/** What led the whole page there on 24 December 2026: 34 dBZ, 2,300 ft high, "moving" at 107 mph, above a Flood Warning and a High Wind Warning. */
const SPECK = { id: "BOX-X1", radar: "BOX", stormId: "X1", time: "2026-12-24T20:00:00Z", ...destination(PROVIDENCE, 225, 23), tvs: null, meso: 6, maxHailIn: 0, severeHailProb: 0, hailProb: 0, vil: 1, maxDbz: 34, topKft: 2.3, motion: { fromDeg: 225, speedKt: 93 } } as StormCell;
const NONE: StormWarned = { inside: () => false, clear: () => true };
const box = (at: { lat: number; lon: number }, d: number) => ({ type: "Polygon" as const, coordinates: [[[-d, -d], [d, -d], [d, d], [-d, d], [-d, -d]].map(([x, y]) => [at.lon + x!, at.lat + y!])] });
const alert = (event: string, geometry: WeatherAlert["geometry"], more: Partial<WeatherAlert> = {}) =>
  ({ id: event, event, headline: null, severity: "Severe", urgency: "Expected", certainty: "Likely", sent: "2026-12-24T18:00:00Z", effective: "2026-12-24T18:00:00Z", onset: "2026-12-24T18:00:00Z", expires: "2026-12-25T02:00:00Z", ends: "2026-12-25T02:00:00Z", areaDesc: "", sender: "NWS", description: "", instruction: null, hazards: {}, tags: [], color: "#0f0", rank: 60, motion: null, geometry, source: "nws", ...more }) as WeatherAlert;
const say: Speaking = { t: translator("en"), units: { ...UNIT_PRESETS.imperial }, now: NOW, timeZone: "America/New_York" };
const page = (cells: StormCell[], local: WeatherAlert[], warned = NONE) =>
  openingState({ place: PROVIDENCE, local, unknown: false, checkedAt: NOW, storms: incomingStorms(cells, PROVIDENCE, NOW, warned), passing: passingStorms(cells, PROVIDENCE, NOW, warned) }, say);

const three = (c: StormCell, warned = NONE) => ({ storms: incomingStorms([c], PROVIDENCE, NOW, warned), passing: passingStorms([c], PROVIDENCE, NOW, warned), turning: turningStorms([c], PROVIDENCE, NOW, warned) });
/** How the cell is told: it leads as rotating, has its line, or neither. */
const told = (more: Partial<StormCell>, warned?: Parameters<typeof three>[1]) => {
  const { storms, passing, turning } = three({ ...SPECK, ...more }, warned);
  expect([...storms, ...passing].filter((s) => s.level >= 3).length + turning.length).toBeLessThanOrEqual(1);
  return [...storms, ...passing].some((s) => s.level >= 3) ? "leads" : turning.length ? "line" : "nothing";
};

describe("which rotation leads the page", () => {
  it("isn't Providence's cell, which is no storm on its way at all", () => {
    expect(told({})).toBe("nothing");
    expect(told({ tvs: "TVS" })).toBe("nothing");
    const o = page([SPECK], []);
    expect(o.kind).toBe("quiet");
    expect(o.storm).toBeNull();
    expect(o.calm).toBe(true);
  });
  it("goes by the counted limits", () => {
    expect(told({ maxDbz: 44 })).toBe("nothing");
    expect(told({ maxDbz: 45 })).toBe("line");
    expect(told({ maxDbz: 49, tvs: "TVS" })).toBe("line");
    expect(told({ maxDbz: 50, tvs: "TVS" })).toBe("leads");
    expect(told({ maxDbz: 54, topKft: 45 })).toBe("line");
    expect(told({ maxDbz: 55, topKft: 29 })).toBe("line");
    expect(told({ maxDbz: 55, topKft: 30 })).toBe("leads");
  });
  it("doesn't let what isn't known count for it, nor silence it", () => {
    expect(told({ maxDbz: null, tvs: "TVS" })).toBe("line");
    expect(told({ maxDbz: 60, topKft: null })).toBe("line");
  });
  it("is one inside an official warning for a storm, where the storm is now", () => {
    // Six minutes on it has moved some 17 km from where the radar saw it.
    const now = destination(SPECK, 45, (93 * 1.852 * 6) / 60);
    const at = (event: string, where: { lat: number; lon: number }, more?: Partial<WeatherAlert>) => told({}, stormWarned([alert(event, box(where, 0.05), more)], NOW, true));
    expect(at("Tornado Warning", now)).toBe("leads");
    expect(at("Severe Thunderstorm Warning", now)).toBe("leads");
    expect(at("Tornado Warning", SPECK)).toBe("nothing");
    expect(at("Flood Warning", now)).toBe("nothing");
    expect(at("Tornado Watch", now)).toBe("nothing");
    expect(at("Spotter Tornado Warning", now, { source: "spotter" })).toBe("nothing");
    expect(at("Tornado Warning", now, { ends: "2026-12-24T20:01:00Z" })).toBe("nothing");
  });
  it("has at least its line, however weak, while the warnings that may hold there are late", () => {
    expect(told({}, stormWarned([], NOW, false))).toBe("line");
    expect(told({ meso: 3 }, stormWarned([], NOW, false))).toBe("nothing");
    // On its way for the first time isn't late: every weak one would flash by.
    expect(told({}, stormWarned([], NOW, false, false))).toBe("nothing");
  });
  it("is one inside a Canadian warning near the border too, and Canada's list being late counts only up there", () => {
    const detroit = { lat: 42.4, lon: -83 };
    const there = box(detroit, 0.05);
    const us = stormWarned([], NOW, true);
    const both = withCanada(us, stormWarned([alert("Tornado Warning", there, { source: "eccc" })], NOW, true));
    expect(both.inside(detroit)).toBe(true);
    expect(both.clear(detroit)).toBe(false);
    expect(both.clear({ lat: 43.5, lon: -83 })).toBe(true);
    const late = withCanada(us, stormWarned([], NOW, false));
    expect([late.late!(detroit), late.clear(detroit)]).toEqual([true, false]);
    expect([late.late!({ lat: 35, lon: -97 }), late.clear({ lat: 35, lon: -97 })]).toEqual([false, true]);
  });
  it("goes for one that passes nearby too", () => {
    const abeam = destination(destination(PROVIDENCE, 135, 13), 225, 40);
    expect(told({ ...abeam, maxDbz: 34, tvs: "TVS" })).toBe("nothing");
    expect(told({ ...abeam, maxDbz: 47 })).toBe("line");
    expect(told({ ...abeam, maxDbz: 52, tvs: "TVS" })).toBe("leads");
  });
  it("leaves a weak circulation what it was: no rotating storm", () => {
    const [s] = incomingStorms([{ ...SPECK, meso: 3, maxDbz: 52 }], PROVIDENCE, NOW, NONE);
    expect(s).toMatchObject({ level: 1, meso: 3 });
  });
});

describe("what may be said calmly of a rotating storm", () => {
  // As the checker found it: a strong TVS inside a tornado warning whose own motion leads elsewhere, the place outside.
  const TVS = { ...SPECK, tvs: "TVS", maxDbz: 60, topKft: 45, motion: { fromDeg: 225, speedKt: 40 } } as StormCell;
  const now = destination(TVS, 45, (40 * 1.852 * 6) / 60);
  const risk = (c: StormCell, warned: StormWarned) => {
    const { storms, passing, turning } = three(c, warned);
    return trackLines(trackingRows(storms, passing, PROVIDENCE, say, turning), PROVIDENCE, say)[0]!.plain.risk;
  };
  const CALM = "The radar sees it turning. Most storms like it don't make a tornado.";
  const PLAIN = "The radar sees it turning.";
  const LINE = { ...TVS, tvs: null, maxDbz: 47 };
  it("nothing, under a warning of its own, whatever the page speaks of", () => {
    for (const event of ["Tornado Warning", "Severe Thunderstorm Warning"]) expect(risk(TVS, stormWarned([alert(event, box(now, 0.05))], NOW, true))).toBe(PLAIN);
  });
  it("nothing right beside a warning either: the outline is most likely this storm's", () => {
    const beside = (km: number, c: StormCell) => risk(c, stormWarned([alert("Tornado Warning", box(destination(now, 270, km + 4.2), 0.05))], NOW, true));
    for (const c of [TVS, LINE]) {
      expect(beside(7, c)).toBe(PLAIN);
      expect(beside(25, c)).toBe(CALM);
    }
  });
  it("nothing while the warnings can't be had, or are old", () => {
    for (const c of [TVS, LINE]) expect(risk(c, stormWarned([], NOW, false))).toBe(PLAIN);
    // From a server that doesn't say: nobody knows.
    const { storms, passing } = three(TVS);
    expect(trackLines(trackingRows(storms.map((s) => ({ ...s, unwarned: undefined })), passing, PROVIDENCE, say), PROVIDENCE, say)[0]!.plain.risk).toBe(PLAIN);
  });
  it("that most don't make a tornado, where it's known that no warning holds", () => {
    for (const c of [TVS, LINE]) expect(risk(c, stormWarned([], NOW, true))).toBe(CALM);
  });
});

describe("a rotating storm that only gets its line", () => {
  // Greenwood County, Kansas, 16 April 2024: 48 minutes before an EF2 without a warning. The count's strongest echo was 57 dBZ, its top 31,000 ft, in different scans.
  const GREENWOOD = { ...SPECK, maxDbz: 57, topKft: 28, maxHailIn: 1, severeHailProb: 40, motion: { fromDeg: 225, speedKt: 40 } } as StormCell;
  const rows = (c: StormCell) => {
    const { storms, passing, turning } = three(c);
    return trackLines(trackingRows(storms, passing, PROVIDENCE, say, turning), PROVIDENCE, say);
  };
  it("has it in the storm tracking, once, in sight, with what it can mean", () => {
    const lines = rows(GREENWOOD);
    expect(lines).toHaveLength(1);
    expect(lines[0]!.plain).toMatchObject({ head: "Rotating storm heading here", risk: "The radar sees it turning. Most storms like it don't make a tornado.", act: "If a tornado warning covers you, take cover at once." });
    // Beside a storm's warning nothing calms.
    const { turning: t2 } = three(GREENWOOD);
    expect(trackLines(trackingRows([], [], PROVIDENCE, say, t2), PROVIDENCE, say, () => false)[0]!.plain).toMatchObject({ risk: "The radar sees it turning.", act: "If a tornado warning covers you, take cover at once." });
    const { storms, turning } = three(GREENWOOD);
    const o = openingState({ place: PROVIDENCE, local: [], unknown: false, checkedAt: NOW, storms, turning }, say);
    // Its rain and hail lead, as any storm's would.
    expect(o.storm!.title).toMatch(/^Rain and hail about/);
  });
  it("is one storm with one name when it leads for its rain and hail: the list doesn't repeat it, and its own words say that it turns", () => {
    const page = (cells: StormCell[], local: WeatherAlert[] = []) => {
      const [storms, turning] = [incomingStorms(cells, PROVIDENCE, NOW, NONE), turningStorms(cells, PROVIDENCE, NOW, NONE)];
      const o = openingState({ place: PROVIDENCE, local, unknown: false, checkedAt: NOW, storms, turning }, say);
      const tracks = trackLines(trackingRows(storms, [], PROVIDENCE, say, ownLines(turning, o)), PROVIDENCE, say);
      return { o, tracks, spoken: pageStorm({ opening: o, tracks, place: PROVIDENCE, say }) };
    };
    const lead = page([{ ...GREENWOOD, maxHailIn: 0, severeHailProb: 0, maxDbz: 52 }]);
    expect(lead.o.storm!.title).toMatch(/^Strong storm about/);
    expect(saidByLead(lead.o, lead.tracks)).toBe(true);
    const risk = "The radar sees it turning. Most storms like it don't make a tornado.";
    expect(lead.tracks[0]!.plain).toMatchObject({ head: "Heavy rain here", risk, act: "If a tornado warning covers you, take cover at once." });
    expect(lead.spoken).toMatchObject({ title: lead.o.storm!.title, at: lead.o.storm!.at, turns: risk });
    // Its triangle keeps its key.
    const signed = page([{ ...GREENWOOD, tvs: "TVS", maxDbz: 48 }]);
    expect(stormMarks(signed.tracks, PROVIDENCE, NOW)[0]).toMatchObject({ kind: "hail", tvs: "TVS" });
    // With others on their way it's in the list, by the same name; one behind it that turns has its line as before.
    const behind = { ...GREENWOOD, id: "BOX-Y2", stormId: "Y2", ...destination(PROVIDENCE, 225, 50) } as StormCell;
    const two = page([GREENWOOD, behind]);
    expect(two.tracks.map((l) => l.plain.head)).toEqual(["Heavy rain and hail here", "Rotating storm heading here"]);
    expect(mainTracks([...two.tracks, { ...two.tracks[1]!, id: "z", at: two.tracks[0]!.at - 1 }], 2).map((l) => l.id)).toContain(two.tracks[0]!.id);
    // Under an official warning it doesn't lead: its line has the word, and what's read out has it too.
    const flood = page([GREENWOOD], [alert("Flood Warning", box(PROVIDENCE, 0.5))]);
    expect(flood.tracks.map((l) => l.plain.head)).toEqual(["Rotating storm heading here"]);
    expect(flood.spoken!.title).toMatch(/^Rotating storm about/);
    // One that only has its line is read out with the line's time.
    const only = page([{ ...SPECK, maxDbz: 47 }]);
    expect(only.o.storm).toBeNull();
    expect(only.spoken).toMatchObject({ title: expect.stringMatching(/^Rotating storm about/), at: only.tracks[0]!.at });
    // An older server doesn't say that it turns: then the line stays.
    const { storms, turning } = three(GREENWOOD);
    const old = openingState({ place: PROVIDENCE, local: [], unknown: false, checkedAt: NOW, storms: storms.map((s) => ({ ...s, turns: undefined })), turning }, say);
    expect(ownLines(turning, old)).toHaveLength(1);
  });
  it("keeps the page from looking calm when it brings no hail worth a word", () => {
    const { storms, turning } = three({ ...SPECK, maxDbz: 47 });
    expect(storms).toEqual([]);
    const o = openingState({ place: PROVIDENCE, local: [], unknown: false, checkedAt: NOW, storms, turning }, say);
    expect([o.kind, o.calm]).toEqual(["quiet", false]);
    expect(rows({ ...SPECK, maxDbz: 47 })).toHaveLength(1);
  });
  it("is what Radar's spoken text tells of when nothing leads, or only one that passes: with the line's time", () => {
    const spoken = (cells: StormCell[]) => {
      const [storms, passing, turning] = [incomingStorms(cells, PROVIDENCE, NOW, NONE), passingStorms(cells, PROVIDENCE, NOW, NONE), turningStorms(cells, PROVIDENCE, NOW, NONE)];
      const opening = openingState({ place: PROVIDENCE, local: [], unknown: false, checkedAt: NOW, storms, passing, turning }, say);
      const tracks = trackLines(trackingRows(storms, passing, PROVIDENCE, say, turning), PROVIDENCE, say);
      return { opening, tracks, said: pageStorm({ opening, tracks, place: PROVIDENCE, say }) };
    };
    const line = { ...SPECK, maxDbz: 47 } as StormCell;
    const passes = { ...line, id: "BOX-P1", stormId: "P1", ...destination(destination(PROVIDENCE, 135, 13), 225, 40), maxDbz: 52, tvs: "TVS" } as StormCell;
    const only = spoken([line]);
    expect(only.opening.storm).toBeNull();
    expect(only.said).toMatchObject({ title: expect.stringMatching(/^Rotating storm about/), at: only.tracks[0]!.at });
    const both = spoken([passes, line]);
    expect(both.opening.storm!.passes).toBe(true);
    expect(both.said!.storm!.id).toBe(line.id);
    // One that passes stays out, and one that leads is told as it leads.
    expect(spoken([passes]).said).toBeNull();
    const leads = spoken([{ ...SPECK, maxDbz: 58, topKft: 42 } as StormCell]);
    expect(leads.said).toMatchObject({ title: leads.opening.storm!.title, at: leads.opening.storm!.at });
  });
  it("isn't told of by a notification as rotating, nor with shelter", () => {
    // They read `storms`, on phones with older versions too.
    expect(three({ ...GREENWOOD, tvs: "TVS", maxDbz: 48 }).storms[0]).toMatchObject({ tvs: null, meso: null, level: 2 });
    expect(three({ ...SPECK, tvs: "TVS", maxDbz: 48 }).storms).toEqual([]);
    expect(three({ ...SPECK, tvs: "TVS", maxDbz: 52 }).storms[0]).toMatchObject({ tvs: "TVS", level: 4 });
  });
});

describe("our estimate and an official warning for the place", () => {
  const STRONG = { ...SPECK, maxDbz: 58, topKft: 42 };
  it("leads only where no warning of any kind covers the place", () => {
    expect(page([STRONG], []).kind).toBe("storm");
    for (const event of ["Flood Warning", "High Wind Warning", "Winter Storm Warning"]) {
      const o = page([STRONG], [alert(event, box(PROVIDENCE, 0.5))]);
      expect(o.kind).not.toBe("storm");
      expect(o.rows[0]!.alert.event).toBe(event);
      // It's still known, for the list under it, and the page isn't called calm.
      expect(o.storm!.title).toContain("Rotating storm");
      expect(o.calm).toBe(false);
    }
  });
  it("stays above a watch or an advisory", () => {
    for (const event of ["Flood Watch", "Wind Advisory"]) expect(page([STRONG], [alert(event, box(PROVIDENCE, 0.5))]).kind).toBe("storm");
  });
});
