import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readHongKong, readMalaysia } from "./plain";
import { sourceOf } from "./sources";

const json = (name: string) => JSON.parse(readFileSync(path.join(import.meta.dirname, "fixtures", `${name}.json`), "utf8"));
const at = (iso: string) => Date.parse(iso);

describe("Hong Kong's, by the examples in its documentation (none was out when this was written)", () => {
  const hk = sourceOf("hk")!;
  const { warnsum, warningInfo } = json("hk-documentation");
  const NOON = at("2020-09-24T12:00:00+08:00");
  const read = (sum: object, info: object = warningInfo, now = NOON) => readHongKong([sum, {}, info, {}], hk, now);

  it("has the signal in the name, its own text, and an end only where one is given", () => {
    const { out, unread, newestAt } = read(warnsum);
    expect([unread, out.length]).toEqual([0, 12]);
    expect(newestAt).toBe(at("2020-09-24T14:10:00+08:00"));
    const by = (danger: string) => out.filter((o) => o.warning.danger === danger).map((o) => o.warning);
    expect(by("rain")[0]).toMatchObject({ names: { en: "Rainstorm Warning Signal: Red" }, level: { color: "#e53935" }, sent: "2020-09-24T03:15:00.000Z", ends: null, area: null });
    expect(by("thunderstorm")[0]).toMatchObject({ ends: "2020-09-24T11:30:00.000Z" });
    expect(by("cyclone").map((w) => w.names.en).sort()).toEqual(["Pre-no.8 Special Announcement", "Tropical Cyclone Warning Signal: Strong Wind Signal No. 3"]);
    expect(out.find((o) => o.warning.danger === "tsunami")!.words[0]!.description).toContain("Stay away from shores");
    expect(out.some((o) => o.warning.leads)).toBe(false);
  });
  it("drops what is cancelled or over, and leads with a black rainstorm", () => {
    expect(read({ WL: { ...warnsum.WL, actionCode: "CANCEL" }, WTS: warnsum.WTS }, {}, at("2020-09-24T20:00:00+08:00"))).toMatchObject({ out: [], unread: 0 });
    expect(read({ WRAIN: { ...warnsum.WRAIN, code: "WRAINB", type: "Black" } }, {}).out[0]!.warning).toMatchObject({ leads: true, names: { en: "Rainstorm Warning Signal: Black" } });
  });
  it("is empty only when it says so, and what it can't read counts", () => {
    expect(read({}, {})).toEqual({ out: [], unread: 0, newestAt: null });
    for (const bad of [[], null, "busy"]) expect(() => readHongKong([bad, {}, {}, {}], hk, NOON)).toThrow();
    expect(read({ WL: { ...warnsum.WL, issueTime: "?" }, WHOT: { ...warnsum.WHOT, actionCode: "NEW" } }, {})).toMatchObject({ out: [], unread: 2 });
  });
});

describe("Malaysia's", () => {
  const my = sourceOf("my")!;
  const list = json("my-warnings");
  const NOW = at("2026-12-28T22:11:00Z");

  it("a real answer: its times are Malaysia's, in both languages, and 'No Advisory' is none", () => {
    const { out, unread, newestAt } = readMalaysia([list], my, NOW);
    expect([out.length, unread, newestAt]).toEqual([4, 0, at("2026-12-28T22:00:00Z")]);
    const storms = out.find((o) => o.warning.danger === "thunderstorm")!;
    expect(storms.warning).toMatchObject({ sent: "2026-12-28T21:40:00.000Z", begins: null, ends: "2026-12-29T01:00:00.000Z", names: { en: "THUNDERSTORMS WARNING", ms: "AMARAN RIBUT PETIR" }, area: null, level: null });
    expect(storms.words[0]!.description).toContain("Johor (Kluang");
    expect(out.map((o) => o.warning.danger).sort()).toEqual(["rain", "thunderstorm", "waves", "waves"]);
    expect(new Set(out.map((o) => o.warning.id)).size).toBe(4);
  });
  it("each goes at its end, and an answer without rows isn't a quiet day", () => {
    expect(readMalaysia([list], my, at("2026-12-29T03:00:00Z")).out).toHaveLength(2);
    for (const bad of [[], {}, null]) expect(() => readMalaysia([bad], my, NOW)).toThrow();
    expect(readMalaysia([[{ ...list[1], valid_to: "soon" }, {}]], my, NOW)).toMatchObject({ out: [], unread: 2 });
  });
});
