import { describe, expect, it } from "vitest";
import type { WeatherAlert } from "../api/types";
import type { DriveAnswer } from "./answer";
import { KINDS, NO_FORECAST } from "./kinds";
import { joined, makeTrip } from "./trip";

const LEAVE = Date.UTC(2026, 11, 24, 14);
const HOUR = 3_600_000;
const { snow, fog, rain, icePossible, iceLikely } = KINDS;
/** East along 47° N, ten minutes and 16 km from one place to the next. */
function answer(kinds: number[][], extra: Partial<DriveAnswer> = {}): DriveAnswer {
  const n = kinds[0]!.length;
  return {
    seconds: (n - 1) * 600, km: (n - 1) * 16, roads: [["I 90", (n - 1) * 16]], off: [0, 0], around: [],
    line: Array.from({ length: n }, (_, i) => [47, -122 + i * 0.21, i * 600, i * 16]),
    places: Array.from({ length: n }, (_, at) => ({ at, zone: at < 3 ? "America/Los_Angeles" : "America/Denver" })),
    weather: { run: LEAVE - 4 * HOUR, kinds, temp: kinds[0]!.map((_, i) => i - 3) },
    ...extra,
  };
}
const alert = (event: string, from: number, to: number, extra: Partial<WeatherAlert> = {}) => {
  const [w, e] = [-122 + from * 0.21, -122 + to * 0.21];
  return { id: `${event}${from}`, event, effective: new Date(LEAVE - HOUR).toISOString(), expires: new Date(LEAVE + 9 * HOUR).toISOString(), ends: null, geometry: { type: "Polygon", coordinates: [[[w, 46.5], [e, 46.5], [e, 47.5], [w, 47.5], [w, 46.5]]] }, ...extra } as WeatherAlert;
};
const town = ({ lon }: { lon: number }) => Promise.resolve(`T${Math.round((lon + 122) / 0.21)}`);
const make = (a: DriveAnswer, alerts: WeatherAlert[] = [], incomplete = false) => makeTrip(a, LEAVE, { alerts, incomplete, checked: LEAVE }, town);

describe("a trip", () => {
  it("joins places into stretches, and finds the worst", async () => {
    const t = await make(answer([[rain, rain, snow, snow | fog, snow | fog, 0, 0, rain]]));
    expect(t.stretches!.map((s) => [s.start, s.end, s.kinds])).toEqual([["T0", "T1", ["rain"]], ["T2", "T4", ["snow", "fog"]], ["T5", "T6", []], ["T7", "T7", ["rain"]]]);
    expect(t.worst).toBe(1);
    expect(t.stretches![1]).toMatchObject({ from: 900, to: 2700, low: -1, high: 1, zone: "America/Los_Angeles" });
    // They follow one another without a gap, from the start to the end.
    expect(t.stretches!.map((s) => s.from)).toEqual([0, ...t.stretches!.slice(0, -1).map((s) => s.to)]);
    expect(t.stretches!.at(-1)!.to).toBe(t.seconds);
  });

  it("never makes a bad place disappear between two better ones", () => {
    expect(joined([0, iceLikely, 0])).toEqual([[0, 0], [1, 1], [2, 2]]);
    expect(joined([snow, 0, snow])).toEqual([[0, 2]]);
    expect(joined([snow, NO_FORECAST, snow])).toEqual([[0, 0], [1, 1], [2, 2]]);
  });

  it("says where there's no forecast, instead of nothing bad", async () => {
    const t = await make(answer([[0, 0, NO_FORECAST, NO_FORECAST]]));
    expect(t.stretches!.map((s) => s.kinds)).toEqual([[], null]);
    expect(t.worst).toBeNull();
    expect(t.times[0]!.score).toBeNull();
    const none = await make(answer([[0, 0]], { weather: null }), [alert("Winter Storm Warning", 0, 1)]);
    expect([none.stretches, none.run, none.warnings.length, none.zones]).toEqual([null, null, 1, ["America/Los_Angeles", "America/Los_Angeles"]]);
  });

  it("names a warning once for all its zones, and keeps an official one apart from the forecast's ice", async () => {
    const t = await make(answer([[0, 0, 0, 0, 0, 0]]), [alert("Winter Weather Advisory", 1, 2), alert("Winter Weather Advisory", 2, 3), alert("Ice Storm Warning", 4, 5)]);
    expect(t.warnings.map((w) => [w.event, w.parts.length])).toEqual([["Ice Storm Warning", 1], ["Winter Weather Advisory", 1]]);
    expect(t.stretches!.every((s) => s.kinds!.length === 0)).toBe(true);
  });

  it("leaves out what's for boats, beaches and gardens", async () => {
    const t = await make(answer([[0, 0, 0]]), ["Storm Warning", "Gale Warning", "Coastal Flood Advisory", "High Surf Advisory", "Freeze Warning", "Rip Current Statement", "Winter Storm Warning", "Flood Watch"].map((e) => alert(e, 0, 2)));
    expect(t.warnings.map((w) => w.event)).toEqual(["Winter Storm Warning", "Flood Watch"]);
  });

  it("tells of a tornado warning anywhere on the way now, even when it's over before they'd be there", async () => {
    const t = await make(answer([Array.from({ length: 20 }, () => 0)]), [alert("Tornado Warning", 17, 18, { expires: new Date(LEAVE + 0.5 * HOUR).toISOString() })]);
    expect(t.warnings).toEqual([]);
    expect(t.now.map((w) => [w.event, w.act])).toEqual([["Tornado Warning", true]]);
  });

  describe("leaving later", () => {
    const bad = [snow, snow, snow, 0];
    const good = [0, 0, rain, 0];
    it("is only better when it's clearly less bad and nothing is in effect then", async () => {
      expect((await make(answer([bad, bad, good]))).better).toBe(2);
      expect((await make(answer([bad, [snow, snow, 0, 0], good]))).better).toBe(2);
      expect((await make(answer([bad, bad, good]), [alert("Winter Storm Warning", 0, 1)])).better).toBeNull();
      // Over before the third hour, with half an hour to spare.
      expect((await make(answer([bad, bad, good]), [alert("Winter Storm Warning", 0, 1, { expires: new Date(LEAVE + 1.4 * HOUR).toISOString() })])).better).toBe(2);
    });
    it("is never better by what isn't known, or when little is wrong now", async () => {
      expect((await make(answer([bad, [0, 0, 0, NO_FORECAST]]))).better).toBeNull();
      expect((await make(answer([bad, good]), [], true)).better).toBeNull();
      expect((await make(answer([[icePossible, 0, 0, 0], [0, 0, 0, 0]]))).better).toBeNull();
    });
  });

  it("names a road whose closed part isn't known, in winter only", async () => {
    const roads: DriveAnswer["roads"] = [["SD 87", 20], ["US 16", 60]];
    expect((await make(answer([[0, 0]], { roads }))).unchecked).toEqual(["Needles Highway"]);
    expect((await makeTrip(answer([[0, 0]], { roads }), Date.UTC(2026, 7, 1), { alerts: [], incomplete: false, checked: 0 }, town)).unchecked).toEqual([]);
  });
});
