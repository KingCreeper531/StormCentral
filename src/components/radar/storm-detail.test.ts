import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { StormCell } from "@/lib/feeds/storm-cells";
import { destination } from "@/lib/geo";
import { translator } from "@/lib/i18n/core";
import "@/lib/i18n/all";
import { atStorm } from "@/lib/storm-course";
import { largeInWarning } from "@/lib/tvs-warned";
import { TVS_KEY_SMALL, TVS_MEANING, TVS_SMALL_MEANING, TVS_WHY_SMALL } from "@/lib/tvs-words";
import type { StormReport } from "@/lib/feeds/storm-reports";
import { StormCellDetail, StormCellList, StormReportsList } from "./storm-detail";

const CULBERTSON = { name: "Culbertson, NE", lat: 40.229, lon: -100.838 };
const NOW = Date.parse("2019-05-17T22:40:00Z");
/** A storm southwest of the place, on its way there. */
const near = { id: "GLD-N1", radar: "GLD", stormId: "N1", time: "2019-05-17T22:32:00Z", ...destination(CULBERTSON, 225, 13), tvs: "TVS", meso: 9, severeHailProb: 80, hailProb: 100, maxHailIn: 2.25, vil: 60, maxDbz: 66, topKft: 45, motion: { fromDeg: 225, speedKt: 30 }, rangeKm: 106 } as StormCell;
const far = { ...near, id: "UEX-C3", radar: "UEX", stormId: "C3", ...destination(CULBERTSON, 90, 64), motion: null } as StormCell;
const plain = (html: string) => html.replace(/<!-- -->/g, "").replace(/[\u202f\u00a0]/g, " ").replace(/&#x27;/g, "'");
const words = (html: string) => plain(html).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const common = { now: NOW, timeZone: "America/Chicago", location: CULBERTSON };
const detail = (cell: StormCell, more: Partial<Parameters<typeof StormCellDetail>[0]> = {}) => words(renderToString(createElement(StormCellDetail, { cell, warned: null, at: "calm", ...common, ...more })));
const list = (location: typeof CULBERTSON) => plain(renderToString(createElement(StormCellList, { warned: null, cells: [near, far], now: NOW, location, selectedId: null, onSelect: () => {}, timeZone: "America/Chicago" })));

describe("a rotation where NOAA's ProbSevere sees nothing", () => {
  const small = { ...near, small: true as const };
  const why = "Why it's smaller: NOAA's ProbSevere sees no sign of a tornado at this storm right now. It can be wrong. Warnings come from the National Weather Service.";
  it("says why its triangle is smaller, and all else as ever", () => {
    expect(detail(small)).toContain(`${TVS_MEANING.TVS} ${why} If there is a tornado`);
    expect(detail(near)).not.toContain("ProbSevere");
    // What calms isn't said twice, and what to do under a warning stays.
    expect(detail(small).split("Warnings come from the National Weather Service.")).toHaveLength(2);
    expect(detail(small)).toContain("When a tornado warning covers your place, take cover at once.");
    // Never an all-clear, a percentage of ours or a proof.
    for (const lang of ["en", "es"] as const) for (const s of [TVS_WHY_SMALL, TVS_SMALL_MEANING, TVS_KEY_SMALL]) {
      const text = translator(lang)(s);
      expect(text).not.toMatch(/\bsafe\b|false alarm|nothing here|%|proven|segur|falsa alarma|comprobado/i);
      if (lang === "es") expect(text).not.toBe(s);
    }
  });
  it("is in the list of storms as every other", () => {
    const rows = (c: StormCell) => renderToString(createElement(StormCellList, { warned: null, cells: [c, far], now: NOW, location: CULBERTSON, selectedId: null, onSelect: () => {}, timeZone: "America/Chicago" }));
    expect(rows(small)).toBe(rows(near));
  });
  it("is a large one in a Tornado Warning, before our server has said so", () => {
    const area = { type: "Polygon" as const, coordinates: [[[near.lon - 1, near.lat - 1], [near.lon + 1, near.lat - 1], [near.lon + 1, near.lat + 1], [near.lon - 1, near.lat + 1], [near.lon - 1, near.lat - 1]]] };
    const under = (event: string, source: "nws" | "spotter" = "nws") => !largeInWarning([small], [{ event, source, geometry: area }])[0]!.small;
    expect(under("Tornado Warning")).toBe(true);
    expect(under("Severe Thunderstorm Warning")).toBe(false);
    expect(under("Tornado Warning", "spotter")).toBe(false);
    expect(under("Tornado Watch")).toBe(false);
    const list = [near, far];
    expect(largeInWarning(list, [])).toBe(list);
  });
});

describe("the list of storms", () => {
  // With the time of the scan: storm tracking says where our estimate has the same storm now, which is another distance.
  it("says where each one is from the person's place, for who can't see the map", () => {
    const text = words(list(CULBERTSON));
    expect(text).toContain("8 mi southwest of Culbertson at 5:32 PM");
    expect(text).toContain("40 mi east of Culbertson at 5:32 PM");
    expect(words(list({ ...CULBERTSON, name: "My location" }))).toContain("8 mi southwest of your place at 5:32 PM");
  });
  // "3,671 mi west of Norman" was a storm over Hawaii.
  it("says where one far away is from the radar's town, with the state", () => {
    const kohala = { lat: 20.1253, lon: -155.7778 };
    const hawaii = { ...far, id: "HKM-P2", radar: "HKM", stormId: "P2", ...destination(kohala, 159, 64) } as StormCell;
    const html = renderToString(createElement(StormCellList, { warned: null, cells: [hawaii], now: NOW, location: CULBERTSON, selectedId: hawaii.id, onSelect: () => {}, timeZone: "America/Chicago" }));
    expect(words(html)).toContain("40 mi south of Kohala, HI at 5:32 PM");
    expect(words(html)).not.toContain("Culbertson");
    // A radar we don't know: the distance is all there is.
    expect(detail({ ...hawaii, radar: "XYZ" })).toMatch(/[\d,]+ mi west of Culbertson/);
  });
  it("says abroad that none is near, with the list behind a button", () => {
    const bermuda = { name: "Bermuda", lat: 32.3, lon: -64.78 };
    const say = (cells: StormCell[], abroad: boolean, location = bermuda) => words(renderToString(createElement(StormCellList, { warned: null, cells, abroad, now: NOW, location, selectedId: null, onSelect: () => {}, timeZone: "America/Chicago" })));
    expect(say([near, far], true)).toBe("No storm cells near Bermuda. The list covers US radars. Show the list (2)");
    expect(say([], true)).toBe("No storm cells near Bermuda. The list covers US radars.");
    // One in reach, or a place in the US: the list itself.
    expect(say([near, { ...far, ...destination(bermuda, 270, 300) } as StormCell], true)).toContain("None of the storms on the list is coming toward you.");
    expect(say([near, { ...far, ...destination(bermuda, 270, 300) } as StormCell], true)).not.toContain("Show the list");
    expect(say([near, far], false)).not.toContain("Show the list");
    // Guam: a weak storm nearby isn't in the list, which began with one over Hawaii.
    const weak = { ...far, ...destination(bermuda, 270, 60), id: "GUA-A1", tvs: null, meso: null, severeHailProb: 0, maxHailIn: null, maxDbz: 45 } as StormCell;
    expect(say([near, weak], true)).toBe("Only weak storms near Bermuda; they are on the map. The list covers US radars. Show the list (1)");
    // A strong one that has no row: not "only weak", and not "none".
    expect(say([near, { ...weak, maxDbz: 57, motion: null }], true)).toBe("Of one storm near enough to reach you it isn't known where it goes. The storms are on the map. The list covers US radars. Show the list (1)");
  });
  it("says that a storm is over the place, or on its way, also with no row in the list", () => {
    const say = (o: Partial<StormCell>, more: object = {}) => words(renderToString(createElement(StormCellList, { warned: null, cells: [{ ...near, tvs: null, meso: null, severeHailProb: 0, maxHailIn: null, hailProb: 0, maxDbz: 57, ...o }], now: NOW, location: CULBERTSON, selectedId: null, onSelect: () => {}, timeZone: "America/Chicago", ...more })));
    const over = { ...destination(CULBERTSON, 0, 2), motion: null };
    expect(say(over)).toBe("A storm is over you or right beside you now.");
    expect(say(over, { waits: "Loading" })).toBe("A storm is over you or right beside you now. Loading");
    // Under a warning nothing calms, and nothing says none.
    expect(say(over, { warned: "here" })).toBe("The storms are on the map.");
    expect(say({ ...destination(CULBERTSON, 45, 400) })).toBe("No radar cells with rotation or severe hail right now.");
    // An ordinary storm with a row and an arrival.
    expect(say({ maxDbz: 47 })).toMatch(/^A storm is coming toward you, in about \d+ min\./);
  });
  it("answers first whether one comes, says in each row where it goes, and folds away what's far off", () => {
    const say = (cells: StormCell[], more: object = {}) => words(renderToString(createElement(StormCellList, { warned: null, cells, now: NOW, location: CULBERTSON, selectedId: null, onSelect: () => {}, timeZone: "America/Chicago", ...more })));
    const at = (id: string, side: number, mi: number, o: Partial<StormCell> = {}) => ({ ...near, id: `${id}-S6`, radar: id, stormId: "S6", tvs: null, ...destination(CULBERTSON, side, mi * 1.609), motion: { fromDeg: side + 180, speedKt: 30 }, ...o }) as StormCell;
    const away = [at("BOS", 45, 108), at("OKX", 90, 150), at("GYX", 20, 193)];
    const none = say([...away, at("DDC", 45, 40)]);
    expect(none).toMatch(/^None of the storms on the list is coming toward you\. By their motion now\. Storms turn, and new ones form\./);
    expect(none).toContain("Rotating storm Moving away from you 40 mi northeast of Culbertson at 5:32 PM");
    expect(none).toContain("Farther than 60 mi (3)");
    expect(none).not.toMatch(/Mesocyclone|S6|108 mi/);
    // One far off that is picked on the map is shown, and by strength all are.
    expect(say(away, { selectedId: "OKX-S6" })).toContain("150 mi east");
    expect(say([...away, near])).toMatch(/^A storm is coming toward you, in about \d+ min\./);
    // Without its motion nobody knows, and under a warning or with an old list nobody calms.
    expect(say([at("DDC", 45, 40, { motion: null })])).toMatch(/^Of one storm near enough to reach you it isn't known where it goes\./);
    for (const warned of ["storm", "unknown", "tornado", "here"]) expect(say([at("DDC", 45, 40)], { warned })).not.toMatch(/None|away from you/);
    expect(say([at("DDC", 45, 40)], { waits: "Loading" })).toMatch(/^This list isn't up to date\./);
    expect(say([at("DDC", 45, 40)], { rotationsOnly: true })).not.toContain("None of");
  });
  it("reads the minutes as when the storm gets there", () => {
    const html = list(CULBERTSON);
    const [, shown] = /<span aria-hidden="true">(\d+) min<\/span>/.exec(html)!;
    expect(html).toContain(`<span class="sr-only">arrives in about ${shown} min</span>`);
    expect(html.match(/ min</g)).toHaveLength(2);
  });
});

describe("a storm too far from its radar to tell", () => {
  it("isn't said to have no rotation; one that was found is told", () => {
    const at = (rangeKm: number, more: Partial<StormCell> = {}) => detail({ ...near, tvs: null, meso: null, rangeKm, ...more });
    expect(at(260)).toContain("Rotation Not known Too far from the radar to tell.");
    expect(at(230)).toContain("Rotation None");
    expect(at(260, { meso: 7 })).toContain("Rotation Yes Meso, rank 7");
  });
});

describe("where to look", () => {
  it("stands on the card only when there is something to say", () => {
    expect(detail(far, { look: "From a window in Culbertson, look east." })).toContain("From a window in Culbertson, look east.");
    expect(detail(far)).not.toContain("window");
  });
});

describe("the list of storm reports", () => {
  const report = (id: string, km: number, minutesAgo: number) => ({ id, kind: "hail", typeText: "HAIL", ...destination(CULBERTSON, 90, km), time: new Date(NOW - minutesAgo * 60_000).toISOString(), place: `1 N ${id}`, state: "NE" }) as unknown as StormReport;
  const say = (reports: StormReport[]) => words(renderToString(createElement(StormReportsList, { reports, hours: 6, now: NOW, timeZone: "America/Chicago", location: CULBERTSON, selectedId: null, onSelect: () => {} })));
  it("starts with the nearest, and says how far away it is", () => {
    const text = say([report("Newest", 400, 1), report("Nearest", 16, 90), report("Farthest", 2_000, 5)]);
    expect(text.indexOf("Nearest,")).toBeGreaterThan(0);
    expect(text.indexOf("Nearest,")).toBeLessThan(text.indexOf("Newest,"));
    expect(text.indexOf("Newest,")).toBeLessThan(text.indexOf("Farthest,"));
    expect(text).toContain("10 mi away · 1 N Nearest");
    // The counts above the list are of all of them, near and far.
    expect(text).toContain("In the whole US: Hail 3");
    expect(text).not.toMatch(/away · 1 N Farthest/);
  });
  it("with none within 300 miles says so, with the list behind a button", () => {
    expect(say([report("A", 700, 1), report("B", 900, 2)])).toBe("No storm reports near Culbertson. The list covers the whole US. Show the list (2)");
    expect(say([])).toContain("No storm reports");
  });
});

describe("a storm's details", () => {
  it("start with where it is, and say its arrival is our estimate of the storm", () => {
    const text = detail(near);
    expect(text.indexOf("8 mi southwest of Culbertson")).toBeGreaterThan(0);
    expect(text.indexOf("8 mi southwest of Culbertson")).toBeLessThan(text.indexOf("The radar found"));
    expect(text).toMatch(/Our estimate: the storm reaches Culbertson, NE in about \d+ min if it holds its course\./);
  });
  it("don't call a detection low that the radar made high over the ground", () => {
    expect(detail(near)).toContain("in the lowest part of this storm it can see");
    expect(detail(near)).toContain("the beam passes high over the ground");
    expect(TVS_MEANING.TVS).not.toMatch(/rotation low/);
    expect(translator("es")(TVS_MEANING.TVS)).toContain("en la parte más baja de esta tormenta que alcanza a ver");
  });
  it("say it when the newest scan no longer shows the rotation they were opened for", () => {
    expect(detail({ ...near, tvs: null }, { ended: true })).toContain("The newest radar scan no longer shows the tight rotation in this storm.");
    expect(detail(near)).not.toContain("no longer shows");
  });
  it("show the open triangle white inside, as on the map", () => {
    const html = renderToString(createElement(StormCellDetail, { warned: null, at: "calm", cell: { ...near, tvs: "ETVS" }, ...common }));
    expect(/<svg.*?<\/svg>/s.exec(html)![0]).toContain('fill="#ffffff"');
  });
});

describe("a rotation's card", () => {
  const MOST = /happen without a tornado|doesn't mean a tornado/;
  it("calms only where it's known that no official warning holds at the storm", () => {
    for (const cell of [near, { ...near, tvs: null }]) {
      expect(detail(cell)).toMatch(MOST);
      const text = detail(cell, { at: "warned" });
      expect(text).not.toMatch(MOST);
      expect(text).toContain("An official warning is in effect where this storm is.");
      const unknown = detail(cell, { at: null });
      expect(unknown).not.toMatch(MOST);
      expect(unknown).not.toContain("is in effect");
      expect(text).toContain("When a tornado warning covers your place, take cover at once.");
    }
    expect(detail(near, { at: null })).toContain("Warnings come from the National Weather Service.");
  });
  it("says nothing of a tornado warning as still to come once one is in effect for the place", () => {
    // Under "Take cover now" in the bar the card said "When a tornado warning covers your place, take cover at once."
    for (const at of ["warned", "calm", null] as const)
      for (const cell of [near, { ...near, tvs: null }]) {
        expect(detail(cell, { warned: "here", at })).not.toMatch(/covers your place|In a warning/);
        // Right beside the warned area it's still to come.
        expect(detail(cell, { warned: "tornado", at })).toContain("When a tornado warning covers your place");
      }
    expect(detail(near, { warned: "here" })).toContain("The whole warned area counts.");
    expect(detail(near, { at: "warned" })).not.toContain("In a warning");
  });
  it("goes by the storm's place, not by the person's", () => {
    const at = destination(near, 45, (30 * 1.852 * 8) / 60);
    const box = [[-0.05, -0.05], [0.05, -0.05], [0.05, 0.05], [-0.05, 0.05], [-0.05, -0.05]].map(([x, y]) => [at.lon + x!, at.lat + y!]);
    const warning = (event: string) => [{ event, geometry: { type: "Polygon" as const, coordinates: [box] }, source: "nws" as const, ends: "2019-05-17T23:15:00Z", expires: "2019-05-17T23:15:00Z" }];
    expect(atStorm(near, [], NOW, true)).toBe("calm");
    expect(atStorm(near, [], NOW, false)).toBeNull();
    expect(atStorm(near, warning("Tornado Warning"), NOW, true)).toBe("warned");
    expect(atStorm(near, warning("Flood Warning"), NOW, true)).toBe("calm");
    // Beside Canada its list would have to be asked too.
    expect(atStorm({ ...near, lat: 42.33, lon: -83.04 }, [], NOW, true)).toBeNull();
  });
});

describe("whether a storm comes to the place", () => {
  it("is the card's first line, with the minutes it goes with", () => {
    const text = detail(near);
    expect(text).toMatch(/Coming toward you 8 mi southwest of Culbertson/);
    expect(text).toContain("the storm reaches Culbertson, NE in about");
    expect(text).not.toContain("for this storm only");
  });
  it("says of one that goes away that others can come", () => {
    const text = detail({ ...near, ...destination(CULBERTSON, 45, 60), tvs: null });
    expect(text).toContain("Moving away from you");
    expect(text).toContain("for this storm only");
  });
  it("leaves it to the tornado warning over the place", () => {
    const text = detail({ ...near, ...destination(CULBERTSON, 45, 60), tvs: null }, { warned: "tornado" });
    expect(text).not.toMatch(/Moving away|this storm only/);
    expect(text).toContain("37 mi northeast of Culbertson");
  });
  it("says nothing that calms under a severe thunderstorm warning, but what comes", () => {
    expect(detail({ ...near, ...destination(CULBERTSON, 45, 60), tvs: null }, { warned: "storm" })).not.toMatch(/Moving away|this storm only/);
    expect(detail(near, { warned: "storm" })).toContain("Coming toward you");
  });
  it("doesn't let the clock move a storm on that nobody has seen since", () => {
    // Eight miles off and coming at 5:32 PM: without a new list it came over, passed and went away, for hours.
    for (const min of [21, 60, 90, 180]) {
      const text = detail(near, { now: Date.parse(near.time) + min * 60_000 });
      expect(text).toMatch(/Last seen at 5:32 PM( CDT)?\. Where it is now isn't known\./);
      expect(text).not.toMatch(/Coming toward|Over you|moving away|Moving away|Our estimate|this storm only/);
    }
    expect(detail(near, { now: Date.parse(near.time) + 14 * 60_000 })).toContain("Coming toward you");
    expect(words(list({ ...CULBERTSON }))).toContain("arrives in about");
  });
  it("gives no minutes with a slow storm whose rain is here already", () => {
    const text = detail({ ...near, ...destination(CULBERTSON, 225, 1.6), motion: { fromDeg: 225, speedKt: 2 } });
    expect(text).toContain("Over you or right beside you now");
    expect(text).not.toMatch(/Coming toward|Our estimate/);
  });
  it("can't be asked for without the warnings for the place", () => {
    // @ts-expect-error -- Professional mode left it out, and its card said "moving away" under a tornado warning
    createElement(StormCellDetail, { cell: near, ...common });
  });
  it("doesn't call a storm standing still whose motion isn't known", () => {
    expect(detail(far)).toContain("Which way it moves isn't known yet");
    expect(detail(far)).toContain("Moving Not known yet");
    expect(detail(far)).not.toContain("Stationary");
  });
});

describe("another storm behind one that goes away", () => {
  const LINE = "Another storm can follow within the next two hours.";
  // 12 miles past the place on the way it goes: over it some 20 minutes before.
  const gone = { ...near, id: "GLD-G1", tvs: null, ...destination(CULBERTSON, 45, 20) } as StormCell;
  it("is told when it passed near with large hail", () => {
    expect(detail(gone)).toMatch(/[Mm]oving away .*new ones form\. Another storm can follow within the next two hours\./);
  });
  it("isn't for one that never came near, passed long ago, or has small hail", () => {
    expect(detail({ ...gone, ...destination(CULBERTSON, 80, 40) })).not.toContain(LINE);
    expect(detail({ ...gone, ...destination(CULBERTSON, 45, 90) })).not.toContain(LINE);
    for (const maxHailIn of [0.75, 0, null]) expect(detail({ ...gone, maxHailIn })).not.toContain(LINE);
    expect(detail(near)).not.toContain(LINE);
  });
  it("leaves it to a storm that is on its way, to a warning, and to a new list", () => {
    expect(detail(gone, { cells: [gone, near] })).not.toContain(LINE);
    expect(detail(gone, { cells: [gone, { ...gone, id: "GLD-X", ...destination(CULBERTSON, 45, 60) } as StormCell] })).toContain(LINE);
    for (const warned of ["here", "tornado", "storm", "unknown"] as const) expect(detail(gone, { warned })).not.toContain(LINE);
    expect(detail(gone, { now: Date.parse(near.time) + 60 * 60_000 })).not.toContain(LINE);
  });
});

describe("where a tornado would be, seen from the triangle", () => {
  it("isn't at it, and to the right", () => {
    expect(detail(near)).toMatch(/If there is a tornado, it usually isn't at this mark but about 5 mi from it, most often to the right of the way the storm moves\. In a warning, the whole warned area counts\./);
    // Not counted for the other kind, and nothing of it without a triangle.
    expect(detail({ ...near, tvs: "ETVS" })).not.toContain("If there is a tornado");
    expect(detail({ ...near, tvs: null })).not.toContain("If there is a tornado");
  });
});

describe("the hail people reported under storms like this", () => {
  const LINE = /Where hail was reported/;
  it("stands under the radar's own size, which stays as it is", () => {
    const say = (maxHailIn: number) => detail({ ...near, maxHailIn });
    expect(say(1.75)).toMatch(/Hail About 1\.75 in 100% chance of hail in this storm, 80% of large hail Where hail was reported under storms like this, the largest was usually about 1 in\. More than one storm in ten had 1\.75 in or larger\. Larger hail often goes unreported\./);
    expect(say(1.25)).toContain("usually about 1 in. More than one storm in ten had 1.50 in or larger.");
    expect(say(2.75)).toContain("usually about 1.25 in. More than one storm in ten had 2 in or larger.");
    expect(say(4)).toContain("usually about 1.75 in. More than one storm in ten had 2.75 in or larger.");
  });
  it("isn't there for a small size, or none", () => {
    for (const maxHailIn of [1, 0.5, 0.01, 0, null]) expect(detail({ ...near, maxHailIn })).not.toMatch(LINE);
  });
  it("never makes the hail sound smaller under a warning, or where one may hold", () => {
    for (const at of ["warned", null] as const) expect(detail(near, { at })).not.toMatch(LINE);
    for (const warned of ["here", "tornado", "storm", "unknown"] as const) expect(detail(near, { warned })).not.toMatch(LINE);
    expect(detail(near, { at: "warned" })).toContain("Hail About 2.25 in");
  });
});

describe("small hail that can grow", () => {
  const LINE = /Hail can grow fast/;
  const small = { ...near, maxHailIn: 1 };
  it("is told under the size", () => {
    expect(detail(small)).toMatch(/Hail About 1(\.00)? in 100% chance of hail in this storm, 80% of large hail Hail can grow fast: about one storm in seven/);
    expect(detail({ ...near, maxHailIn: 0.75 })).toContain("about one storm in sixteen");
    for (const maxHailIn of [0.5, 0.01, 0, null, 1.25]) expect(detail({ ...near, maxHailIn })).not.toMatch(LINE);
  });
  it("isn't under a warning, where one may hold, or with an old scan", () => {
    for (const at of ["warned", null] as const) expect(detail(small, { at })).not.toMatch(LINE);
    for (const warned of ["here", "tornado", "storm", "unknown"] as const) expect(detail(small, { warned })).not.toMatch(LINE);
    expect(detail(small, { now: Date.parse(near.time) + 60 * 60_000 })).not.toMatch(LINE);
  });
});

describe("what the radar found, in plain words", () => {
  it("says it first, with the radar's own word after it", () => {
    const text = detail({ ...near, tvs: null, meso: 8, maxDbz: 61, topKft: 41, vil: 45 });
    expect(text).toContain("Rain Heavy 61 dBZ at its strongest");
    expect(text).toContain("Rotation Yes Meso, rank 8");
    expect(text).toContain("Top of its strong core 41,000 ft The whole storm reaches higher");
    expect(text).toMatch(/Rain and ice inside the storm A huge amount VIL 45 kg\/m²/);
    expect(text).toContain("Hail About 2.25 in 100% chance of hail in this storm, 80% of large hail");
    expect(text).toContain("Automated, unverified signals.");
  });
  it("never says none of what the radar was too far away to look for", () => {
    const text = detail({ ...near, tvs: null, meso: null, maxHailIn: null, hailProb: null, severeHailProb: null, maxDbz: 66, vil: 79, rangeKm: 280 });
    expect(text).toContain("Hail Not known Too far from the radar to tell hail.");
    expect(text).toContain("Rotation Not known Too far from the radar to tell.");
    expect(text).toContain("Rain Heavy 66 dBZ");
    expect(text).toContain("Rain and ice inside the storm Not known Too far from the radar to tell.");
    expect(text).not.toMatch(/None|hail likely|0%/);
    // Close to the radar its highest beam goes through the storm, not over it.
    expect(detail({ ...near, topKft: 16, rangeKm: 18 })).toContain("Top of its strong core At least 16,000 ft");
    expect(detail({ ...near, topKft: 41, rangeKm: 31 })).toContain("Top of its strong core 41,000 ft");
  });
  it("tells small hail without the list's stand-in for it, and no chance that's missing", () => {
    expect(detail({ ...near, maxHailIn: 0.01, hailProb: 60, severeHailProb: null })).toContain("Hail Small, under 0.50 in 60% chance of hail in this storm Rotation");
    // The scale's word for its strongest colors, but not over "Hail: None".
    expect(detail({ ...near, maxDbz: 66, maxHailIn: 0, hailProb: 0, severeHailProb: 0 })).toContain("Rain Heavy 66 dBZ");
  });
  it("says that there's no hail, and nothing where the radar doesn't tell", () => {
    expect(detail({ ...near, maxHailIn: 0, hailProb: 0, severeHailProb: 0 })).toContain("Hail None 0% chance of hail");
    expect(detail({ ...near, maxHailIn: null, hailProb: null, severeHailProb: null })).toMatch(/Hail — (?!\d)/);
  });
  it("calls a weak rotation weak, and none none", () => {
    expect(detail({ ...near, tvs: null, meso: 3 })).toContain("Rotation Weak Meso, rank 3");
    expect(detail({ ...near, tvs: null, meso: null })).toMatch(/Rotation None (?!Meso)/);
  });
});
