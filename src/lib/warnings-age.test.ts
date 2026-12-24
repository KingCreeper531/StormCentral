import { describe, expect, it } from "vitest";
import { addWords, translator } from "./i18n/core";
import { ES } from "./i18n/es";
import { knownAt, newest, oldestSince, oldSince } from "./warnings-age";

const HERE = Date.UTC(2026, 11, 24, 2, 45);
const list = (minutesOld: number) => ({ data: { updated: "whatever", ...(minutesOld && { old: minutesOld * 60 }) }, dataUpdatedAt: HERE });

describe("how old the warnings are", () => {
  it("is what the server says, counted back from when the list got here", () => {
    expect([oldSince(list(0)), knownAt(list(0))]).toEqual([null, HERE]);
    expect([oldSince(list(4)), knownAt(list(4))]).toEqual([HERE - 4 * 60_000, HERE - 4 * 60_000]);
  });

  it("isn't fooled by a device whose clock is off, by minutes or hours, or by nothing at all", () => {
    for (const min of [-240, -5, 5, 240]) expect(oldSince({ data: { updated: new Date(HERE + min * 60_000).toISOString() } as object, dataUpdatedAt: HERE }), `${min}`).toBeNull();
    expect(oldSince({ dataUpdatedAt: 0 })).toBeNull();
    expect(knownAt({ dataUpdatedAt: 0 })).toBe(0);
  });

  it("never puts an older list in the place of a newer one, and says how old that has become", () => {
    const mine = { alerts: ["new"] as string[] };
    const before = { data: mine as typeof mine & { old?: number }, dataUpdatedAt: HERE - 90_000 };
    expect(newest({ alerts: ["over"], old: 240 }, before, HERE)).toEqual({ alerts: ["new"], old: 90 });
    // Again a minute later, going by when it was made and not by when it was kept.
    expect(newest({ alerts: ["over"], old: 300 }, { data: { ...mine, old: 90 }, dataUpdatedAt: HERE }, HERE + 60_000)).toEqual({ alerts: ["new"], old: 150 });
    // The same list again, a new one, and the first one there is.
    for (const [answer, was] of [[{ alerts: ["a"], old: 120 }, before], [{ alerts: ["a"] }, before], [{ alerts: ["a"], old: 240 }, undefined]] as const) expect(newest({ ...answer, alerts: ["a"] }, was, HERE)).toMatchObject({ alerts: ["a"] });
  });

  it("goes by the oldest list on the screen, not by one left from earlier", () => {
    expect(oldestSince([list(0), list(4), list(5)], HERE)).toBe(HERE - 5 * 60_000);
    expect(oldestSince([list(0), { dataUpdatedAt: 0 }], HERE)).toBeNull();
    expect(oldestSince([list(5)], HERE + 30 * 60_000)).toBeNull();
  });

  it("is said in both languages", () => {
    addWords("es", ES);
    const text = "Warnings as of {time}, the weather service isn't answering";
    expect(translator("en")(text, { time: "8:41 PM" })).toBe("Warnings as of 8:41 PM, the weather service isn't answering");
    expect(translator("es")(text, { time: "a las 8:41 p. m." })).toBe("Avisos actualizados a las 8:41 p. m.; el servicio meteorológico no responde");
  });
});

it("a list with the warnings' texts stays for two minutes before an archive's takes its place, unless that has a new warning", () => {
  const sent = (min: number) => ({ sent: new Date(HERE + min * 60_000).toISOString() });
  const listChanged = new Date(HERE - 3 * 60_000).toISOString();
  type List = { alerts: { sent: string }[]; listChanged: string; from?: string; old?: number };
  const mine: List = { alerts: [sent(-20)], listChanged };
  const archive: List = { ...mine, from: "iem" };
  const before = (min: number) => ({ data: mine, dataUpdatedAt: HERE - min * 60_000 });
  expect(newest(archive, before(1), HERE)).toEqual({ ...mine, old: 60 });
  expect(newest(archive, before(2.5), HERE)).toBe(archive);
  const news = { ...archive, alerts: [sent(-20), sent(-1)] };
  expect(newest(news, before(1), HERE)).toBe(news);
  expect(newest(archive, { data: archive, dataUpdatedAt: HERE - 60_000 }, HERE)).toBe(archive);
});
