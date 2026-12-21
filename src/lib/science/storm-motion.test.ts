import { describe, expect, it } from "vitest";
import { destination } from "../geo";
import { alongLine, parseEventMotion, stormEta } from "./storm-motion";

describe("storm motion", () => {
  const text = "2024-05-21T21:47:00-00:00...storm...240DEG...30KT...4153 9178";

  it("parses the NWS eventMotionDescription", () => {
    const m = parseEventMotion(text)!;
    expect(m.headingDeg).toBe(60); // from 240° → toward 60° (ENE)
    expect(m.speedKt).toBe(30);
    expect(m.positions).toEqual([[-91.78, 41.53]]);
    expect(parseEventMotion("garbage")).toBeNull();
    expect(parseEventMotion(null)).toBeNull();
  });

  it("parses the decimal points api.weather.gov sends", () => {
    const m = parseEventMotion("2026-12-21T19:25:00-00:00...storm...308DEG...28KT...41.19,-111.93 40.94,-112.22 40.7,-112.74")!;
    expect(m).toMatchObject({ time: "2026-12-21T19:25:00-00:00", headingDeg: 128, speedKt: 28 });
    expect(m.positions).toEqual([[-111.93, 41.19], [-112.22, 40.94], [-112.74, 40.7]]);
    // West of the date line (Guam).
    expect(parseEventMotion("2026-12-21T19:25:00-00:00...storm...90DEG...10KT...13.5,144.8")!.positions).toEqual([[144.8, 13.5]]);
    expect(parseEventMotion("2026-12-21T19:25:00-00:00...storm...90DEG...10KT...13.5,144.8 oops")).toBeNull();
    expect(parseEventMotion("2026-12-21T19:25:00-00:00...storm...90DEG...10KT...135,144.8")).toBeNull();
  });

  it("counts the whole of a line of storms, not only its points", () => {
    // A north-south line 60 km long, moving east at 30 kt.
    const north = { lat: 41, lon: -100 };
    const south = destination(north, 180, 60);
    const line = { time: "2024-05-21T21:47:00Z", headingDeg: 90, speedKt: 30, positions: [[north.lon, north.lat], [south.lon, south.lat]] as [number, number][] };
    const aheadOfMiddle = destination(destination(north, 180, 30), 90, 27.78);
    expect(stormEta(line, aheadOfMiddle, 12, Date.parse(line.time))).toBeCloseTo(30, 0);
    expect(alongLine(line.positions)).toHaveLength(9);
    expect(alongLine([[-100, 41]])).toEqual([{ lat: 41, lon: -100 }]);
  });

  it("computes ETA only for locations in the path", () => {
    const now = Date.parse("2024-05-21T21:47:00Z");
    const m = parseEventMotion(text)!;
    const ahead = destination({ lat: 41.53, lon: -91.78 }, 60, 55.56); // 30 kt ≈ 55.56 km/h → 60 min
    expect(stormEta(m, ahead, 15, now)).toBeCloseTo(60, 0);
    const behind = destination({ lat: 41.53, lon: -91.78 }, 240, 20);
    expect(stormEta(m, behind, 15, now)).toBeNull();
    const offside = destination(ahead, 150, 40);
    expect(stormEta(m, offside, 15, now)).toBeNull();
  });
});
