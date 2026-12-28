import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import type { StormCell } from "@/lib/feeds/storm-cells";
import { destination } from "@/lib/geo";
import { translator } from "@/lib/i18n/core";
import "@/lib/i18n/all";
import { openingState, trackingRows, type Speaking } from "@/lib/opening";
import { saidByLead, stormMarks, trackLines } from "@/lib/opening-tracks";
import { incomingStorms, turningStorms } from "@/lib/storm-eta";
import { UNIT_PRESETS } from "@/lib/weather/units";
import { DEFAULT_RADAR, useAppStore } from "@/store/app-store";
import { preloadPart } from "@/hooks/use-part";
import { StormLead } from "./notes";
import { StormTracking } from "./storm-tracking";
import { loadTracking, StormTracking as TrackingPart } from "./tracking-part";

/** No official warning at any storm. */
const NONE = { inside: () => false, clear: () => true };

const PLACE = { name: "Culbertson, NE", lat: 40.229, lon: -100.838 };
const NOW = Date.parse("2019-05-17T22:40:00Z");
const KEY = "Triangle: rotation the radar detected (TVS). Not a warning.";
const OPEN = "Open triangle: the rotation is higher up in the storm (ETVS).";

function page(tvs: StormCell["tvs"], props: Partial<Parameters<typeof StormTracking>[0]> = {}, lang: "en" | "es" = "en", soon: string | null = null): string {
  const say: Speaking = { t: translator(lang), units: { ...UNIT_PRESETS.imperial }, now: NOW, timeZone: "America/Chicago" };
  const cell = { id: "GLD-N1", radar: "GLD", stormId: "N1", time: "2019-05-17T22:32:00Z", tvs, meso: 9, maxHailIn: 2, severeHailProb: 90, hailProb: 100, maxDbz: 66, motion: { fromDeg: 225, speedKt: 30 }, ...destination(PLACE, 225, 20) } as unknown as StormCell;
  const tracks = trackLines(trackingRows(incomingStorms([cell], PLACE, NOW, NONE), undefined, PLACE, say), PLACE, say);
  const model = { opening: { kind: "warning" }, tracks, marks: stormMarks(tracks, PLACE, NOW), trackNote: null, soon, trackStatus: "ready" } as unknown as Parameters<typeof StormTracking>[0]["model"];
  return renderToString(createElement(StormTracking, { model, ...props })).replace(/<!-- -->/g, "");
}

describe("the storm list while its own code isn't here", () => {
  const cell = { id: "GLD-N1", radar: "GLD", stormId: "N1", time: "2019-05-17T22:32:00Z", tvs: "TVS", meso: 9, maxHailIn: 2, severeHailProb: 90, hailProb: 100, maxDbz: 66, motion: { fromDeg: 225, speedKt: 30 }, ...destination(PLACE, 225, 20) } as unknown as StormCell;
  const say: Speaking = { t: translator("en"), units: { ...UNIT_PRESETS.imperial }, now: NOW, timeZone: "America/Chicago" };
  const tracks = trackLines(trackingRows(incomingStorms([cell], PLACE, NOW, NONE), undefined, PLACE, say), PLACE, say);
  const draw = (more: object = {}) => {
    const model = { opening: { kind: "warning" }, tracks, marks: [], trackNote: null, soon: "It can be here any minute.", trackStatus: "ready", ...more } as unknown as Parameters<typeof TrackingPart>[0]["model"];
    return renderToString(createElement(TrackingPart, { model })).replace(/<!-- -->/g, "").replaceAll("&#x27;", "'");
  };
  it("says in plain words that one can be here any minute, when it comes, what it is and what to do, and whose estimate that is", async () => {
    const words = ["It can be here any minute.", tracks[0]!.time, tracks[0]!.plain.head, "If a tornado warning covers you, take cover at once", "Our estimate. Follow official warnings."];
    const plain = draw();
    expect(plain).not.toContain("<ul");
    expect(words.map((w) => plain.indexOf(w)).every((at, i, all) => at > (all[i - 1] ?? -1)), plain).toBe(true);
    expect(draw({ tracks: [], trackNote: "A storm is over you now." })).toMatch(/A storm is over you now\..*Follow official warnings\./);
    expect(draw({ tracks: [], opening: { kind: "quiet" } })).toBe("");
    await preloadPart(loadTracking);
    expect(draw()).toContain("<ul");
  });
});

describe("storm tracking next to a map", () => {
  afterEach(() => void Object.assign(useAppStore.getInitialState(), { radar: DEFAULT_RADAR }));

  it("says what the triangle on the map is, in the column and under a phone's map", () => {
    for (const size of ["column", "compact"] as const) {
      expect(page("TVS", { size })).toContain(KEY);
      expect(page("TVS", { size })).not.toContain(OPEN);
      expect(page("ETVS", { size })).toContain(OPEN);
      expect(page(null, { size })).not.toContain("riangle");
    }
  });
  it("doesn't where there's none: no map, one with a key of its own, or the triangles switched off", () => {
    for (const mapped of [false, "keyed"] as const) expect(page("TVS", { mapped })).not.toContain("riangle");
    useAppStore.getInitialState().radar = { ...DEFAULT_RADAR, showTvs: false };
    expect(page("TVS")).not.toContain("riangle");
  });
  it("doesn't say that the storm is dashed on the map while Radar has put its arrow away, and follows official warnings all the same", () => {
    const html = page("TVS");
    const spans = [...html.matchAll(/<span class="([^"]*group-data-later\/radar[^"]*)">(.*?)<\/span>/g)].map((m) => [m[1], m[2]!.replace(/<[^>]+>/g, "")]);
    expect(spans).toEqual([
      [expect.stringContaining("group-data-later/radar:invisible"), "Dashed on the map. Follow official warnings."],
      [expect.stringMatching(/^invisible .*group-data-later\/radar:visible$/), "Follow official warnings."],
    ]);
  });
  it("never lets the radar's time stand alone under a warning: first of all, it can be any minute", () => {
    const soon = "It can be here any minute.";
    for (const props of [{ size: "column" }, { size: "compact" }, { size: "minutes" }, { size: "minutes", glance: true }] as const) {
      const html = page("TVS", props, "en", soon);
      expect(html.indexOf(soon), JSON.stringify(props)).toBeGreaterThan(-1);
      expect(html.indexOf(soon), JSON.stringify(props)).toBeLessThan(html.search(/in \d+ min|<time/));
      expect(page("TVS", props)).not.toContain(soon);
    }
  });
  it("says what rotation means and what to do, never that there is a tornado, and points to the official warnings", () => {
    for (const tvs of ["TVS", "ETVS"] as const) {
      expect(page(tvs)).toContain("Radar-detected rotation.");
      expect(page(tvs).replaceAll("&#x27;", "'").match(/[^.>]*tornado[^.<]*/gi)!.map((x) => x.trim())).toEqual(["Most storms like it don't make a tornado", "If a tornado warning covers you, take cover at once"]);
      expect(page(tvs)).toContain("Follow official warnings.");
      expect(page(tvs, {}, "es")).toContain("Rotación detectada por el radar.");
      expect(page(tvs, {}, "es").match(/[^.>]*tornado[^.<]*/gi)!.map((x) => x.trim())).toEqual(["La mayoría de las tormentas así no producen un tornado", "Si un aviso de tornado cubre tu lugar, refúgiate de inmediato"]);
    }
  });
});

describe("a storm that turns but leads the page only for its rain or hail", () => {
  const cell = (id: string, km: number, more: Partial<StormCell>) =>
    ({ id: `GLD-${id}`, radar: "GLD", stormId: id, time: "2019-05-17T22:36:00Z", tvs: null, meso: 8, maxHailIn: 0, severeHailProb: 0, hailProb: 0, maxDbz: 52, topKft: 20, motion: { fromDeg: 225, speedKt: 40 }, ...destination(PLACE, 225, km), ...more }) as unknown as StormCell;
  const draw = (cells: StormCell[], warned = NONE) => {
    const say: Speaking = { t: translator("en"), units: { ...UNIT_PRESETS.imperial }, now: NOW, timeZone: "America/Chicago" };
    const [storms, turning] = [incomingStorms(cells, PLACE, NOW, warned), turningStorms(cells, PLACE, NOW, warned)];
    const opening = openingState({ place: PLACE, local: [], unknown: false, checkedAt: NOW, storms, turning }, say);
    const tracks = trackLines(trackingRows(storms, [], PLACE, say, turning, opening), PLACE, say);
    const model = { opening, tracks, marks: stormMarks(tracks, PLACE, NOW), trackNote: null, trackStatus: "ready", place: PLACE, say } as unknown as Parameters<typeof StormLead>[0]["model"];
    const text = (html: string) => html.replace(/<!-- -->/g, "").replaceAll("&#x27;", "'").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
    return { opening, tracks, lead: (size: "full" | "bar") => text(renderToString(createElement(StormLead, { model, size }))), list: text(renderToString(createElement(StormTracking, { model }))) };
  };
  const TURNS = "The radar sees it spinning.", CALM = "Most storms like it don't make a tornado.", ACT = "If a tornado warning covers you, take cover at once.";

  it("loses nothing its own line told: the heading's text has it, in the phone's bar over the radar too", () => {
    for (const more of [{}, { maxDbz: 54 }, { maxHailIn: 1, severeHailProb: 40, maxDbz: 48 }, { tvs: "TVS" as const, maxHailIn: 1, severeHailProb: 40, maxDbz: 48 }]) {
      const { opening, tracks, lead, list } = draw([cell("N1", 30, more)]);
      expect([opening.kind, saidByLead(opening, tracks), list]).toEqual(["storm", true, ""]);
      expect(opening.storm!.title).not.toContain("Rotating");
      for (const size of ["full", "bar"] as const) expect(lead(size)).toContain(`${TURNS} ${CALM}`);
      expect(lead("full")).toContain(ACT);
    }
  });
  it("says it once, over the list, when others are on their way", () => {
    const { lead, list } = draw([cell("N1", 30, {}), cell("N2", 45, { meso: null, maxDbz: 60 })]);
    expect(lead("bar")).toContain(TURNS);
    expect(list).not.toContain(TURNS);
    expect([lead("full"), lead("bar")].every((x) => x.includes(ACT))).toBe(true);
    expect(list).not.toContain(ACT);
    expect(list).not.toContain("Rotating storm");
  });
  it("is spoken of without the calm half where nobody knows of the warnings", () => {
    const { lead } = draw([cell("N1", 30, {})], { inside: () => false, clear: () => false });
    for (const size of ["full", "bar"] as const) {
      expect(lead(size)).toContain(TURNS);
      expect(lead(size)).not.toContain(CALM);
    }
  });
  it("says what to do under one that leads as rotating too, once, and nothing of it under a plain one", () => {
    const strong = cell("N3", 30, { tvs: "TVS", maxDbz: 60 });
    for (const cells of [[strong], [strong, cell("N4", 45, { tvs: "TVS", maxDbz: 60 })]]) {
      const { opening, lead, list } = draw(cells);
      expect(opening.storm!.title).toContain("Rotating storm about");
      for (const size of ["full", "bar"] as const) expect(lead(size).split(ACT)).toHaveLength(2);
      expect(list).not.toContain(ACT);
    }
    expect(draw([cell("N5", 30, { meso: null, maxDbz: 60 })]).lead("full")).not.toContain(ACT);
  });
});

it("in Radar's sheet puts what a storm without minutes brings under its time, not once under it and once beside it", () => {
  const line = (time: string) => ({ id: time, from: "arriving", at: NOW, minutes: 24, vague: true, time, detail: "", storm: { id: time }, plain: { head: "Storm with rain near you", rest: "" } });
  const model = { opening: { kind: "quiet" }, tracks: [line("Within the hour, maybe soon"), line("Within the hour")], marks: [], trackNote: null, soon: null, trackStatus: "ready" } as unknown as Parameters<typeof StormTracking>[0]["model"];
  const html = renderToString(createElement(StormTracking, { model, size: "minutes" }));
  expect(html.match(/<span class="[^"]*\bbasis-full\b[^"]*">Within the hour/g)).toHaveLength(2);
});
