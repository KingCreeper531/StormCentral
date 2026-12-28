import { describe, expect, it } from "vitest";
import { HttpError } from "./api/http-error";
import { addWords, translator } from "./i18n/core";
import { ES, fillEs } from "./i18n/es";
import { knownAt, newest, oldestSince, oldSince, serviceSilent } from "./warnings-age";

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

  it("says nothing of a list the page kept because an older one came, until that's two minutes old", () => {
    const kept = (seconds: number) => oldestSince([{ data: { old: seconds }, dataUpdatedAt: HERE }], HERE);
    expect([kept(7), kept(65), kept(119)]).toEqual([null, null, null]);
    // What the server gives out for as old is 120 seconds at least.
    expect([kept(120), kept(300)]).toEqual([HERE - 120_000, HERE - 300_000]);
  });

  it("counts a list the page has kept while nobody gives a newer one, after as long as the server's", () => {
    const kept = (min: number, o: object = {}) => oldestSince([{ ...list(0), dataUpdatedAt: HERE - min * 60_000, error: new Error("403"), fetchStatus: "idle", ...o }], HERE);
    expect(kept(1.5)).toBeNull();
    expect(kept(3)).toBe(HERE - 3 * 60_000);
    // The last try went well.
    expect(kept(3, { error: null })).toBeNull();
    // Without a connection nobody can be asked, whatever the last one said: a phone in a dead spot had a red warning and no word of its age.
    for (const error of [null, new Error("Failed to fetch")]) expect(kept(3, { error, fetchStatus: "paused" })).toBe(HERE - 3 * 60_000);
    expect(kept(1.5, { error: null, fetchStatus: "paused" })).toBeNull();
    // They refused half a minute after the list came, and nobody has been asked since: that says nothing of now.
    expect(kept(3, { errorUpdatedAt: HERE - 2.5 * 60_000 })).toBeNull();
    expect(kept(3, { errorUpdatedAt: HERE - 0.5 * 60_000 })).toBe(HERE - 3 * 60_000);
  });

  it("blames the weather service only when somebody said so: with no word from anyone it may be the phone's own line", () => {
    const old = (o: object) => serviceSilent([{ data: {}, dataUpdatedAt: HERE - 5 * 60_000, fetchStatus: "idle", ...o }]);
    expect(old({ error: new HttpError("503", 503) })).toBe(true);
    for (const error of [new TypeError("Failed to fetch"), Object.assign(new Error("late"), { name: "TimeoutError" })]) expect(old({ error })).toBe(false);
    // Our server's old list; one kept on the device, while the first question hangs; our server's, and now it can't be reached either.
    expect(serviceSilent([{ data: { old: 300 }, dataUpdatedAt: HERE }])).toBe(true);
    expect(old({ data: { old: 1 } })).toBe(false);
    expect(old({ data: { old: 300 }, error: new TypeError("Failed to fetch") })).toBe(false);
    expect(serviceSilent([list(0)])).toBe(false);
  });

  it("is said in both languages", () => {
    addWords("es", ES, fillEs);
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
  // Nor does one of no known time: it can't tell what is new.
  expect(newest(archive, { ...before(1), data: { ...mine, listChanged: "" } }, HERE)).toBe(archive);
});

describe("a list from the archive, whose times are whole minutes", () => {
  const T = HERE;
  const at = (s: number) => new Date(T + s * 1000).toISOString();
  type List = { alerts: { sent: string; vtec: string }[]; listChanged?: string; from?: string; old?: number };
  const tornado = (sent: number, number = 45) => ({ sent: at(sent), vtec: `/O.NEW.KOUN.TO.W.00${number}.261224T0245Z-261224T0330Z/` });
  /** The page's list changed 10 seconds into the minute and got here 5 later; a minute on, the archive's comes. */
  const shown = (mine: List["alerts"], archive: List["alerts"], listChanged: number) => {
    const answer: List = { alerts: archive, listChanged: at(listChanged), from: "iem" };
    const list = newest<List>(answer, { data: { alerts: mine, listChanged: at(10) }, dataUpdatedAt: T + 15_000 }, T + 60_000);
    return list === answer ? "archive's" : list.alerts;
  };

  it("takes the page's place when it has a warning from the minute of that list which isn't in it: it may have been sent after", () => {
    expect(shown([], [tornado(0)], -30)).toBe("archive's");
    expect(shown([], [tornado(0)], 10)).toBe("archive's");
    expect(shown([tornado(-600, 44)], [tornado(-600, 44), tornado(0)], -30)).toBe("archive's");
  });

  it("doesn't when the page has that very warning, with its text", () => {
    const mine = [tornado(5)];
    expect(shown(mine, [tornado(0)], -30)).toBe(mine);
  });

  it("doesn't for one from before that minute: the page's list without it says that it's over", () => {
    const mine: List["alerts"] = [];
    expect(shown(mine, [tornado(-25 * 60)], -30)).toBe(mine);
  });

  it("does when the page has only an earlier message of the same warning", () => {
    expect(shown([tornado(-600)], [tornado(0)], -30)).toBe("archive's");
  });
});
