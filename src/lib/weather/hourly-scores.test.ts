import { describe, expect, it } from "vitest";
import type { Forecast } from "../api/open-meteo";
import { DRONE_PROFILES } from "../science/scores";
import { flyabilityAt } from "./hourly-scores";

/** One early-afternoon hour in Norman, OK, from a model with 10 m wind only. */
function hour(values: Record<string, number | null>): Forecast {
  const hourly: Record<string, (number | null)[]> = { time: [Date.parse("2026-06-21T18:00:00Z") / 1000] };
  const all = { wind10: 4, dir10: 180, wind80: null, dir80: null, wind120: null, dir120: null, wind180: null, dir180: null, gust10: 5, precipProb: 0, precip: 0, temp: 22, dewPoint: 8, cloud: 0, cloudLow: 0, cloudMid: 0, cloudHigh: 0, visibility: 20000, code: 0, ...values };
  for (const [k, v] of Object.entries(all)) hourly[k] = [v];
  return { hourly } as unknown as Forecast;
}

const opts = { altitudeM: 120, profile: DRONE_PROFILES[0]!, lat: 35.22, lon: -97.44 };

describe("flyabilityAt", () => {
  it("is never good to fly in an hour with a thunderstorm, whatever the chance", () => {
    const wind = { wind80: 5, dir80: 190 };
    const at = (code: number | null, precipProb: number | null) => flyabilityAt(hour({ ...wind, code, precipProb }), 0, opts).result;
    expect(at(0, 10).status).toBe("go");
    expect([at(95, 5), at(96, 29)].map((r) => [r.status, r.factors.find((f) => f.key === "thunder")!.detail])).toEqual([["caution", "Possible this hour"], ["caution", "Possible this hour"]]);
    expect([at(95, 50), at(95, null)].map((r) => r.factors.find((f) => f.key === "thunder")!.status)).toEqual(["no-go", "no-go"]);
    expect(at(null, 10).factors.find((f) => f.key === "thunder")).toMatchObject({ status: "caution", unknown: true });
  });
  it("extrapolates 10 m wind up to flight altitude", () => {
    const r = flyabilityAt(hour({}), 0, opts);
    expect(r.atAlt!.speedMs).toBeCloseTo(4 * 12 ** (1 / 7));
    expect(r.gustAtAlt).toBeCloseTo(4 * 12 ** (1 / 7) + 1);
  });

  it("calls wind worked out from the ground an estimate, never good to fly by", () => {
    const wind = (values: Record<string, number | null>, altitudeM = 120) => flyabilityAt(hour(values), 0, { ...opts, altitudeM }).result.factors.find((f) => f.key === "wind")!;
    expect(wind({})).toMatchObject({ status: "caution", unknown: true });
    expect(wind({}).detail).toContain("estimated from the wind near the ground");
    // The gusts up there are worked out from it.
    expect(flyabilityAt(hour({}), 0, opts).result.factors.find((f) => f.key === "gust")).toMatchObject({ status: "caution", unknown: true });
    // Too much is too much, estimated or not.
    expect(wind({ wind10: 9 })).toMatchObject({ status: "no-go" });
    expect(wind({ wind10: 9 }).unknown).toBeUndefined();
    // One level above the ground is enough to go by.
    expect(wind({ wind80: 5, dir80: 190 })).toMatchObject({ status: "go" });
  });

  it("lets it gust as far above the wind up there as near the ground, not many times over on a night that's calm below", () => {
    const night = { wind10: 3, gust10: 6, wind80: 9, dir80: 190, wind120: 10, dir120: 200 };
    expect(flyabilityAt(hour(night), 0, opts).gustAtAlt).toBeCloseTo(13, 0); // was 20
    // Never less than what's measured below.
    expect(flyabilityAt(hour({ wind10: 6, gust10: 11, wind80: 5, dir80: 190, wind120: 4, dir120: 190 }), 0, opts).gustAtAlt).toBeCloseTo(11);
  });

  it("is good to fly when everything is known and calm", () => {
    expect(flyabilityAt(hour({ wind80: 5, dir80: 190 }), 0, opts).result.status).toBe("go");
  });

  it("doesn't call missing gusts or rain chances calm", () => {
    const r = flyabilityAt(hour({ wind80: 5, dir80: 190, gust10: null, precipProb: null }), 0, opts);
    expect(r.gustAtAlt).toBeNull();
    expect(r.result.status).toBe("caution");
    expect(r.result.factors.filter((f) => f.status === "caution").map((f) => f.key)).toEqual(["gust", "precip"]);
  });

  it("doesn't call the ceiling unlimited when the forecast has no layers of cloud", () => {
    const layers = { wind80: 5, dir80: 190, cloudLow: null, cloudMid: null, cloudHigh: null };
    const at = (values: Record<string, number | null>) => flyabilityAt(hour({ ...layers, ...values }), 0, opts);
    expect(at({ cloud: 80 }).ceiling).toBeNull();
    expect(at({ cloud: 80 }).result.factors.find((f) => f.key === "ceiling")).toMatchObject({ status: "caution", detail: "No data" });
    expect(at({ cloud: null }).ceiling).toBeNull();
    // Less than half the sky is no ceiling, whatever its height.
    expect(at({ cloud: 20 }).ceiling).toMatchObject({ baseM: null });
    expect(at({ cloud: 20 }).result.status).toBe("go");
  });
});
