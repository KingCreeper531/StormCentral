import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { placeIn } from "../../world/shape";
import { sourceOf } from "../../world/sources";
import { gather, newMemory, type Ask } from "./gather";
import { together } from "./outlines";

const jp = sourceOf("jp")!;
const feed = jp.feed as Extract<typeof jp.feed, { kind: "jma" }>;
const file = (name: string) => readFileSync(path.join(import.meta.dirname, "../../world/fixtures", `jp-${name}.xml`));
const [L3, L4, OVER, THUNDER] = [file("storm-surge-level-3"), file("storm-surge-level-4"), file("storm-surge-over"), file("thunder-snow")];
const as = (xml: Buffer, from: string, to: string) => Buffer.from(xml.toString().replace(from, to));
const NOW = Date.parse("2026-12-28T21:30:00Z");
/** Nemuro, and Fukui's Ono. */
const [NEMURO, ONO] = [{ lat: 43.33, lon: 145.58 }, { lat: 35.98, lon: 136.49 }];

/** `web`: files by their name, or none where it can't be had. The lists name what they're told to. */
function japan() {
  const web = new Map<string, Buffer | null>();
  const lists = { short: [] as string[], week: [] as string[] };
  const asked: string[] = [];
  const atom = (names: string[]) => Buffer.from(`<?xml version="1.0"?>\n<feed xmlns="http://www.w3.org/2005/Atom">${names.map((n) => `<entry><id>${feed.files}${n}.xml</id></entry>`).join("")}</feed>\n`);
  const how: Ask = async (url) => {
    asked.push(url === feed.week ? "WEEK" : url.replace(feed.files, "").replace(".xml", ""));
    if (url === feed.url) return { body: atom(lists.short), tag: null };
    if (url === feed.week) return { body: atom(lists.week), tag: null };
    const got = web.get(url.slice(feed.files.length, -4));
    if (!got) throw new Error("404");
    return { body: got, tag: null };
  };
  const memory = newMemory();
  const look = async () => {
    asked.length = 0;
    const { read, out } = await gather(jp, memory, NOW, how);
    return { read, out, names: out.map((o) => o.warning.names.en), asked: asked.filter((a) => /^\d/.test(a)) };
  };
  return { web, lists, look, asked };
}
const surge = (stamp: string) => `${stamp}_0_VPWW57_014100`;
const THUNDERS = "20261228210314_0_VPWW61_180000";
/** Something else that the lists name too, and that reaches far back. */
const OTHER = "20261228120000_0_VPFJ50_010000";

describe("Japan's list", () => {
  it("counts the newest file of each office and danger, and asks for each once", async () => {
    const { web, lists, look } = japan();
    lists.short = [OTHER, THUNDERS];
    lists.week = [surge("20261225053623"), surge("20261225111543"), THUNDERS];
    web.set(surge("20261225053623"), L3).set(surge("20261225111543"), L4).set(THUNDERS, THUNDER);
    const got = await look();
    expect(got.names).toEqual(["Level 4 Urgent Warning (Storm Surge)", "Thunderstorm Advisory", "Snow Accretion Advisory"]);
    expect(got.asked.sort()).toEqual([surge("20261225111543"), THUNDERS]);
    expect(got.read).toMatchObject({ unread: 0, undrawn: 0, newestAt: Date.parse("2026-12-28T21:03:14Z") });
    const [level4, , snow] = got.out;
    expect(level4!.warning).toMatchObject({ leads: true, level: { color: "#aa00aa" }, ends: null, area: { by: "regions" }, sent: "2026-12-25T11:15:00.000Z" });
    expect(placeIn(level4!.exact, NEMURO, 0)).toBe("inside");
    expect(snow!.warning).toMatchObject({ where: ["Ono City"] });
    expect(snow!.warning.leads).toBeUndefined();
    expect(placeIn(snow!.exact, ONO, 0)).toBe("inside");
    expect(placeIn(level4!.exact, ONO, 10)).toBeNull();

    // Nothing new: only the short list. Then its end.
    expect((await look()).asked).toEqual([]);
    lists.short = [OTHER, THUNDERS, surge("20261228220000")];
    web.set(surge("20261228220000"), OVER);
    const later = await look();
    expect(later.asked).toEqual([surge("20261228220000")]);
    expect(later.names).toEqual(["Thunderstorm Advisory", "Snow Accretion Advisory"]);
  });

  it("asks for the week's again after a pause longer than the short one", async () => {
    const { web, lists, look, asked } = japan();
    lists.short = lists.week = [surge("20261225053623")];
    web.set(surge("20261225053623"), L3).set(surge("20261225111543"), L4).set(THUNDERS, THUNDER);
    await look();
    expect(asked).toContain("WEEK");
    await look();
    expect(asked).not.toContain("WEEK");
    lists.short = [OTHER, THUNDERS];
    lists.week = [surge("20261225053623"), surge("20261225111543")];
    expect((await look()).names).toContain("Level 4 Urgent Warning (Storm Surge)");
    expect(asked).toContain("WEEK");
  });

  it("keeps what it knew, with a gap, while a newer file can't be had, also when the list names it no more", async () => {
    const { web, lists, look } = japan();
    lists.short = lists.week = [surge("20261225053623")];
    web.set(surge("20261225053623"), L3);
    await look();
    lists.short = [surge("20261225053623"), surge("20261225111543")];
    expect(await look()).toMatchObject({ names: ["Level 3 Warning (Storm Surge)"], read: { unread: 1 } });
    web.set(surge("20261225111543"), Buffer.from("<html>busy</html>"));
    lists.short = [surge("20261225053623")];
    expect(await look()).toMatchObject({ names: ["Level 3 Warning (Storm Surge)"], read: { unread: 1 } });
    web.set(surge("20261225111543"), L4);
    expect(await look()).toMatchObject({ names: ["Level 4 Urgent Warning (Storm Surge)"], read: { unread: 0 } });
  });

  it("passes over drills, and what is taken back may have been withdrawn", async () => {
    const { web, lists, look } = japan();
    const drill = as(OVER, "<Status>通常<", "<Status>訓練<");
    lists.short = lists.week = [surge("20261225111543"), surge("20261225223803")];
    web.set(surge("20261225111543"), L4).set(surge("20261225223803"), drill);
    const got = await look();
    expect(got.out.map((o) => [o.warning.names.en, o.warning.maybeWithdrawn])).toEqual([["Level 4 Urgent Warning (Storm Surge)", undefined]]);
    for (const step of [1, 2]) {
      lists.short = [...lists.short, surge(`2026122600000${step}`)];
      web.set(surge(`2026122600000${step}`), step === 1 ? as(L4, "<InfoType>発表<", "<InfoType>取消<") : OVER);
      const next = await look();
      expect(next.out.map((o) => o.warning.maybeWithdrawn)).toEqual(step === 1 ? [true] : []);
    }
  });

  it("fails as a whole when its list is cut off or another page, and never goes to another address", async () => {
    const memory = newMemory();
    for (const body of ["<html></html>", `<feed><entry><id>${feed.files}${THUNDERS}.xml</id></entry>`, "<feed></feed>", `<feed><id>https://example.com/${THUNDERS}.xml</id></feed>`]) await expect(gather(jp, memory, NOW, async () => ({ body: Buffer.from(body), tag: null }))).rejects.toThrow();
  });
});

describe("its areas", () => {
  it("make one shape without the borders between them, and tell when one is missing", () => {
    // Fukui and Sakai, side by side.
    const [a, b] = [together("japan", ["1820100"]), together("japan", ["1821000"])];
    const both = together("japan", ["1820100", "1821000", "1821000"]);
    const corners = (x: typeof a) => x.exact.flat().reduce((n, r) => n + r.length, 0);
    expect(both.exact.length).toBeLessThan(a.exact.length + b.exact.length);
    expect(corners(both)).toBeLessThan(corners(a) + corners(b));
    expect(both.lacking).toBe(false);
    expect(together("japan", ["1820100", "9999999"]).lacking).toBe(true);
    expect(together("japan", ["9999999"])).toMatchObject({ geometry: null, lacking: true });
  });
});
