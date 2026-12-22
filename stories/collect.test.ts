import { describe, expect, it } from "vitest";
import { countAlerts } from "./collect";

const NOW = Date.parse("2026-12-22T20:16:00Z");
const alert = (event: string, onset: string | null, ...UGC: string[]) => ({ properties: { event, onset, geocode: { UGC } } });

describe("countAlerts", () => {
  it("tells what's in effect from what was issued ahead", () => {
    const c = countAlerts(
      [
        alert("Winter Storm Warning", "2026-12-23T00:00:00-06:00", "KSZ026", "MOZ001"),
        alert("Winter Storm Warning", "2026-12-22T12:00:00-08:00", "CAZ071"),
        alert("Freeze Warning", "2026-12-24T03:00:00-06:00", "TXZ206"),
        alert("Flood Warning", null, "LAC033"),
        alert("Gale Warning", "2026-12-23T00:00:00Z", "ANZ531"),
      ],
      NOW,
    );
    expect(c).toMatchObject({ inEffectNow: 2, startingLater: 2 });
    expect(c.byEvent[0]).toEqual({ event: "Winter Storm Warning", inEffectNow: 1, startingLater: 1, states: ["KS", "MO", "CA"] });
    expect(c.byEvent.map((e) => e.event)).not.toContain("Gale Warning");
  });
});
