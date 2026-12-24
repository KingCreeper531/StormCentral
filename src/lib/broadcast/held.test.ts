import { describe, expect, it } from "vitest";
import { translator } from "../i18n";
import { heldOldStorm, keepPicture, readyToKeep } from "./held";
import { DEFAULT_LOOK } from "./look";
import { airModel, type AirInput } from "./model";

/** 5:40 PM CDT, May 17, 2019, and a day of 2026. */
const THEN = Date.parse("2019-05-17T22:40:00Z");
const TODAY = Date.parse("2026-06-01T20:00:00Z");
const said = (now: number, sign: AirInput["sign"]): AirInput => ({
  t: translator("en"),
  timeZone: "America/Chicago",
  now,
  dark: false,
  sign,
  station: { name: "Storm Central", tagline: "", accent: "#1d3055" },
  parts: { bug: true, clock: true, counts: true, lower: true, ticker: true },
  look: DEFAULT_LOOK,
  radar: { family: "reflectivity", tileUrl: null, frame: { time: now, kind: "radar" }, frames: [] },
  warnings: [],
  state: "ready",
  lead: null,
  place: "Culbertson, NE",
  nearby: { warnings: 0, other: null, all: true, covered: true },
  turn: 0,
});
const live = said(TODAY, "live");
const replay = said(THEN, "replay");
/** What viewers see after each of these moments, one after another. */
const watch = (...moments: { held: boolean; ready?: boolean; said: AirInput }[]) => {
  let kept: AirInput | null = null;
  for (const m of moments) kept = keepPicture(kept, { ready: true, ...m });
  return airModel(kept ?? moments.at(-1)!.said);
};

describe("a picture that is held", () => {
  it("of an old storm says REPLAY with its date, also after going back to live underneath", () => {
    const m = watch({ held: true, said: replay }, { held: true, said: live });
    expect(m.sign).toMatchObject({ word: "REPLAY", detail: "May 17, 2019" });
    expect(m.clock!.date).toBe("Fri, May 17, 2019");
  });
  it("of now stays that when an old storm starts underneath", () => {
    const m = watch({ held: true, said: live }, { held: true, said: replay });
    expect(m.sign).toMatchObject({ word: "PICTURE HELD" });
    expect(JSON.stringify(m)).not.toContain("2019");
  });
  it("goes on with what's underneath once it's let go", () => {
    expect(watch({ held: true, said: replay }, { held: false, said: live }).live).toEqual({ word: "LIVE", on: true });
    expect(watch({ held: true, said: live }, { held: false, said: replay }).sign).toMatchObject({ word: "REPLAY" });
  });
  it("isn't an empty one: a window that opens meanwhile holds once its map, radar and warnings are there", () => {
    const empty: AirInput = { ...live, sign: null, state: "loading", radar: { ...live.radar!, frame: null } };
    expect(keepPicture(null, { held: true, ready: false, said: empty })).toBeNull();
    const m = watch({ held: true, ready: false, said: empty }, { held: true, said: live }, { held: true, ready: false, said: empty });
    expect(m.sign).toMatchObject({ word: "PICTURE HELD" });
    expect(m.radar!.label).toContain("Radar 3:00 PM");
  });
  it("that opens while it's held waits for the newest scan, not the loop's first", () => {
    const opened = { whole: true, ran: false, playing: true, newest: TODAY };
    expect(readyToKeep({ ...opened, frame: TODAY - 30 * 60_000 })).toBe(false);
    expect(readyToKeep({ ...opened, frame: TODAY })).toBe(true);
    // A paused loop never gets there, and without radar there is no scan to wait for.
    expect(readyToKeep({ ...opened, playing: false, frame: TODAY - 30 * 60_000 })).toBe(true);
    expect(readyToKeep({ ...opened, frame: null, newest: null })).toBe(true);
    // Held by hand: that very moment, whichever scan it is.
    expect(readyToKeep({ ...opened, ran: true, frame: TODAY - 30 * 60_000 })).toBe(true);
    expect(readyToKeep({ ...opened, whole: false, ran: true, frame: TODAY })).toBe(false);
  });
});

describe("an old storm, for the controls", () => {
  it("is on air until the picture that shows it is let go", () => {
    expect(heldOldStorm({ held: false, heldReplay: false, archived: true })).toBe("on");
    expect(heldOldStorm({ held: true, heldReplay: true, archived: true })).toBe("on");
    expect(heldOldStorm({ held: true, heldReplay: true, archived: false })).toBe("held");
    expect(heldOldStorm({ held: false, heldReplay: false, archived: false })).toBeNull();
  });
  it("that starts under a held picture of now only comes next", () => {
    expect(heldOldStorm({ held: true, heldReplay: false, archived: true })).toBe("next");
    expect(heldOldStorm({ held: true, heldReplay: false, archived: false })).toBeNull();
  });
});
