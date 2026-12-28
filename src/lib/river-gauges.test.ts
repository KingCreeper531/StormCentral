import { describe, expect, it } from "vitest";
import { cleanGaugePicks, pickGauge } from "./river-gauges";
import { flowText, pickedGauge, stageText, waterTempGauge } from "./river-words";
import type { RiverSite } from "./api/types";

const norman = { lat: 35.2226, lon: -97.4395 };
const denver = { lat: 39.7392, lon: -104.9903 };

describe("the picked river gauge", () => {
  it("is kept for the place it was picked for, and for around there", () => {
    let picks = pickGauge([], norman, "07229200");
    picks = pickGauge(picks, denver, "06714000");
    expect(pickedGauge(picks, norman)).toBe("07229200");
    expect(pickedGauge(picks, { lat: 35.24, lon: -97.46 })).toBe("07229200");
    expect(pickedGauge(picks, denver)).toBe("06714000");
    expect(pickedGauge(picks, { lat: 36.15, lon: -95.99 })).toBeNull();
  });

  it("has one gauge a place, and drops damaged ones", () => {
    const picks = pickGauge(pickGauge([], norman, "1"), norman, "2");
    expect(picks).toHaveLength(1);
    expect(cleanGaugePicks([...picks, { id: 3 }, null, { id: "x", lat: "a", lon: 1 }])).toEqual(picks);
    expect(cleanGaugePicks("no")).toEqual([]);
  });
});

describe("river numbers", () => {
  it("follow feet or metres, with the unit on the change too", () => {
    expect(flowText(1234, "ft", "en-US")).toBe("1,234\u00a0ft³/s");
    expect(flowText(1234, "m", "en-US")).toBe("35\u00a0m³/s");
    expect(flowText(12, "m", "en-US")).toBe("0.34\u00a0m³/s");
    expect(stageText(10, "m", "en-US")).toBe("3.05\u00a0m");
    expect(stageText(0.58, "ft", "en-US", true)).toBe("+0.58\u00a0ft");
    expect(stageText(-0.58, "m", "en-US", true)).toBe("−0.18\u00a0m");
  });
});

describe("the gauge for the water's temperature", () => {
  const gauge = (id: string, distanceKm: number, temp: number | null) => ({ id, distanceKm, waterTemp: temp == null ? null : { latest: temp } }) as unknown as RiverSite;
  const id = (sites: RiverSite[], chosen: RiverSite | null) => waterTempGauge(sites, chosen)?.id ?? null;
  it("is the chosen one, else the nearest that measures it", () => {
    const [a, b, c] = [gauge("a", 2, null), gauge("b", 30, 6), gauge("c", 12, 7)];
    expect(id([a, b, c], a)).toBe("c");
    expect(id([a, b, c], b)).toBe("b");
    expect(id([a], a)).toBeNull();
    expect(id([], null)).toBeNull();
  });
  it("isn't one too far off, or one that can't be in water", () => {
    expect(id([gauge("a", 2, null), gauge("far", 80, 6)], null)).toBeNull();
    expect(id([gauge("broken", 2, 74), gauge("b", 9, 6)], null)).toBe("b");
    expect(id([gauge("broken", 2, -17.8)], null)).toBeNull();
    expect(id([gauge("ice", 2, 0)], null)).toBe("ice");
  });
});
