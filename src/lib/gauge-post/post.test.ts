import { describe, expect, it } from "vitest";
import "../i18n/all";
import { translator } from "../i18n";
import { gaugeNamed } from "../feeds/gauge-post";
import { gaugePost, postHeight, stageAt, type RawFlow, type RawGauge } from "./post";
import { labels, say, type How } from "./say";
import { GAUGE_POST_ON, gaugeHref } from "./switch";

const en = translator("en");
const es = translator("es");

const NOW = Date.parse("2027-03-01T12:00:00Z");
const iso = (h: number) => new Date(NOW + h * 3_600_000).toISOString();
const g: RawGauge = {
  lid: "TEST1", name: "Test River at Town", latitude: 40, longitude: -76, timeZone: "EST5EDT",
  flood: { stageUnits: "ft", categories: { action: { stage: 11 }, minor: { stage: 17 }, moderate: { stage: 20 }, major: { stage: 23 } }, impacts: [{ stage: 30, statement: "Both banks flood." }, { stage: 20, statement: " The park begins to flood. " }, { stage: 17, statement: "Low fields flood." }] },
}; // prettier-ignore
const series = (made: number, ...p: [number, number][]) => ({ issuedTime: iso(made), primaryUnits: "ft", secondaryUnits: "kcfs", data: p.map(([h, primary]) => ({ validTime: iso(h), primary, secondary: 5 })) });
const flow = (observed: [number, number][], forecast: [number, number][] = []): RawFlow => ({ observed: series(0, ...observed), forecast: forecast.length ? series(-3, ...forecast) : undefined });
const how = (o: Partial<How> = {}): How => ({ t: en, unit: "ft", now: NOW, ...o });
const all = (f: RawFlow, o?: Partial<How>, raw = g) => {
  const s = say(gaugePost(raw, f, NOW)!, how(o));
  return [...s.level, ...s.forecast, ...s.care, s.words?.intro, s.words?.text, s.noWords].filter(Boolean).join(" ");
};

describe("a river gauge as a post", () => {
  it("takes the newest level and the highest of the forecast that's still ahead", () => {
    const p = gaugePost(g, flow([[-2, 8], [-0.5, 8.7], [-1, 8.4]], [[-1, 40], [6, 18], [12, 21.5], [24, 19]]), NOW)!; // prettier-ignore
    expect(p.now).toMatchObject({ feet: 8.7, old: false });
    expect(p.crest).toMatchObject({ feet: 21.5, time: NOW + 12 * 3_600_000, made: NOW - 3 * 3_600_000, stillRising: false });
    expect(stageAt(p, 21.5)).toBe("moderate");
    expect(postHeight(p)).toBe(25);
  });
  it("says that the river still rises where the forecast ends", () => {
    expect(all(flow([[0, 8]], [[6, 9], [12, 14]]))).toContain("still rising where the forecast ends"); // prettier-ignore
  });
  it("never makes calm out of nothing: no forecast, one that's over, values that stand for none", () => {
    for (const f of [flow([[0, 8]]), flow([[0, 8]], [[-5, 9], [-2, 9]]), flow([[0, 8]], [[5, -999], [9, -999]])]) { // prettier-ignore
      expect(gaugePost(g, f, NOW)!.crest).toBeNull();
      expect(all(f)).toContain("No forecast for this gauge. That doesn't mean the river stays calm.");
    }
  });
  it("tells an old level, and drops one from more than a day ago", () => {
    expect(all(flow([[-5, 8]]))).toContain("The last level is old: 8.0\u00a0ft, measured 5 hours ago.");
    expect(gaugePost(g, flow([[-25, 8]]), NOW)!.now).toBeNull();
    expect(say(gaugePost(g, flow([[-25, 8]]), NOW)!, how()).short).toBe("No level on this gauge now");
    expect(gaugePost(g, flow([[3, 8]]), NOW)!.now).toBeNull();
  });
  it("quotes the weather service word for word, never a sentence for a level that isn't reached", () => {
    const p = (f: RawFlow) => gaugePost(g, f, NOW)!.words;
    expect(p(flow([[0, 8]], [[6, 21]]))).toEqual({ feet: 20, text: "The park begins to flood.", about: "crest" });
    expect(p(flow([[0, 17]], [[6, 12]]))).toEqual({ feet: 17, text: "Low fields flood.", about: "now" });
    expect(p(flow([[0, 16.9]]))).toBeNull();
    expect(all(flow([[0, 16.9]]))).toContain("lists what happens here from 17.0\u00a0ft on");
  });
  it("always says what the height isn't, and that flash floods don't show", () => {
    for (const f of [flow([]), flow([[0, 30]], [[6, 35]]), flow([[0, 2]])]) {
      expect(all(f)).toContain("not how deep water is at a street or a house");
      expect(all(f)).toContain("The river on the map is drawn as it usually lies");
      expect(all(f)).toContain("Flash floods don't show on river gauges. Follow official warnings.");
      expect(all(f)).not.toMatch(/\b(safe|dry|no flooding|all clear)\b/i);
    }
  });
  it("says it when a gauge has no flood stages or sends only its flow", () => {
    expect(all(flow([[0, 8]]), {}, { ...g, flood: undefined })).toContain("doesn't say whether it floods");
    const onlyFlow = { observed: { ...series(0, [0, 500]), primaryUnits: "cfs", secondaryUnits: "" } };
    expect(gaugePost(g, onlyFlow, NOW)!.now).toBeNull();
  });
  it("says flooding first in the one line over the map, now before what's coming", () => {
    const short = (f: RawFlow, t: How["t"] = en) => say(gaugePost(g, f, NOW)!, how({ t })).short;
    expect(short(flow([[0, 18]], [[6, 24]]))).toBe("Minor flooding now: 18.0\u00a0ft on the gauge. Major flooding in the forecast");
    expect(short(flow([[0, 18]], [[6, 24]]), es)).toMatch(/\. Inundación mayor en el pronóstico$/);
    // Not where it only gets better, or stays as it is.
    expect(short(flow([[0, 18]], [[6, 19]]))).toBe("Minor flooding now: 18.0\u00a0ft on the gauge");
    expect(short(flow([[0, 24]], [[6, 18]]))).toBe("Major flooding now: 24.0\u00a0ft on the gauge");
    expect(short(flow([[0, 18]]), es)).toBe("Inundación menor ahora: 18.0\u00a0ft en el medidor");
    expect(short(flow([[-5, 24]]))).toBe("Major flooding, but the level is old: 24.0\u00a0ft on the gauge");
    expect(short(flow([[0, 12]], [[6, 21]]))).toBe("Moderate flooding in the forecast: 21.0\u00a0ft on the gauge");
    expect(short(flow([], [[6, 21]]))).toBe("Moderate flooding in the forecast: 21.0\u00a0ft on the gauge");
    expect(short(flow([[0, 12]], [[6, 13]]))).toBe("12.0\u00a0ft on the gauge, not on the street");
  });
  it("labels the next flood stage above the water, never one that's reached", () => {
    const l = (f: RawFlow) => labels(gaugePost(g, f, NOW)!, how());
    expect(l(flow([[0, 8]], [[6, 11.2]]))).toEqual({ stage: { feet: 17, text: "Minor flooding 17.0\u00a0ft" }, crest: { feet: 11.2, text: "Forecast 11.2\u00a0ft" } });
    expect(l(flow([[0, 17]])).stage?.feet).toBe(20);
    expect(l(flow([[0, 25]]))).toEqual({ stage: null, crest: null });
  });
  it("makes no post for a gauge that counts from the sea, and one for a deep river", () => {
    const stage = (minor: number) => ({ ...g, flood: { categories: { minor: { stage: minor } } } });
    const sea = gaugePost(stage(163), flow([[-300, 158], [0, 160.7]], [[6, 163.4]]), NOW)!; // prettier-ignore
    expect(sea.farZero).toBe(true);
    expect(say(sea, how()).level.join(" ")).toContain("no 3D post");
    expect(gaugePost(stage(48), flow([[-300, 18], [0, 44]]), NOW)!.farZero).toBe(false);
  });
  it("gives times where the gauge is, and metres on request", () => {
    expect(all(flow([[0, 8]], [[6, 21]]))).toMatch(/Highest in the forecast: 21\.0\u00a0ft, Mon, Mar 1, 1:00\sPM EST\. Forecast made Mon, Mar 1, 4:00\sAM EST\./);
    expect(all(flow([[0, 10]]), { unit: "m" })).toContain("3.05\u00a0m");
  });
  it("speaks Spanish, and leaves the weather service's sentence alone", () => {
    const s = say(gaugePost(g, flow([[0, 8]], [[6, 21]]), NOW)!, how({ t: es }));
    expect(s.words).toMatchObject({ text: "The park begins to flood.", note: "En inglés, tal como lo escribió el Servicio Nacional de Meteorología." });
    expect([...s.level, ...s.forecast, ...s.care, s.short].join(" ")).not.toMatch(/\b(gauge|flooding|forecast|river|level)\b/i);
  });
});

describe("the way to a gauge", () => {
  const list = (...names: string[]) => ({ gauges: names.map((name, i) => ({ lid: `AAAA${i}`, name })) });
  it("is found by its river and its place, both, and only where one fits", () => {
    const some = list("Passaic River above Singac", "Passaic River at Pine Brook", "Pompton River at Pompton Plains", "Rockaway River at Pine Brook");
    expect(gaugeNamed(some, "Passaic River", "Pine Brook")).toBe("AAAA1");
    expect(gaugeNamed(some, "Passaic River", "Chatham")).toBeNull();
    expect(gaugeNamed(list("Ohio River at Olmsted Lock and Dam Headwater", "Ohio River at Olmsted Lock and Dam Tailwater"), "Ohio River", "Olmsted Lock and Dam")).toBeNull();
    const two = list("Monocacy River near Frederick", "Monocacy River at Jug Bridge near Frederick");
    expect([gaugeNamed(two, "Monocacy River", "Frederick", "near"), gaugeNamed(two, "Monocacy River", "Frederick")]).toEqual(["AAAA0", null]);
    for (const odd of [null, {}, { gauges: "x" }]) expect(gaugeNamed(odd, "Passaic River", "Pine Brook")).toBeNull();
    expect(gaugeNamed(some, "", "")).toBeNull();
  });
  it("starts at the warned area's middle, and nowhere without a place", () => {
    const a = { geometry: { type: "Polygon" as const, coordinates: [[[-74.27, 40.88], [-74.3, 40.82], [-74.38, 40.81], [-74.35, 40.88], [-74.27, 40.88]]] } };
    expect(gaugeHref(a, { river: "Passaic River", spot: { how: "at", place: "Pine Brook" } })).toBe("/gauge?river=Passaic+River&how=at&place=Pine+Brook&lat=40.84&lon=-74.32");
    expect([gaugeHref(a, { river: "Passaic River", spot: null }), gaugeHref({ geometry: null }, { river: "Passaic River", spot: { how: "at", place: "Pine Brook" } }), gaugeHref(a, null)]).toEqual([null, null, null]);
  });
  it("is on unless the app is built without it", () => {
    expect(GAUGE_POST_ON).toBe(true);
  });
});
