import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LatLon } from "../geo";
import { canadaRegions } from "../server/canada-regions";
import { alertsAt } from "./canada-alerts";
import { readCap, type CapRegion } from "./canada-cap";
import { earlyOnes, HOLD_MS, type Caught } from "./canada-early";
import type { CanadaList, EcccFeature } from "./canada-list";
import { parseEccc } from "./hazards";

vi.mock("server-only", () => ({}));

/** Environment Canada's files of December 25, 2026, without signature and notes, their outlines thinned. */
const file = (name: string) => readFileSync(new URL(`./fixtures/canada-cap/${name}.cap`, import.meta.url), "utf8");
const [coast, rain, ended, sea, kings] = ["coastal-flooding-statement", "rainfall-orange", "wind-ended", "high-water-at-sea", "rainfall-kings-county"].map(file) as [string, string, string, string, string];
const MIN = 60_000;
const at = (time: string) => Date.parse(`2026-12-25T${time}Z`);
const list = (features: EcccFeature[] = []): CanadaList => ({ features, asOf: "2026-12-25T15:05:00.000Z", partial: false, unread: 0 });
const regionOf = canadaRegions();
const COAST_ID = "141133355141830962202612240513_fea1-3087";
/** The region as the list has it: with Canada's own outline and number. */
const listed = (r: CapRegion, over: Partial<EcccFeature["properties"]> = {}): EcccFeature => {
  const region = regionOf(r.clc)!;
  return { id: `${r.event}_${region.number}`, geometry: region.geometry(), properties: { ...r.properties, province: region.province, ...over } };
};
const told = (l: CanadaList, place: LatLon, now: number) => alertsAt(l, place, "en", now).map((a) => `${a.event}: ${a.areaDesc}`);

describe("one of Canada's warning files", () => {
  it("says what the list said six minutes later", () => {
    const [one, ...more] = readCap(coast);
    expect(more).toEqual([]);
    expect(one).toMatchObject({ event: COAST_ID.split("_")[0], clc: "010031", active: true });
    expect(one!.properties).toMatchObject({
      alert_type: "statement", alert_name_en: "coastal flooding statement", feature_name_en: "Coastline of Campbellton and eastern half of Restigouche County",
      publication_datetime: "2026-12-25T15:04:24.000Z", validity_datetime: "2026-12-25T18:00:00.000Z", event_end_datetime: "2026-12-26T00:00:00.000Z", risk_colour_en: null, status_en: "continued",
    });
    expect(one!.properties.alert_text_en).toMatch(/Environment Canada/);
    expect(one!.properties.alert_text_en).not.toMatch(/^#+$/m);
    expect(one!.properties.feature_name_fr).toMatch(/Campbellton/);
  });
  it("names a warning, its color and its regions as the list does", () => {
    const all = readCap(rain);
    expect(all.map((r) => r.properties.feature_name_en).sort()).toEqual(["Fundy National Park", "Grand Manan and Coastal Charlotte County", "Saint John and County", "St. Stephen and Northern Charlotte County", "Sussex - Kennebecasis Valley and Kings County"]);
    for (const { event, active, properties } of all) {
      expect([event, active]).toEqual(["1932542481311501583202612230506", true]);
      expect(properties).toMatchObject({ alert_name_en: "rainfall warning", alert_type: "warning", risk_colour_en: "orange", impact_en: "high" });
    }
  });
  it("has the French name in the list's words too", () => {
    const names = (from: string, name = "avertissement orange - pluie") => new Set(readCap(from.replaceAll("avertissement orange - pluie", name)).map((r) => r.properties.alert_name_fr));
    expect(names(rain)).toEqual(new Set(["avertissement de pluie"]));
    expect(names(rain, "avertissement jaune - vent Les Suêtes")).toEqual(new Set(["avertissement de vent Les Suêtes"]));
    expect(names(rain, "avertissement rouge - onde de tempête")).toEqual(new Set(["avertissement d'onde de tempête"]));
    expect(names(rain, "bulletin météorologique spécial")).toEqual(new Set(["bulletin météorologique spécial"]));
  });
  it("brings no storm's own warning, whose outline in the list isn't the region's", () => {
    for (const name of ["red warning - tornado", "orange warning - severe thunderstorm", "tornado warning"]) expect(readCap(rain.replaceAll("orange warning - rainfall", name))).toEqual([]);
    expect(readCap(rain.replaceAll("orange warning - rainfall", "orange warning - rainfall "))).toHaveLength(5);
  });
  it("one that is over in a region says so, and a test or a broken one says nothing", () => {
    expect(readCap(ended).map((r) => r.active)).toEqual([false]);
    expect(readCap(coast.replace("<msgType>Update", "<msgType>Cancel")).map((r) => r.active)).toEqual([false]);
    for (const xml of ["", "<html>404</html>", coast.replace("<status>Actual", "<status>Test"), coast.replace("<status>Actual", "<status>Exercise"), coast.slice(0, 3_000), coast.replace(/<sent>[^<]*/, "<sent>soon"), coast.replaceAll("Parent_URI", "Other")]) expect(readCap(xml)).toEqual([]);
  });
  it("a damaged one is given up at once, however it is damaged", () => {
    const began = performance.now();
    const head = coast.slice(0, coast.indexOf("<info>") + 6);
    for (const tag of ["info", "area", "parameter", "geocode", "valueName", "value", "description"]) readCap(head + `<${tag}>`.repeat(150_000));
    readCap(`${head}<language>en-CA</language>${"<parameter><valueName>".repeat(50_000)}</info>`);
    expect(performance.now() - began).toBeLessThan(2_000);
  });
});

describe("Canada's own table of regions", () => {
  it("has the numbers that its list gives them, and no lake or sea", () => {
    // As the list had them on December 25 and 28, 2026.
    const numbers = { "010031": "fea1-3087", "031100": "fea1-905", "032813": "fea1-976", "015500": "fea1-814", "010055": "fea1-3112", "046720": "fea1-1274", "014300": "fea1-805", "011100": "fea1-785" };
    expect(Object.fromEntries(Object.keys(numbers).map((c) => [c, regionOf(c)?.number]))).toEqual(numbers);
    // Two provinces as the list writes them (December 28, 2026).
    expect(regionOf("088300-092300")).toMatchObject({ number: "fea1-2402", name: "Watson Lake", province: "BC/YT" });
    for (const { clc } of readCap(sea)) expect(regionOf(clc)).toBeNull();
  });
});

describe("a file before the list", () => {
  const now = at("15:05:05");
  const [one] = readCap(coast) as [CapRegion];
  const campbellton = { lat: 47.995, lon: -66.68 };
  let caught: Caught[];
  let early: ReturnType<typeof earlyOnes>;
  beforeEach(() => {
    caught = [];
    early = earlyOnes(regionOf, (c) => void caught.push(c));
  });

  it("is there at once, and the list takes over without anybody being told twice, also after a restart", () => {
    expect(early.join(list(), now).features).toEqual([]);
    expect(early.add([one], now)).toBe(true);
    const before = early.join(list(), now);
    expect(before.features.map((f) => f.id)).toEqual([COAST_ID]);
    expect(told(before, campbellton, now)).toEqual(["Coastal Flooding Statement: Coastline of Campbellton and eastern half of Restigouche County"]);
    // Six minutes later the list has it, under the same id: whoever starts anew then has nothing to remember.
    const theirs = list([listed(one, { publication_datetime: "2026-12-25T15:04:24.521Z", published: "2026-12-25T15:04:24.521Z" })]);
    expect(early.join(theirs, at("15:11:03"))).toBe(theirs);
    expect(theirs.features[0]!.id).toBe(COAST_ID);
    expect(caught).toEqual([expect.objectContaining({ name: "coastal flooding statement", sent: at("15:04:24"), file: now, list: at("15:11:03"), isNew: true })]);
  });
  it("goes again when the list never has it, when it has ended, and when a later file says that it's over", () => {
    early.add([one], now);
    expect(early.join(list(), at("15:04:24") + HOLD_MS - 1000).features).toHaveLength(1);
    expect(early.join(list(), at("15:04:24") + HOLD_MS).features).toEqual([]);
    expect(early.join(list(), now).features).toEqual([]);
    expect(early.add([one], at("15:40:00"))).toBe(false);
    early.add([{ ...one, properties: { ...one.properties, event_end_datetime: "2026-12-25T15:06:00.000Z" } }], now);
    expect(early.join(list(), now + MIN).features).toEqual([]);
  });
  it("knows after a restart what the files said, and nothing of a broken note", () => {
    const off = { ...readCap(ended)[0]!, properties: { ...readCap(ended)[0]!.properties, published: "2026-12-25T15:04:00.000Z" } };
    early.add([one, off], now);
    const kept = JSON.parse(JSON.stringify(early.kept())) as ReturnType<typeof early.kept>;
    const next = earlyOnes(regionOf);
    next.restore(kept, now + 40 * MIN);
    expect(next.join(list(), now + 40 * MIN)).toEqual(early.join(list(), now + 40 * MIN));
    expect(next.join(list(), now + 40 * MIN).features).toHaveLength(1);
    expect(next.add([{ ...off, active: true }], now + 2 * MIN)).toBe(false);
    const old = earlyOnes(regionOf);
    old.restore(kept, now + HOLD_MS);
    expect(old.kept()).toEqual({ held: [], ended: [] });
    const other = earlyOnes(regionOf);
    other.restore({ held: [{ ...kept.held[0]!, clc: "031100" }, { ...kept.held[0]!, id: "1_fea1-1" }], ended: [] }, now);
    expect(other.kept().held).toEqual([]);
  });
  it("one that is over stays over, in whatever order the files are read", () => {
    const off = { ...one, active: false, properties: { ...one.properties, published: "2026-12-25T15:06:24.000Z" } };
    early.add([one], now);
    expect(early.add([off], now + 2 * MIN)).toBe(true);
    expect(early.join(list(), now + 2 * MIN).features).toEqual([]);
    early = earlyOnes(regionOf);
    early.add([off], now + 2 * MIN);
    expect(early.add([one], now + 2 * MIN)).toBe(false);
    for (const later of [4, 20, 29]) expect(early.join(list(), now + later * MIN).features).toEqual([]);
    // Issued anew after that it's a warning again.
    early.add([{ ...one, properties: { ...one.properties, published: "2026-12-25T15:09:00.000Z" } }], now + 4 * MIN);
    expect(early.join(list(), now + 4 * MIN).features).toHaveLength(1);
  });
  it("brings nothing with a time from ahead, which no later file could take back", () => {
    expect(early.add([{ ...one, properties: { ...one.properties, published: "2026-12-25T20:05:00.000Z" } }], now)).toBe(false);
    expect(early.join(list(), now).features).toEqual([]);
  });

  describe("only where it's meant", () => {
    /** That file for another region, with an outline as rough as Canada's are: a box over half the country. */
    const elsewhere = (clc: string, name: string) =>
      readCap(coast.replaceAll(/<polygon>[^<]*/g, "<polygon>40,-85 50,-85 50,-60 40,-60 40,-85").replaceAll("010031", clc).replaceAll(/<areaDesc>[^<]*/g, `<areaDesc>${name}`));
    it("Ottawa isn't told of Gatineau's", () => {
      early.add(elsewhere("031100", "Gatineau"), now);
      const l = early.join(list(), now);
      expect(told(l, { lat: 45.4287, lon: -75.7133 }, now)).toEqual(["Coastal Flooding Statement: Gatineau"]);
      expect(told(l, { lat: 45.411, lon: -75.698 }, now)).toEqual([]);
    });
    it("Toronto isn't told of a squall on Lake Ontario, nor anybody by a file for the sea", () => {
      early.add(elsewhere("005600", "Western Lake Ontario"), now);
      early.add(readCap(sea), now);
      expect(early.join(list(), now).features).toEqual([]);
    });
    it("a region that the table doesn't know, or knows by another name, brings nothing early", () => {
      expect(early.add(elsewhere("999999", "Gatineau"), now)).toBe(false);
      expect(early.add(elsewhere("031100", "Gatineau and Chelsea"), now)).toBe(false);
    });
  });

  describe("beside what the list has already", () => {
    const john = readCap(rain).find((r) => r.clc === "015500")!;
    const then = at("14:51:30");
    const inList = (over: Partial<EcccFeature["properties"]>, r = john) => list([listed(r, { publication_datetime: "2026-12-25T10:00:00.000Z", published: "2026-12-25T10:00:00.000Z", ...over })]);
    const joined = (from: CanadaList, r: CapRegion = john) => {
      early.add([r], then);
      return early.join(from, then).features;
    };
    it("a higher color comes earlier, under the same id and with no earlier end", () => {
      expect(joined(inList({ risk_colour_en: "yellow", event_end_datetime: "2026-12-26T06:00:00.000Z" }))).toEqual([expect.objectContaining({ id: "1932542481311501583202612230506_fea1-814", properties: expect.objectContaining({ risk_colour_en: "orange", event_end_datetime: "2026-12-26T06:00:00.000Z" }) })]);
    });
    it("and nobody at the region's edge loses the warning: the outline stays the list's", () => {
      const county = readCap(kings).find((r) => r.clc === "011100")!;
      const red = { ...county, properties: { ...county.properties, risk_colour_en: "red" } };
      const edge = { lat: 45.1343, lon: -65.035 };
      const from = inList({ risk_colour_en: "yellow" }, county);
      // Whatever the list draws, also where it isn't the table's.
      from.features[0]!.geometry = { type: "Polygon", coordinates: [[[-65.2, 45], [-64.2, 45], [-64.2, 45.3], [-65.2, 45.3], [-65.2, 45]]] };
      expect(told(from, edge, then)).toEqual(["Rainfall Warning: Kings County"]);
      const after = { ...from, features: joined(from, red) };
      expect(after.features[0]!.properties.risk_colour_en).toBe("red");
      expect(told(after, edge, then)).toEqual(["Rainfall Warning: Kings County"]);
    });
    it("an end the list doesn't have isn't brought by a file", () => {
      expect(joined(inList({ risk_colour_en: "yellow", event_end_datetime: undefined, expiration_datetime: undefined }))[0]!.properties.event_end_datetime).toBeUndefined();
    });
    it("nothing is ended, shortened or lowered by a file", () => {
      for (const color of ["orange", "red"]) {
        const from = inList({ risk_colour_en: color, event_end_datetime: "2026-12-27T00:00:00.000Z" });
        const [after] = joined(from);
        expect(after).toMatchObject({ id: from.features[0]!.id, properties: { risk_colour_en: color, event_end_datetime: "2026-12-27T00:00:00.000Z" } });
        expect(joined(from, { ...john, active: false })).toEqual(from.features);
      }
    });
    it("one that the list has as over and Canada issued anew is there again", () => {
      expect(joined(inList({ status_en: "ended" }))).toEqual([expect.objectContaining({ properties: expect.objectContaining({ status_en: "continued" }) })]);
    });
    it("one that the list had goes when two whole lists lack it, though the file about its end got lost", () => {
      const has = inList({ risk_colour_en: "yellow" });
      const lacks = (minute: number, partial = false): CanadaList => ({ ...list(), asOf: new Date(then + minute * MIN).toISOString(), partial });
      const count = (l: CanadaList, minute: number) => early.join(l, then + minute * MIN).features.length;
      expect(joined(has)).toHaveLength(1);
      // The same list asked twice is one list, and one that may lack some isn't counted.
      expect([count(lacks(1), 1), count(lacks(1), 1), count(lacks(2, true), 2)]).toEqual([1, 1, 1]);
      // Back in between: from the start again. A restart doesn't forget that the list had it.
      expect([count(has, 3), count(lacks(4), 4)]).toEqual([1, 1]);
      const next = earlyOnes(regionOf);
      next.restore(JSON.parse(JSON.stringify(early.kept())), then + 4 * MIN);
      expect([5, 6].map((m) => next.join(lacks(m), then + m * MIN).features.length)).toEqual([1, 0]);
      expect([count(lacks(5), 5), count(lacks(6), 6)]).toEqual([0, 0]);
      expect(early.kept().held).toEqual([]);
    });
    it("but one it never had, or had as over, waits its two hours", () => {
      const lacks = (minute: number): CanadaList => ({ ...list(), asOf: new Date(then + minute * MIN).toISOString() });
      for (const from of [list(), inList({ status_en: "ended" })]) {
        early = earlyOnes(regionOf);
        expect(joined(from)).toHaveLength(1);
        expect([1, 2, 60, 118, 120].map((m) => early.join(lacks(m), then + m * MIN).features.length)).toEqual([1, 1, 1, 1, 0]);
      }
    });
    it("a file that comes late, after the list or a newer file, changes nothing", () => {
      const from = inList({ published: "2026-12-25T14:55:00.000Z", risk_colour_en: "yellow" });
      expect(joined(from)).toEqual(from.features);
      early.add([{ ...john, properties: { ...john.properties, published: "2026-12-25T14:52:00.000Z", risk_colour_en: "red" } }], then);
      expect(early.add([john], then)).toBe(false);
      expect(early.join(inList({ risk_colour_en: "yellow" }), then).features[0]!.properties.risk_colour_en).toBe("red");
    });
  });
});

describe("a warning that gets more regions", () => {
  /** Nova Scotia's of December 28, 2026, as the list had it at 12:23 UTC: nine counties that went on, and nine new ones. */
  const nova = JSON.parse(readFileSync(new URL("./fixtures/canada-cap/list-rainfall-nova-scotia.json", import.meta.url), "utf8")) as { event: string; properties: EcccFeature["properties"]; regions: [clc: string, name: string, status: string][] };
  const sent = Date.parse(nova.properties.publication_datetime!);
  const now = sent + 30_000;
  const regions = (which = nova.regions, over: Partial<EcccFeature["properties"]> = {}): CapRegion[] =>
    which.map(([clc, feature_name_en]) => ({ event: nova.event, clc, active: true, properties: { ...nova.properties, feature_name_en, published: nova.properties.publication_datetime, ...over } }));
  const old = nova.regions.filter((r) => r[2] === "continued");
  const added = nova.regions.filter((r) => r[2] === "issued");
  const earlier = { publication_datetime: "2026-12-28T02:10:00.000Z", published: "2026-12-28T02:10:00.000Z", alert_text_en: "Rain, at times heavy, is expected." };
  const before = list(regions(old, earlier).map((r) => listed(r)));
  const after = list(regions().map((r) => listed(r)));
  const PLAIN = parseEccc(before, now)[0]!.id;
  const shown = (l: CanadaList) => parseEccc(l, now).map((a) => [a.id, a.areaDesc.split("; ").length]);
  const early = earlyOnes(regionOf);
  const withFile = (file: CapRegion[], from = before) => {
    early.add(file, now);
    return early.join(from, now);
  };

  it("keeps its id on the map when the file comes, and when the list has it too", () => {
    expect([old.length, added.length]).toEqual([9, 9]);
    expect(shown(before)).toEqual([[PLAIN, 9]]);
    expect(shown(withFile(regions()))).toEqual([[PLAIN, 18]]);
    expect(shown(withFile(regions(), after))).toEqual([[PLAIN, 18]]);
  });
  it("ends nowhere earlier than the list has it", () => {
    const l = withFile(regions(undefined, { event_end_datetime: "2026-12-29T10:00:00.000Z", expiration_datetime: "2026-12-29T00:48:21.785Z" }));
    expect(shown(l)).toEqual([[PLAIN, 18]]);
    expect(l.features.slice(0, 9).every((f) => f.properties.event_end_datetime === nova.properties.event_end_datetime)).toBe(true);
    early.join(after, now);
  });
  it("the list's own keeps the plain id beside a file with other words, for the new regions alone or in a higher color", () => {
    const split = shown(withFile(regions(added)));
    expect(split).toEqual([[PLAIN, 9], [expect.stringMatching(`^${PLAIN}-`), 9]]);
    early.join(after, now);
    const worse = shown(withFile(regions(old.slice(0, 2), { risk_colour_en: "orange" })));
    expect(worse).toHaveLength(2);
    expect(worse).toContainEqual([PLAIN, 7]);
    early.join(after, now);
  });
  it("the regions where it goes on keep the id while the list still has it where it's over", () => {
    // Quebec and New Brunswick, December 28, 2026, 11:00 and 9:23 UTC: over in 14 and 3 regions, on in 8 and 3. "Before" is made from what the list says of each.
    const both = JSON.parse(readFileSync(new URL("./fixtures/canada-cap/list-statements-going-on.json", import.meta.url), "utf8")) as (typeof nova)[];
    for (const { event, properties, regions: named } of both) {
      const at = Date.parse(properties.publication_datetime!) + 30_000;
      const as = (r: (typeof named)[number], over: Partial<EcccFeature["properties"]> = {}, active = true): CapRegion => ({ event, clc: r[0], active, properties: { ...properties, feature_name_en: r[1], published: properties.publication_datetime, ...over } });
      const old = new Date(at - 8 * 3_600_000).toISOString();
      const list0 = list(named.filter((r) => r[2] !== "issued").map((r) => listed(as(r, { published: old, publication_datetime: old, alert_text_en: "Snow is possible." }))));
      const list1 = list(named.map((r) => listed(as(r, { status_en: r[2] }))));
      const on = named.filter((r) => r[2] !== "ended").length;
      const [plain] = parseEccc(list0, at).map((a) => a.id);
      const own = earlyOnes(regionOf);
      own.add(named.map((r) => as(r, {}, r[2] !== "ended")), at);
      const between = parseEccc(own.join(list0, at), at).map((a) => [a.id, a.areaDesc.split("; ").length]);
      expect(between).toHaveLength(2);
      expect(between).toContainEqual([plain, on]);
      expect(parseEccc(own.join(list1, at), at).map((a) => [a.id, a.areaDesc.split("; ").length])).toEqual([[plain, on]]);
    }
  });
  it("keeps the id for 17 when the table lacks the eighteenth", () => {
    const own = earlyOnes((clc) => (clc === nova.regions[0]![0] ? null : regionOf(clc)));
    own.add(regions(undefined, { risk_colour_en: "yellow" }), now);
    const l = shown(own.join(list(regions(nova.regions, earlier).map((r) => listed(r))), now));
    expect(l).toHaveLength(2);
    expect(l).toContainEqual([PLAIN, 17]);
  });
  it("goes on in a region that the newer of its files doesn't name", () => {
    const newer = { publication_datetime: "2026-12-28T08:48:40.000Z", published: "2026-12-28T08:48:40.000Z" };
    early.add(regions(added.slice(0, 5)), now);
    expect(withFile(regions(added.slice(5), newer), list()).features).toHaveLength(9);
  });
});

describe("the whole server's list", () => {
  it("has a file's warning in the very next answer, and is itself when the files go wrong", async () => {
    vi.resetModules();
    const upstream = vi.fn(async () => ({ features: [], numberMatched: 0, timeStamp: new Date().toISOString() }));
    vi.doMock("./upstream", async (original) => ({ ...(await original<object>()), upstreamJson: upstream }));
    const m = await import("./canada-list");
    const early = earlyOnes(regionOf);
    m.earlyInCanada(early);
    expect((await m.canadaList()).features).toEqual([]);
    const soon = Date.now();
    early.add(readCap(coast.replace(/<sent>[^<]*/, `<sent>${new Date(soon).toISOString()}`).replaceAll("2026-12-26T00:00:00.000Z", new Date(soon + 3_600_000).toISOString())), soon);
    m.canadaIsNews();
    const first = await m.canadaList();
    expect(first.features).toHaveLength(1);
    // One object while nothing changes: the map is made from it once.
    expect(await m.canadaList()).toBe(first);
    expect(upstream).toHaveBeenCalledTimes(1);
    m.earlyInCanada({ ...earlyOnes(regionOf), join: () => { throw new Error("broken"); } });
    m.canadaIsNews();
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await m.canadaList()).features).toEqual([]);
    vi.doUnmock("./upstream");
  });
});
