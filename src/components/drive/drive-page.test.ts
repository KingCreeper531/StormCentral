import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Stretch, StretchAlert, Trip, TripWarning } from "@/lib/drive/trip";
import { TripView } from "./drive-page";

vi.mock("next/navigation", () => ({ usePathname: () => "/drive", useRouter: () => ({ push: () => {} }) }));

const NOW = Date.UTC(2026, 4, 24, 20);
const HOUR = 3_600_000;
const stretch = (from: number, warned: StretchAlert[] = []): Stretch => ({ from, to: from + 1800, fromKm: from / 40, toKm: from / 40 + 45, start: "Norman, OK", end: "Moore, OK", zone: "America/Chicago", kinds: [], iceNearby: false, low: 20, high: 24, warned });
const calm: Trip = {
  leave: NOW, seconds: 3600, km: 90, roads: ["I 35"], off: [0, 0], around: [], unchecked: [], zones: ["America/Chicago", "America/Chicago"], stretches: [stretch(0), stretch(1800)], worst: null, cold: false, thunderUnknown: false, run: NOW - 3 * HOUR,
  warnings: [], now: [], over: [], reported: [], flooding: null, incomplete: false, abroad: [], checked: NOW, age: 0, times: Array.from({ length: 13 }, (_, i) => ({ leave: NOW + i * HOUR, score: i ? 0 : 12, warned: false })), better: 1,
};
const warning = (event: string, act: boolean): TripWarning => ({ event, tags: [], act, ends: NOW + HOUR, zone: "America/Chicago", parts: [{ from: 45, to: 90 }] });
const on = (event: string, act: boolean, then = true): StretchAlert => ({ event, act, then, whole: true });
const draw = (trip: Partial<Trip>, now = NOW, aged = false) => renderToStaticMarkup(createElement(TripView, { trip: { ...calm, ...trip }, from: "Norman, OK", to: "Dallas, TX", now, aged, onLeave: () => {}, onAgain: () => {} })).replace(/&#x27;/g, "'");
/** What may only stand there when every warning is known and none is out. */
const NONE = /has no warnings, watches or advisories out|The forecast has no ice/;
const BETTER = /Leaving at .* instead|clearly less bad/;
const GO = /No other time in the next 12 hours is clearly better|None of the times the forecast reaches/;

describe("the weather along a drive", () => {
  it("says none, and which time is better, when everything is known", () => {
    expect(draw({})).toMatch(NONE);
    expect(draw({})).toMatch(BETTER);
    expect(draw({})).not.toMatch(/var\(--color-(warn|caution)\)/);
  });

  it("never when some warnings couldn't be checked, none could, the way leaves the country, or the list is more than 10 minutes old", () => {
    for (const [trip, now, why] of [[{ incomplete: true }, NOW, /Some warnings couldn't be checked/], [{ incomplete: true, checked: null }, NOW, /The warnings couldn't be checked\./], [{ abroad: ["Canada"] }, NOW, /Part of the way is in Canada/], [{}, NOW + 11 * 60_000, /The warnings are from/]] as [Partial<Trip>, number, RegExp][])
      for (const better of [1, null]) {
        const html = draw({ ...trip, better }, now);
        expect(html).toMatch(why);
        expect(html).toMatch(/one may also be out where none is shown/);
        for (const calmWords of [NONE, BETTER, GO, /No rain, snow or ice/]) expect(html).not.toMatch(calmWords);
        // Before the forecast.
        expect(html.indexOf("Warnings where you'd be")).toBeLessThan(html.indexOf("Norman, OK to Dallas, TX"));
      }
    expect(draw({ incomplete: true, checked: null })).not.toMatch(/Checked at/);
    // Nor that warnings are checked on the stretch without a road, when that's the one abroad.
    expect(draw({ off: [0, 40] })).toMatch(/only warnings are checked there/);
    expect(draw({ off: [0, 40], abroad: ["Canada"] })).not.toMatch(/only warnings are checked there/);
  });

  it("knows an old list also where the device's clock is slow", () => {
    const html = draw({}, NOW - HOUR, true);
    expect(html).toMatch(/The warnings are from/);
    for (const calmWords of [NONE, BETTER, GO]) expect(html).not.toMatch(calmWords);
  });

  it("names a watch or a flood warning that's out now, though it's set to end before they'd be there", () => {
    for (const event of ["Tornado Watch", "Flood Warning"]) {
      const html = draw({ over: [warning(event, false)], stretches: [stretch(0, [on(event, false, false)]), stretch(1800)], better: null });
      expect(html).toContain(`Out on this way now, but set to end before you'd be there: ${event} until 4:00 PM. That can be extended.`);
      expect(html).toContain(`${event}, right now`);
      expect(html).not.toMatch(/Don't drive into it/);
      for (const calmWords of [NONE, BETTER, GO]) expect(html).not.toMatch(calmWords);
    }
  });

  it("draws a stretch under a warning in its own colour, with its name and without calm words", () => {
    const html = draw({ warnings: [warning("Tornado Warning", true)], stretches: [stretch(0), stretch(1800, [on("Tornado Warning", true)])], better: null });
    const rows = html.split("<ol>")[1]!.split("<li").slice(1);
    expect(rows[0]).toMatch(/No rain, snow or ice/);
    expect(rows[1]).toMatch(/background:var\(--color-warn\).*Tornado Warning/);
    expect(rows[1]).not.toMatch(/No rain, snow or ice|color-line-strong/);
    expect(html).not.toMatch(NONE);
    expect(draw({ stretches: [stretch(0, [on("Winter Storm Warning", false)]), stretch(1800)] })).toMatch(/background:var\(--color-caution\)/);
  });

  it("gives no go-ahead while a tornado warning is out on the way, whenever they'd be there", () => {
    for (const better of [1, null]) {
      const html = draw({ now: [warning("Tornado Warning", true)], stretches: [stretch(0), stretch(1800, [on("Tornado Warning", true, false)])], better: null, times: calm.times.map((x) => ({ ...x, score: better ? x.score : 0 })) });
      expect(html).toMatch(/Tornado Warning, right now/);
      expect(html).toMatch(/A warning to act on is out/);
      for (const calmWords of [NONE, BETTER, GO]) expect(html).not.toMatch(calmWords);
    }
  });

  it("marks a time of leaving under a warning, whatever its bar shows", () => {
    const html = draw({ warnings: [warning("Winter Storm Warning", false)], better: null, times: calm.times.map((x, i) => ({ ...x, score: 0, warned: i < 3 })) });
    expect(html.match(/warnings, watches or advisories in effect</g) ?? html.match(/warnings, watches or advisories in effect/g)).toHaveLength(3);
    expect(html).toMatch(/whatever the bar shows/);
    expect(html).toMatch(/The bars show the forecast alone/);
  });

  it("names an emergency, and a particularly dangerous situation in full", () => {
    expect(draw({ now: [{ ...warning("Tornado Warning", true), tags: ["PDS"] }], better: null })).toMatch(/Tornado Warning: particularly dangerous situation/);
    expect(draw({ now: [warning("Tornado Emergency", true)], better: null })).toMatch(/Tornado Emergency/);
  });

  it("tells what airports report now before the forecast, and calls nothing calm or better beside freezing rain", () => {
    const html = draw({ reported: [{ kind: "ice", town: "Norman", at: NOW - 600_000, zone: "America/Chicago", km: 20, away: 3 }], stretches: [stretch(0), stretch(1800)], worst: null });
    expect(html.indexOf("Freezing rain at Norman")).toBeLessThan(html.indexOf("Norman, OK to Dallas, TX"));
    expect(html).toMatch(/Freezing rain at Norman, right now/);
    expect(html).toMatch(/Freezing rain is reported on the way right now/);
    for (const calmWords of [/The forecast has no ice/, BETTER, GO, /No rain, snow or ice/]) expect(html).not.toMatch(calmWords);
  });

  it("names the airports nearest to the road, one of each kind at least, and says how many more there are", () => {
    const ice = (town: string, km: number, away: number) => ({ kind: "ice" as const, town, at: NOW, zone: "America/Chicago", km, away });
    const html = draw({ reported: [ice("A", 5, 30), ice("B", 10, 2), ice("C", 20, 3), ice("D", 30, 4), ice("E", 40, 5), ice("F", 44, 35), { ...ice("G", 12, 8), kind: "snow" }], stretches: [stretch(0), stretch(1800)], worst: null });
    const list = html.slice(0, html.indexOf("<ol>"));
    expect(["A", "B", "C", "D", "E", "F"].filter((x) => list.includes(`Freezing rain at ${x}`))).toEqual(["B", "C", "D", "E"]);
    expect(list).toMatch(/Snow, not light, at G/);
    expect(list).toMatch(/And 2 more airports beside the way/);
    // On a stretch the nearest of each kind.
    expect(html.slice(html.indexOf("<ol>")).match(/Freezing rain at \w|Snow, not light, at \w/g)).toEqual(["Freezing rain at B", "Snow, not light, at G"]);
  });

  it("names roads that go under water below a flash flood warning, and never as if they were all", () => {
    const road = { road: "FM 485", creek: "Elm Creek", rate: 3, km: 32.2 };
    const html = draw({ now: [warning("Flash Flood Warning", true)], flooding: { roads: [road], more: false }, better: null });
    expect(html).toMatch(/Goes under water in some floods: FM 485 at Elm Creek/);
    expect(html).toMatch(/Only some of the roads that flood are known/);
    expect(draw({ now: [warning("Flash Flood Warning", true)], flooding: { roads: [], more: false }, better: null })).toMatch(/Any road under a flash flood warning can go under water\. Turn around/);
    expect(draw({})).not.toMatch(/under water/);
  });
});
