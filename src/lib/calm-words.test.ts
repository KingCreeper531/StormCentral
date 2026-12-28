import { beforeEach, describe, expect, it } from "vitest";
import { useAppStore } from "@/store/app-store";
import type { WeatherAlert } from "./api/types";
import { announceLonger, announceOver, type Held, type Lists } from "./calm-words";
import { translator } from "./i18n/core";
import { loadWords } from "./i18n/words";
import { announceNew, type Said } from "./opening-tracks";

const NOW = Date.UTC(2026, 4, 1, 22);
const PLACE = { name: "Norman, OK", lat: 35.2, lon: -97.4 };
const ms = (min: number) => NOW + min * 60_000;
const at = (min: number) => new Date(ms(min)).toISOString();
const alert = (event: string, more: object = {}) =>
  ({ id: event, event, tags: [], rank: 100, hazards: {}, source: "nws", severity: "Extreme", headline: null, areaDesc: "Cleveland, OK", description: "", instruction: null, sent: at(-10), effective: at(-10), expires: at(30), ends: at(30), references: [], motion: null, geometry: null, ...more }) as unknown as WeatherAlert;
const say = (min = 0, lang: "en" | "es" = "en") => ({ t: translator(lang), units: useAppStore.getState().units, now: ms(min), timeZone: "America/Chicago" }) as unknown as Parameters<typeof announceOver>[5];
const tornado = alert("Tornado Warning");
const flood = alert("Flash Flood Warning");

let held: Held;
let said: Said;
beforeEach(() => {
  held = new Map();
  said = { ends: {}, levels: {} };
});
/** What is told at a minute, of a list of the weather service made in that minute, or of `lists`. */
const tell = (alerts: WeatherAlert[], min: number, { lists = { nws: { at: ms(min), whole: true } }, lang = "en", beside }: { lists?: Lists; lang?: "en" | "es"; beside?: string } = {}) => announceOver(alerts, lists, held, said, PLACE, say(min, lang), beside);
/** With the alarm before it, as on the page. */
const both = (alerts: WeatherAlert[], min: number) => [announceNew(alerts, said, PLACE, say(min)), tell(alerts, min)];

describe("that a warning is over", () => {
  it("is said once", () => {
    expect(tell([tornado], 0)).toBeNull();
    expect(tell([], 1)).toBe("No longer in effect for Norman: Tornado Warning.");
    expect(tell([], 2)).toBeNull();
  });

  it("isn't said by a list that can't be had, is old, or is only a part, and nothing gets lost by it", () => {
    tell([tornado], 0);
    expect(tell([], 5, { lists: { nws: { at: ms(0), whole: true } } })).toBeNull();
    expect(tell([], 5, { lists: { nws: { at: ms(5), whole: false } } })).toBeNull();
    expect(tell([], 5, { lists: {} })).toBeNull();
    expect(tell([tornado], 6)).toBeNull();
    expect(tell([], 7)).toContain("Tornado Warning");
  });

  it("waits, when its time ran out, for a list from after its end", () => {
    tell([tornado, flood], 20);
    const more = alert("Flash Flood Warning", { ends: at(90), expires: at(90) });
    expect(tell([tornado, more], 31, { lists: { nws: { at: ms(22), whole: true } } })).toBeNull();
    expect(tell([more], 32)).toBe("No longer in effect for Norman: Tornado Warning. Still in effect: Flash Flood Warning.");
  });

  it("never sounds as if the danger were gone while another one holds", () => {
    tell([tornado, flood], 0);
    // The next tornado warning in the first one's place: the alarm says that, and nothing else is said.
    expect(tell([alert("Tornado Warning", { id: "next" }), flood], 1)).toBeNull();
    expect(tell([flood], 2)).toBe("No longer in effect for Norman: Tornado Warning. Still in effect: Flash Flood Warning.");
  });

  it("names one that is right beside the place now", () => {
    tell([tornado], 0);
    expect(tell([], 1, { beside: "Tornado Warning right beside Norman" })).toBe("No longer in effect for Norman: Tornado Warning. Tornado Warning right beside Norman.");
  });

  it("isn't said of one that only our server's early list had, but is once the place's own list has had it too", () => {
    const early = { ...tornado, early: true };
    tell([early], 0, { lists: {} });
    expect(tell([], 1)).toBeNull();
    tell([early], 2, { lists: {} });
    tell([tornado], 3);
    expect(tell([], 4)).toBe("No longer in effect for Norman: Tornado Warning.");
  });

  it("leaves out what was never said: a watch", () => {
    tell([alert("Tornado Watch")], 0);
    expect(tell([], 1)).toBeNull();
  });

  it("is in Spanish too", async () => {
    await loadWords("es");
    tell([tornado, flood], 0, { lang: "es" });
    expect(tell([flood], 1, { lang: "es" })).toBe("Ya no vigente en Norman: Aviso de tornado. Sigue vigente: Aviso de inundaciones repentinas.");
  });
});

describe("a warning of another country's service", () => {
  const theirs = alert("Severe Thunderstorm Warning", { id: "eccc-1", source: "eccc" });
  const us = { at: ms(20), whole: true };

  it("isn't over because its list can't be had, as in Toronto", () => {
    tell([theirs], 0, { lists: { eccc: { at: ms(0), whole: true } } });
    expect(tell([], 16, { lists: { nws: us, eccc: { at: ms(16), whole: false } } })).toBeNull();
    expect(tell([], 31, { lists: { nws: us, eccc: { at: ms(16), whole: false } } })).toBeNull();
    expect(tell([], 33, { lists: { eccc: { at: ms(33), whole: true } } })).toContain("No longer in effect");
  });

  it("isn't over because the list that Radar left behind got old, as in Berlin and Detroit", () => {
    for (const source of ["dwd", "eccc"]) {
      held.clear();
      tell([alert("Tornado Warning", { source })], 0, { lists: { nws: { at: ms(0), whole: source === "eccc" }, [source]: { at: ms(0), whole: true } } });
      expect(tell([], 11, { lists: { nws: { at: ms(11), whole: source === "eccc" }, [source]: { at: ms(0), whole: true } } }), source).toBeNull();
    }
  });
});

describe("a warning that is lowered but still on", () => {
  const storm = (threat: string) => alert("Severe Thunderstorm Warning", { tags: [threat] });

  it("is told once, also where only our server's early list has the weaker one", () => {
    tell([storm("DESTRUCTIVE")], 0);
    const weaker = { ...storm("CONSIDERABLE"), early: true };
    expect(tell([weaker], 1)).toMatch(/Move indoors now\.$/);
    for (const min of [2, 3, 4, 5]) expect(tell([weaker], min)).toBeNull();
    held.clear();
    tell([alert("Tornado Warning", { tags: ["TORNADO EMERGENCY"] })], 6);
    expect(tell([{ ...tornado, early: true }], 7)).toMatch(/^No longer in effect for Norman: Tornado Emergency\./);
    for (const min of [8, 9]) expect(tell([{ ...tornado, early: true }], min)).toBeNull();
  });

  it("isn't over: what to do now is told, and when it goes back up that's told as new", () => {
    expect(both([storm("DESTRUCTIVE")], 0)[0]).toMatch(/Severe Thunderstorm Warning.*Take cover now\./);
    expect(both([storm("CONSIDERABLE")], 1)).toEqual([null, expect.stringMatching(/^Severe Thunderstorm Warning until .* Move indoors now\.$/)]);
    expect(both([storm("CONSIDERABLE")], 2)).toEqual([null, null]);
    expect(both([storm("DESTRUCTIVE")], 3)).toEqual([expect.stringMatching(/Take cover now\./), null]);
    expect(both([storm("DESTRUCTIVE")], 4)).toEqual([null, null]);
    expect(both([], 5)[1]).toBe("No longer in effect for Norman: Severe Thunderstorm Warning.");
  });

  it("says its new end once, when it's lowered and lasts longer at the same time", () => {
    both([storm("DESTRUCTIVE")], 0);
    const longer = alert("Severe Thunderstorm Warning", { tags: ["CONSIDERABLE"], ends: at(60), expires: at(60) });
    expect(both([longer], 1)[1]).toMatch(/^Severe Thunderstorm Warning until .* Move indoors now\.$/);
    expect(announceLonger([longer], said, PLACE, say(1))).toBeNull();
  });

  it("isn't told as lowered while the worse one's list can't be had, as at the border", () => {
    const theirs = alert("Severe Thunderstorm Warning", { id: "eccc-1", source: "eccc", tags: ["DESTRUCTIVE"] });
    const ours = alert("Severe Thunderstorm Warning", { id: "us", ends: at(90), expires: at(90) });
    const lists = (min: number, eccc: number, whole: boolean): Lists => ({ nws: { at: ms(min), whole: true }, eccc: { at: ms(eccc), whole } });
    tell([theirs, ours], 0, { lists: lists(0, 0, true) });
    expect(tell([ours], 16, { lists: lists(16, 16, false) })).toBeNull();
    expect(tell([ours], 31, { lists: lists(31, 0, true) })).toBeNull();
    expect(tell([ours], 33, { lists: lists(33, 33, true) })).toMatch(/Move indoors now\.$/);
    // Nor as over, when ours ends first.
    held.clear();
    tell([theirs, ours], 0, { lists: lists(0, 0, true) });
    expect(tell([], 91, { lists: lists(91, 16, false) })).toBeNull();
    expect(tell([], 92, { lists: lists(92, 92, true) })).toContain("No longer in effect");
  });

  it("isn't told as lowered by a list that lacks some, or by the one it was seen in", () => {
    const [worse, plain] = [storm("DESTRUCTIVE"), alert("Severe Thunderstorm Warning", { id: "plain" })];
    tell([worse, plain], 5);
    expect(tell([plain], 6, { lists: { nws: { at: ms(6), whole: false } } })).toBeNull();
    expect(tell([plain], 7, { lists: { nws: { at: ms(4), whole: true } } })).toBeNull();
    expect(tell([plain], 8)).toMatch(/Move indoors now\.$/);
  });

  it("knows of one that turned red while the other country's list was lost", () => {
    const theirs = alert("Severe Thunderstorm Warning", { id: "eccc-1", source: "eccc" });
    const lists = (min: number, eccc: number): Lists => ({ nws: { at: ms(min), whole: true }, eccc: { at: ms(eccc), whole: eccc === min } });
    tell([theirs, storm("CONSIDERABLE")], 0, { lists: lists(0, 0) });
    expect(tell([storm("DESTRUCTIVE")], 2, { lists: lists(2, 0) })).toBeNull();
    expect(tell([storm("CONSIDERABLE")], 4, { lists: lists(4, 4) })).toMatch(/Move indoors now\.$/);
  });

  it("names the plain one when an emergency goes back to it, and says the emergency again when it comes back", () => {
    const emergency = alert("Flash Flood Warning", { tags: ["FLASH FLOOD EMERGENCY"] });
    expect(both([emergency], 0)[0]).toContain("Flash Flood Emergency");
    expect(both([flood], 1)[1]).toBe("No longer in effect for Norman: Flash Flood Emergency. Still in effect: Flash Flood Warning.");
    expect(both([flood], 2)[1]).toBeNull();
    expect(both([emergency], 3)[0]).toContain("Flash Flood Emergency");
  });
});

it("says a warning anew that comes back after its end was told", () => {
  expect(both([tornado], 0)[0]).toContain("Take cover now");
  expect(both([], 1)[1]).toContain("No longer in effect");
  expect(both([tornado], 2)[0]).toContain("Take cover now");
});
