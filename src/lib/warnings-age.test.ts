import { describe, expect, it } from "vitest";
import { addWords, translator } from "./i18n/core";
import { ES } from "./i18n/es";
import { knownAt, oldestSince, oldSince } from "./warnings-age";

const HERE = Date.UTC(2026, 11, 24, 2, 45);
const list = (minutesOld: number) => ({ data: { updated: new Date(HERE - minutesOld * 60_000).toISOString() }, dataUpdatedAt: HERE });

describe("how old the warnings are", () => {
  it("counts from when the list was made once it's older than any good day's", () => {
    for (const min of [0, 1, 2.9]) expect([oldSince(list(min)), knownAt(list(min))], `${min}`).toEqual([null, HERE]);
    expect([oldSince(list(4)), knownAt(list(4))]).toEqual([HERE - 4 * 60_000, HERE - 4 * 60_000]);
  });

  it("isn't fooled by a device whose clock is hours off, or by nothing at all", () => {
    for (const min of [-60, -4, 60, 24 * 60]) expect(oldSince(list(min)), `${min}`).toBeNull();
    expect(oldSince({ dataUpdatedAt: 0 })).toBeNull();
    expect(knownAt({ dataUpdatedAt: 0 })).toBe(0);
    expect(oldSince({ data: { updated: "?" }, dataUpdatedAt: HERE })).toBeNull();
  });

  it("goes by the oldest list on the screen, not by one left from earlier", () => {
    expect(oldestSince([list(1), list(4), list(5)], HERE)).toBe(HERE - 5 * 60_000);
    expect(oldestSince([list(1), { dataUpdatedAt: 0 }], HERE)).toBeNull();
    expect(oldestSince([list(5)], HERE + 30 * 60_000)).toBeNull();
  });

  it("is said in both languages", () => {
    addWords("es", ES);
    const text = "Warnings as of {time}, the weather service isn't answering";
    expect(translator("en")(text, { time: "8:41 PM" })).toBe("Warnings as of 8:41 PM, the weather service isn't answering");
    expect(translator("es")(text, { time: "a las 8:41 p. m." })).toBe("Avisos actualizados a las 8:41 p. m.; el servicio meteorológico no responde");
  });
});
