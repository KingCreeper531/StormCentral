import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { translator } from "../i18n/core";
import { airFormat, layoutAir } from "./layout";
import { DEFAULT_LOOK } from "./look";
import { airModel } from "./model";
import { sampleInput, sampleMap, sampleMarks, sampleProject, type SampleOptions } from "./sample";

const measure = (text: string, size: number) => text.length * size * 0.48;
const options: SampleOptions = {
  t: translator("en"),
  dark: true,
  station: { name: "Dry Creek Weather", tagline: "Southwest Nebraska", accent: "#c6f432" },
  parts: { bug: true, clock: true, counts: true, lower: true, ticker: true },
  look: DEFAULT_LOOK,
  live: true,
  now: Date.UTC(2026, 11, 22, 15, 3),
};

describe("the samples on the setup page", () => {
  it("show the real storm as the replay it is, with the real counts", () => {
    const m = airModel(sampleInput("storm", options));
    expect(m.sign).toMatchObject({ kind: "replay", detail: "May 17, 2019" });
    expect(m.live).toBeNull();
    expect(m.lead).toMatchObject({ name: "Tornado Warning", until: { time: "6:00 PM" } });
    expect(m.lead!.places[0]).toBe("Culbertson and McCook, Nebraska");
    expect(m.counts!.items.map((i) => i.runs.map((r) => r.text).join(" "))).toEqual(["3 Tornado", "17 Severe", "1 Flash flood"]);
    expect(m.station!.name).toBe("Dry Creek Weather");
  });

  it("show a quiet day, and leave out what's switched off", () => {
    const m = airModel(sampleInput("quiet", { ...options, parts: { ...options.parts, clock: false } }));
    expect(m.lead).toBeNull();
    expect(m.clock).toBeNull();
    expect(m.place!.title).toBe("Miami, Florida");
  });

  it("have the towns, the outlines and the estimate where the map has them", () => {
    for (const [w, h] of [[1920, 1080], [1080, 1920]] as const) {
      const f = airFormat(w, h);
      const layout = layoutAir(airModel(sampleInput("storm", options)), f, measure);
      const marks = sampleMarks("storm", { t: options.t, layout, tall: f.tall, lead: true, path: true, rotation: true, measure });
      expect(marks.names.filter((n) => n.main).map((n) => n.text)).toEqual(expect.arrayContaining(["Culbertson", "McCook"]));
      expect(marks.outlines.filter((o) => o.lead)).toHaveLength(1);
      // In the warned area, as on air: no time.
      expect(marks.estimate!.texts).toEqual(["Storm near Culbertson", "any minute, our estimate"]);
      // The radar's own detection, at the start of the estimate instead of its dot.
      expect(marks.rotations).toMatchObject([{ tvs: "TVS", off: [0, 0], at: marks.estimate!.from }]);
      // As on air: with the time of its scan.
      expect(marks.rotations[0]!.label!.lines[0]).toMatch(/^TVS 5:32/);
      expect(marks.estimate!.dot).toBe(false);
      const less = sampleMarks("storm", { t: options.t, layout, tall: f.tall, lead: true, path: false, rotation: true, measure });
      expect(less.estimate).toBeNull();
      expect(less.rotations).toHaveLength(1);
      expect(sampleMarks("storm", { t: options.t, layout, tall: f.tall, lead: true, path: true, rotation: false, measure })).toMatchObject({ rotations: [], estimate: { dot: true } });
      const [x, y] = sampleProject("storm", f)({ lat: 40.2292, lon: -100.8382 });
      expect(x).toBeGreaterThan(0.3 * w);
      expect(x).toBeLessThan(0.7 * w);
      expect(y).toBeLessThan(0.7 * h);
    }
  });

  it("have their maps", () => {
    for (const dark of [true, false]) {
      for (const file of [sampleMap("storm", false, dark), sampleMap("storm", true, dark), sampleMap("quiet", false, dark)]) expect(existsSync(`public${file}`), file).toBe(true);
    }
  });
});
