// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import "../i18n/all";
import { eventName } from "../i18n/nws-events";
import { canadaNear, parseCanadaWater } from "./canada-water";
import { waterAlertsFeed } from "./water-alerts";

const upstream = vi.hoisted(() => ({ answer: (): unknown => ({}) }));
vi.mock("./upstream", async (real) => ({ ...(await real<object>()), upstreamJson: async () => upstream.answer() }));
const us = vi.hoisted(() => ({ alerts: [] as object[] }));
vi.mock("./hazards", () => ({ loadNws: async () => ({ alerts: us.alerts, missing: [] }) }));
const cache = vi.hoisted(() => ({ kept: null as unknown }));
vi.mock("./cache", async (real) => ({ ...(await real<object>()), cached: async (_: string, __: number, load: () => unknown) => cache.kept ?? load() }));

const NOW = Date.parse("2026-12-28T15:00:00Z");
const KINGSTON = { lat: 44.23, lon: -76.49 };
const said = (en: string) => ({ en, fr: `${en} (fr)` });
const box = (w: number, s: number, e: number, n: number) => ({ type: "Polygon", coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] });
/** As the list has it (api.weather.gc.ca, December 28, 2026). */
const area = (id: string, name: string, geometry: object | null, warnings: [string, [string, string][]][] = [], lastUpdated = "2026-12-28T08:01:10Z") => ({
  type: "Feature", id, geometry,
  properties: { lastUpdated, area: { value: said(name), region: said("Great Lakes") }, warnings: { locations: warnings.map(([where, events]) => ({ name: said(where), events: events.map(([kind, status]) => ({ name: said(kind), type: said("warning"), category: said("marine"), status: said(status) })) })) } },
});
const ONTARIO = area("m0000144", "Lake Ontario", box(-79.8, 43.2, -76.5, 44.2), [["Eastern Lake Ontario", [["Gale warning", "IN EFFECT"]]]]);
const far = Array.from({ length: 110 }, (_, i) => area(`f${i}`, `Far ${i}`, box(-60, 60, -59, 61)));
const all = (...features: object[]) => ({ features: [...features, ...far], numberMatched: features.length + far.length });
const near = (...features: object[]) => canadaNear(parseCanadaWater(all(...features), NOW), KINGSTON, 8);

afterEach(() => {
  vi.useRealTimers();
  cache.kept = null;
  us.alerts = [];
});

describe("Environment Canada's warnings for the water", () => {
  it("reads what is in effect, with the part of the area it's for, and makes up no times", () => {
    const { near: found, known } = near(ONTARIO);
    expect(known).toBe(true);
    expect(found[0]!.a).toMatchObject({ event: "Gale Warning", source: "eccc", atSea: true, areaDesc: "Eastern Lake Ontario", ends: null, expires: "", sent: "2026-12-28T08:01:10Z" });
    const halves = near(area("a", "Strait", box(-77, 44, -76, 45), [["Strait - north", [["Gale warning", "IN EFFECT"], ["Squall watch", "ENDED"]]], ["Strait - south", [["Gale warning", "IN EFFECT"]]]]));
    expect(halves.near.map(({ a }) => [a.event, a.areaDesc])).toEqual([["Gale Warning", ""]]);
  });
  it("takes no warning from an area that nobody looks after now, nor its silence for calm", () => {
    expect(near(area("a", "Lake", box(-77, 44, -76, 45), [["Lake", [["Squall warning", "IN EFFECT"]]]], "2026-08-19T23:48:47Z"))).toEqual({ near: [], known: null });
    // No area near: nothing is missed there.
    expect(near()).toEqual({ near: [], known: true });
  });
  it("gets over an area without an outline or a name, and not over half a list", () => {
    expect(near(area("a", "Lake", null), { id: "b", geometry: box(-77, 44, -76, 45), properties: {} }, ONTARIO).near).toHaveLength(1);
    expect(() => parseCanadaWater({ features: [ONTARIO], numberMatched: 204 }, NOW)).toThrow();
    expect(() => parseCanadaWater({}, NOW)).toThrow();
  });
  it("has a Spanish name for every kind it has out", () => {
    for (const kind of ["Gale", "Storm", "Hurricane Force Wind", "Strong Wind", "Freezing Spray", "Squall", "Waterspout", "Special Ice", "High Water Level"]) expect(eventName("es", `${kind} Warning`), kind).toMatch(/^Aviso /);
  });
});

describe("the answer for a place by such water", () => {
  const ask = (at: { lat: number; lon: number } = KINGSTON) => (vi.useFakeTimers({ now: NOW, toFake: ["Date"] }), waterAlertsFeed.load(new URLSearchParams({ lat: `${at.lat}`, lon: `${at.lon}` })));
  const advisory = { id: "us", event: "Small Craft Advisory", geometry: box(-77, 43.5, -76, 44.2) };
  it("has both countries' by one rule: the nearest, and worse behind it", async () => {
    us.alerts = [advisory];
    upstream.answer = () => all(ONTARIO);
    const got = await ask();
    expect([got.alerts.map((a) => a.event), got.canada]).toEqual([["Gale Warning", "Small Craft Advisory"], true]);
    // Strong wind is a small craft advisory's 20 to 33 knots: behind the nearest it isn't worse.
    upstream.answer = () => all(area("a", "Lake", box(-76.4, 44.2, -76, 45), [["Lake", [["Strong wind warning", "IN EFFECT"]]]]));
    us.alerts = [{ ...advisory, geometry: box(-77, 44, -76, 45) }];
    expect((await ask()).alerts.map((a) => a.event)).toEqual(["Small Craft Advisory"]);
  });
  it("keeps the weather service's when Canada's doesn't come, is cut short or is old, and says so", async () => {
    us.alerts = [advisory];
    for (const answer of [() => { throw new Error("503"); }, () => ({ features: [ONTARIO] }), () => ({ ...all(ONTARIO), numberMatched: 900 })]) {
      upstream.answer = answer;
      const got = await ask();
      expect([got.alerts.map((a) => a.event), got.canada]).toEqual([["Small Craft Advisory"], false]);
    }
    cache.kept = parseCanadaWater(all(ONTARIO), NOW - 16 * 60_000);
    expect((await ask()).canada).toBe(false);
  });
  it("reaches farther for Canada's areas, whose edge lies farther off: Vancouver", async () => {
    upstream.answer = () => all(area("m0000028", "Strait of Georgia", box(-124, 49, -123.2375, 49.5), [["Strait of Georgia - north of Nanaimo", [["Gale warning", "IN EFFECT"]]]]));
    const got = await ask({ lat: 49.26, lon: -123.12 });
    expect([got.alerts.map((a) => a.event), got.canada]).toEqual([["Gale Warning"], true]);
    // Not over the line: a village in New York miles from the river hears nothing of it.
    upstream.answer = () => all(area("a", "St. Lawrence", box(-75.8, 44.7, -75.52, 44.8), [["St. Lawrence", [["Gale warning", "IN EFFECT"]]]]));
    expect((await ask({ lat: 44.62, lon: -75.4 })).alerts).toEqual([]);
  });
  it("asks a second time when the first goes unanswered", async () => {
    let asked = 0;
    upstream.answer = () => {
      if (!asked++) throw new Error("timeout");
      return all(ONTARIO);
    };
    expect([(await ask()).canada, asked]).toEqual([true, 2]);
  });
  it("doesn't ask Canada where its waters aren't near", async () => {
    upstream.answer = () => { throw new Error("asked"); };
    expect(await ask({ lat: 41.68, lon: -69.96 })).toEqual({ alerts: [], farther: [] });
  });
});
