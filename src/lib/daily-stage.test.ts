import { describe, expect, it } from "vitest";
import { firstScreen, stagePlan, staysArranged, type StageParts } from "./daily-stage";

const all: StageParts = { width: "wide", storm: true, hero: true, rain: true, wet: true, hours: true, map: true };
/** "lead map / now rain hours": rows as they're read. */
const drawn = (p: Partial<StageParts>) => {
  const plan = stagePlan({ ...all, ...p });
  return [...new Set(plan.map((x) => x.row))].map((r) => plan.filter((x) => x.row === r).map((x) => x.id).join(" ")).join(" / ");
};

describe("stagePlan", () => {
  it("puts the map beside a warning and the rest under it", () => {
    expect(drawn({})).toBe("lead map / now rain hours");
    expect(drawn({ width: "medium" })).toBe("lead map / now rain / hours");
  });

  it("puts the hours beside a quiet day, the map below", () => {
    expect(drawn({ storm: false, wet: false })).toBe("lead hours / facts map");
    expect(drawn({ storm: false, wet: true })).toBe("lead hours / facts rain map");
    expect(drawn({ storm: false, wet: true, width: "medium" })).toBe("lead hours / facts rain / map");
  });

  it("keeps the picture's order on a phone", () => {
    expect(drawn({ width: "phone" })).toBe("lead / map / tracking / now / hours / rain");
    expect(drawn({ width: "phone", storm: false })).toBe("lead / hours / rain / map");
  });

  it("closes up around what's hidden", () => {
    expect(drawn({ map: false })).toBe("lead hours / now rain");
    expect(drawn({ map: false, hours: false })).toBe("lead / now rain");
    expect(drawn({ rain: false })).toBe("lead map / now hours");
    expect(drawn({ hero: false })).toBe("lead map / rain hours");
    expect(drawn({ hero: false, rain: false, hours: false })).toBe("lead map");
    expect(drawn({ hero: false, rain: false, hours: false, map: false })).toBe("lead");
    expect(drawn({ storm: false, wet: false, hours: false })).toBe("lead map / facts");
    // Nothing else says whether it rains.
    expect(drawn({ storm: false, wet: false, hero: false })).toBe("lead hours / rain map");
    expect(drawn({ width: "phone", map: false, hero: false })).toBe("lead / tracking / hours / rain");
    expect(drawn({ width: "medium", rain: false })).toBe("lead map / now hours");
  });

  it("lets the last one in each row reach the edge, and only that one", () => {
    for (const storm of [true, false])
      for (const width of ["wide", "medium"] as const)
        for (let bits = 0; bits < 16; bits++) {
          const plan = stagePlan({ width, storm, wet: true, hero: !!(bits & 1), rain: !!(bits & 2), hours: !!(bits & 4), map: !!(bits & 8) });
          expect(plan[0]!.id).toBe("lead");
          for (const r of new Set(plan.map((x) => x.row))) {
            const cells = plan.filter((x) => x.row === r);
            expect(cells.map((x) => x.col)).toEqual(cells.map((_, i) => i + 1));
            expect(cells.filter((x) => x.last)).toEqual([cells.at(-1)]);
          }
        }
  });
});

describe("staysArranged", () => {
  const norman = { lat: 35.2226, lon: -97.4395 };
  it("keeps the page while warnings are asked for again here, or a step further down the road", () => {
    expect(staysArranged(norman, { ...norman })).toBe(true);
    expect(staysArranged(norman, { lat: 35.24, lon: -97.45 })).toBe(true);
  });
  it("waits before the first answer, and for another town", () => {
    expect(staysArranged(null, norman)).toBe(false);
    expect(staysArranged(norman, { lat: 36.154, lon: -95.993 })).toBe(false);
  });
});

it("a phone's first screen ends before the rain under a warning, and there's none without a map", () => {
  const first = (o: Partial<StageParts>) => firstScreen(stagePlan({ ...all, width: "phone", ...o }), !!(o.storm ?? all.storm));
  expect(first({})).toBe(5);
  expect(first({ rain: false })).toBe(5);
  expect(first({ storm: false })).toBe(4);
  expect(first({ map: false })).toBe(0);
  expect(first({ map: false, storm: false })).toBe(0);
});
