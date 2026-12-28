import { describe, expect, it } from "vitest";
import type { Forecast } from "../api/forecast-shape";
import type { AirportNow } from "./now";
import { skyNear, withSkyNear } from "./word";

const NOW = Date.parse("2026-12-28T18:00:00Z");
const HERE = { lat: 35.4, lon: -97.6 };
const port = (over: Partial<AirportNow> = {}): AirportNow => ({ id: "KOKC", town: "Oklahoma City", lat: 35.39, lon: -97.6, at: NOW - 8 * 60_000, falls: "", sky: 4, ...over });
const s = NOW / 1000;
const forecast = (code: number, over: object = {}) => ({ ...HERE, current: { code, ...over }, hourly: { time: [s - 3600, s, s + 3600, s + 7200], code: [1, 1, code, 1] } }) as unknown as Forecast;
const codes = (f: Forecast) => [f.current.code, f.hourly.code];

describe("the sky an airport nearby reports", () => {
  it("is that of the nearest one that says it, within 10 km and an hour", () => {
    const far = port({ id: "KTIK", lat: 35.6 });
    expect(skyNear([far, port({ id: "KPWA", lat: 35.44 }), port()], HERE, NOW)!.id).toBe("KOKC");
    expect(skyNear([port({ sky: undefined }), port({ id: "KPWA", lat: 35.44 })], HERE, NOW)!.id).toBe("KPWA");
    for (const none of [[far], [port({ at: NOW - 61 * 60_000 })], [port({ at: NOW + 3_600_000 })], [], undefined]) expect(skyNear(none, HERE, NOW)).toBeNull();
  });
  it("isn't that of a station on a mountain above it, whose rain and snow aren't the place's either", () => {
    const [summit, valley] = [port({ id: "KTOP", elevM: 1500 }), port({ id: "KPWA", lat: 35.44, elevM: 420 })];
    expect(skyNear([summit], { ...HERE, elevM: 390 }, NOW)).toBeNull();
    expect(skyNear([summit, valley], { ...HERE, elevM: 390 }, NOW)!.id).toBe("KPWA");
    // Without the place's height the lowest one's stands for it, and one that doesn't tell its own counts.
    expect(skyNear([summit, valley], HERE, NOW)!.id).toBe("KPWA");
    expect(skyNear([port()], { ...HERE, elevM: 390 }, NOW)!.id).toBe("KOKC");
  });
  it("wins over the forecast's word, for now and the hour we're in", () => {
    expect(codes(withSkyNear(forecast(0), NOW, port()))).toEqual([4, [1, 1, 4, 1]]);
    expect(codes(withSkyNear(forecast(3), NOW, port({ sky: 1 })))).toEqual([1, [1, 1, 1, 1]]);
  });
  it("only adds cloud where a machine alone looked: it sees none high up", () => {
    expect(codes(withSkyNear(forecast(4), NOW, port({ sky: 1, skyLeast: true })))[0]).toBe(4);
    expect(codes(withSkyNear(forecast(0), NOW, port({ sky: 2, skyLeast: true })))[0]).toBe(2);
  });
  it("changes nothing while something falls, here or nearby, nor a Canadian station's word, nor when it's old by now", () => {
    const same = [forecast(61), forecast(45), forecast(0, { reported: {} }), { ...forecast(0), source: "eccc" }];
    for (const f of same) expect(withSkyNear(f, NOW, port())).toBe(f);
    const f = forecast(0);
    expect(withSkyNear(f, NOW + 3_600_000, port())).toBe(f);
    expect(withSkyNear(f, NOW, null)).toBe(f);
  });
});
