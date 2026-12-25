import { describe, expect, it } from "vitest";
import { translator } from "../i18n";
import "../i18n/all";
import { PLACE_CREDITS } from "./credits";
import { KINDS } from "./format";
import { MISSING } from "./gaps";
import { type Gap, type PlaceKind, PLACES_CREDIT } from "./places";
import { SHOWN_KINDS } from "./kinds";

describe("PLACE_CREDITS", () => {
  it("names a source for the people and for every kind of place, with the page its words are from", () => {
    for (const what of ["people", ...KINDS] as const) expect(PLACE_CREDITS.some((c) => c.of.includes(what)), what).toBe(true);
    for (const c of PLACE_CREDITS) {
      expect(c.short && c.credit && c.licenses.length, c.short).toBeTruthy();
      for (const url of [c.page, ...c.licenses.map((l) => l.url)]) if (url) expect(new URL(url).protocol, c.short).toBe("https:");
    }
  });

  it("has everything a Creative Commons license asks for: the credit, the license's address, and that something was changed", () => {
    const cc = PLACE_CREDITS.filter((c) => c.licenses.some((l) => l.name.startsWith("CC BY")));
    expect(cc.length).toBeGreaterThan(0);
    for (const c of cc) expect(c.licenses.every((l) => l.url) && c.changes, c.short).toBeTruthy();
  });

  it("says of which states a list has nothing, or only a part", () => {
    const names: Record<string, string> = { MI: "Michigan", PA: "Pennsylvania", GA: "Georgia", WA: "Washington State", HI: "Hawaii", DC: "Washington, D.C.", PR: "Puerto Rico" };
    const list: Record<Gap, PlaceKind> = { assistedLiving: "care", mobileHomes: "mobileHomes", privateSchools: "school" };
    for (const [state, gaps] of Object.entries(MISSING))
      for (const gap of gaps) expect(PLACE_CREDITS.some((c) => c.of.includes(list[gap]) && c.gaps?.includes(names[state]!)), `${state} ${gap}`).toBe(true);
  });

  it("have their gaps and changes in Spanish too", () => {
    for (const c of PLACE_CREDITS) for (const words of [c.gaps, c.changes]) if (words) expect(translator("es")(words), words).not.toBe(words);
  });

  it("are all named in the corner of the map, when they have something that is shown there", () => {
    for (const c of PLACE_CREDITS) if (c.of.some((what) => what !== "people" && SHOWN_KINDS.includes(what))) expect(PLACES_CREDIT).toContain(c.short.replace("&", "&amp;"));
  });
});
