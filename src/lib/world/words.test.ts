import { describe, expect, it } from "vitest";
import "../i18n/all";
import { translator } from "../i18n/core";
import type { WorldWarning } from "./types";
import { headOf, asksOf, DANGER_WARNING, leadsWith, levelOf, shortTells, tellsText, titleOf, whenOf } from "./words";

const [en, es] = [translator("en"), translator("es")];
const NOW = Date.parse("2026-12-28T20:00:00Z");
const rain = { danger: "rain", names: { es: "lluvia tormenta eléctrica" }, level: null, severity: "Extreme", asks: ["Evacuate", "Shelter", "Monitor"], begins: null, ends: null } as unknown as WorldWarning;

describe("words for other countries' warnings", () => {
  it("every danger has its Spanish", () => {
    for (const danger of Object.keys(DANGER_WARNING) as (keyof typeof DANGER_WARNING)[]) expect([danger, titleOf({ danger }, es)]).not.toEqual([danger, titleOf({ danger }, en)]);
  });
  it("nobody is sent anywhere before it begins", () => {
    expect(asksOf(rain, NOW, en)).toBe("Some people have to leave: read who in the text. Get to a safe place. Keep checking for updates.");
    expect(asksOf({ ...rain, begins: "2026-12-29T00:00:00Z" }, NOW, en)).toBe("Get ready. Keep checking for updates.");
    expect(asksOf({ ...rain, begins: "2026-12-29T00:00:00Z" }, NOW, es)).toBe("Prepárate. Sigue pendiente de las actualizaciones.");
  });
  it("a Spanish issuer's own name leads in Spanish, and anybody's where ours says nothing", () => {
    expect(leadsWith(rain, {}, es)).toMatchObject({ own: true, name: "lluvia tormenta eléctrica" });
    expect(leadsWith(rain, {}, en).own).toBe(false);
    expect(leadsWith({ ...rain, danger: "other" }, {}, en).own).toBe(true);
    expect(leadsWith({ ...rain, names: { en: "Severe Thunderstorm Watch" } }, { ownTitle: true }, en).own).toBe(true);
  });
  it("a severity is always said to be the issuer's, and no end is never endless", () => {
    expect(levelOf(rain, "INAMHI", en)).toBe("Severity by INAMHI: extreme");
    expect(whenOf(rain, "America/Guayaquil", NOW, es)).toBe("No indica hora de fin");
    expect(whenOf({ ...rain, endUnclear: true }, "America/Guayaquil", NOW, en)).toBe("The end isn't clear. It may still be on.");
  });
  it("what isn't known never reads as none", () => {
    const say = (tells: Parameters<typeof tellsText>[0]["tells"]) => tellsText({ tells, issuer: "X" }, NOW, en);
    // New Zealand's on Dec 29, 2026, minutes after its only warning had ended.
    expect(say({ is: "quiet", asOf: NOW, newestAt: null })).toBe("The list of X is empty right now. That doesn't mean there are no warnings.");
    expect(say({ is: "quiet", asOf: NOW, newestAt: NOW - 31 * 86_400_000 })).toBe("Nothing has come from X for a long time. That doesn't mean there are no warnings.");
    expect(say({ is: "old", asOf: NOW - 3_600_000 })).toContain("There may be newer ones");
    expect(say({ is: "silent" })).toBe("We can't get the warnings of X right now.");
    expect(say({ is: "looking" })).toBe("Getting the warnings of X. There may be some.");
  });
  it("the map's key names a list that is old, missing or not whole, and is quiet about the others", () => {
    const say = (tells: Parameters<typeof shortTells>[0]["tells"], t = en) => shortTells({ tells }, NOW, t);
    expect(say({ is: "old", asOf: NOW - 3 * 3_600_000 })).toBe("list from 3 hr ago");
    expect(say({ is: "silent" }, es)).toBe("sin lista por ahora");
    expect(say({ is: "quiet", asOf: NOW, newestAt: null }, es)).toBe("su lista está vacía");
    expect(say({ is: "partial", asOf: NOW, unread: true, undrawn: true })).toBe("some couldn't be read");
    expect(say({ is: "partial", asOf: NOW, unread: false, undrawn: true, sea: true })).toBe("those for the sea only in words");
    expect(say({ is: "whole", asOf: NOW })).toBeNull();
  });
});

it("a headline is a title without the times a program wrote behind it, and else as it came", () => {
  expect(headOf("Storm, gult nivå, Slettnes fyr - Vardø, 2026-12-27T10:00:00+00:00, 2026-12-29T09:00:00+00:00")).toBe("Storm, gult nivå, Slettnes fyr - Vardø");
  for (const as of ["Severe icing on ships, orange level, A2, 29 December 21:00 UTC to 30 December 10:00 UTC.", "Status Red - Wind warning for Cork", "From 2026-12-27T10:00:00+00:00 on: storm", "Status Red - Wind until 2026-12-28T00:00:00Z", "Aviso hasta el 2026-12-30T18:00:00Z", "2026-12-27T10:00:00+00:00"]) expect(headOf(as)).toBe(as);
});
