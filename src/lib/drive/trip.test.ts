import { describe, expect, it } from "vitest";
import type { WeatherAlert } from "../api/types";
import type { DriveAnswer } from "./answer";
import { KINDS, NO_FORECAST } from "./kinds";
import { joined, makeTrip } from "./trip";

const LEAVE = Date.UTC(2026, 11, 24, 14);
const HOUR = 3_600_000;
/** Right where a line begins and ends. */
const doors = ({ line }: DriveAnswer) => [line[0]!, line.at(-1)!].map(([lat, lon]) => ({ lat, lon })) as [{ lat: number; lon: number }, { lat: number; lon: number }];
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
  return { id: `${event}${from}`, event, tags: [], description: "", headline: null, lean: true, effective: new Date(LEAVE - HOUR).toISOString(), expires: new Date(LEAVE + 9 * HOUR).toISOString(), ends: null, geometry: { type: "Polygon", coordinates: [[[w, 46.5], [e, 46.5], [e, 47.5], [w, 47.5], [w, 46.5]]] }, ...extra } as WeatherAlert;
};
const town = ({ lon }: { lon: number }) => Promise.resolve(`T${Math.round((lon + 122) / 0.21)}`);
const make = (a: DriveAnswer, alerts: WeatherAlert[] = [], incomplete = false) => makeTrip(a, doors(a), LEAVE, { alerts, incomplete, checked: LEAVE }, town);

describe("a trip", () => {
  it("looks for roads that flood only where a flash flood warning is on the way, and goes on without their list", async () => {
    const a = answer([[0, 0, 0, 0]]);
    const creek = { lon: -121.9, lat: 47.0001, road: "I-90", creek: "Issaquah Creek", rate: 3 };
    let asked = 0;
    const flooding = async (alerts: WeatherAlert[], crossings = async () => (asked++, [creek])) => (await makeTrip(a, doors(a), LEAVE, { alerts, incomplete: false, checked: LEAVE, crossings }, town)).flooding;
    expect(await flooding([alert("Flood Watch", 0, 2)])).toBeNull();
    expect(asked).toBe(0);
    expect((await flooding([alert("Flash Flood Warning", 0, 2)]))!.roads).toMatchObject([{ road: "I-90", creek: "Issaquah Creek" }]);
    expect(await flooding([alert("Flash Flood Warning", 0, 2)], () => Promise.reject(new Error("gone")))).toEqual({ roads: [], more: false });
  });

  it("joins places into stretches, and finds the worst", async () => {
    const t = await make(answer([[rain, rain, snow, snow | fog, snow | fog, 0, 0, rain]]));
    expect(t.stretches!.map((s) => [s.start, s.end, s.kinds])).toEqual([["T0", "T1", ["rain"]], ["T2", "T4", ["snow", "fog"]], ["T5", "T6", []], ["T7", "T7", ["rain"]]]);
    expect(t.worst).toBe(1);
    expect(t.stretches![1]).toMatchObject({ from: 900, to: 2700, low: -1, high: 1, zone: "America/Los_Angeles" });
    // They follow one another without a gap, from the start to the end.
    expect(t.stretches!.map((s) => s.from)).toEqual([0, ...t.stretches!.slice(0, -1).map((s) => s.to)]);
    expect(t.stretches!.at(-1)!.to).toBe(t.seconds);
  });

  it("says of possible ice that it's nearby where the road is too warm for it all along", async () => {
    const warm = answer([[icePossible, icePossible, 0]]);
    const at = async (temp: number[]) => (await make({ ...warm, weather: { ...warm.weather!, temp } })).stretches![0]!.iceNearby;
    expect([await at([6, 5, 5]), await at([6, 2.8, 5]), await at([-1, 6, 5])]).toEqual([true, false, false]);
    const likely = answer([[iceLikely, iceLikely | icePossible, 0]]);
    expect((await make({ ...likely, weather: { ...likely.weather!, temp: [6, 6, 6] } })).stretches![0]!.iceNearby).toBe(false);
  });

  it("speaks of ice only when it's cold somewhere, or when it isn't known", async () => {
    const cold = async (kinds: number, temp: (number | null)[]) => {
      const a = answer([[kinds, 0]]);
      return (await make({ ...a, weather: { ...a.weather!, temp } })).cold;
    };
    expect([await cold(0, [20, 5]), await cold(0, [20, 6]), await cold(0, [20, null]), await cold(icePossible, [20, 20])]).toEqual([true, false, true, true]);
  });

  it("says when it's too far ahead for thunderstorms", async () => {
    const a = answer([[0, 0]]);
    const from = async (hours: number) => (await make({ ...a, weather: { ...a.weather!, run: LEAVE - hours * HOUR } })).thunderUnknown;
    expect([await from(35), await from(36)]).toEqual([false, true]);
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

  it("leaves out what's for boats, beaches and gardens, but not water or what closes roads", async () => {
    const names = async (events: string[]) => (await make(answer([[0, 0, 0]]), events.map((e) => alert(e, 0, 2)))).warnings.map((w) => w.event).sort();
    expect(await names(["Storm Warning", "Gale Warning", "High Surf Warning", "Freeze Warning", "Rip Current Statement", "Special Weather Statement", "Air Quality Alert"])).toEqual([]);
    const listed = ["Civil Emergency Message", "Coastal Flood Advisory", "Coastal Flood Warning", "Flash Flood Statement", "Flood Watch", "Lakeshore Flood Warning", "Winter Storm Warning"];
    expect(await names(listed)).toEqual(listed);
  });

  it("keeps a flood that's out until further notice, however far ahead, and says so", async () => {
    const flood = alert("Flood Warning", 0, 2, { expires: new Date(LEAVE - 0.8 * HOUR).toISOString() });
    // Its message runs out before the water comes, too.
    const later = alert("Flood Warning", 1, 2, { onset: new Date(LEAVE + 20 * HOUR).toISOString(), expires: new Date(LEAVE + 10 * HOUR).toISOString() });
    const inTime = (hours: number, a: WeatherAlert) => makeTrip(answer([[0, 0, 0]]), doors(answer([[0, 0, 0]])), LEAVE + hours * HOUR, { alerts: [a], incomplete: false, checked: LEAVE }, town);
    expect((await inTime(26, flood)).warnings.map((w) => [w.event, w.ends])).toEqual([["Flood Warning", null]]);
    expect((await inTime(26, later)).warnings).toHaveLength(1);
    expect((await inTime(0, later)).warnings).toHaveLength(0);
    // One that has an end ends, and so does another kind's message.
    expect((await inTime(26, { ...flood, ends: new Date(LEAVE + 2 * HOUR).toISOString() })).warnings).toHaveLength(0);
    expect((await inTime(26, alert("Winter Storm Warning", 0, 2))).warnings).toHaveLength(0);
  });

  it("never gives an end that can't be read as a time", async () => {
    expect((await make(answer([[0, 0, 0]]), [alert("Winter Storm Warning", 0, 2, { expires: "soon" })])).warnings[0]!.ends).toBeNull();
  });

  it("looks at the way from the door to the first road and from the last one too", async () => {
    const far = [{ lat: 47.4, lon: -122 }, { lat: 46.6, lon: -121.58 }] as const;
    const at = (lat: number, lon: number) => ({ ...alert("Tornado Warning", 0, 1), geometry: { type: "Polygon", coordinates: [[[lon - 0.02, lat - 0.02], [lon + 0.02, lat - 0.02], [lon + 0.02, lat + 0.02], [lon - 0.02, lat + 0.02], [lon - 0.02, lat - 0.02]]] } }) as WeatherAlert;
    for (const a of [at(47.4, -122), at(47.2, -122), at(46.6, -121.58)]) {
      const t = await makeTrip(answer([[0, 0, 0]]), far, LEAVE, { alerts: [a], incomplete: false, checked: LEAVE }, town);
      expect([t.now.length, t.warnings.length]).toEqual([1, 1]);
    }
  });

  it("doesn't take an alert without an outline for none", async () => {
    expect((await make(answer([[0, 0]]), [alert("Winter Storm Warning", 0, 1, { geometry: null })])).incomplete).toBe(true);
    expect((await make(answer([[0, 0]]), [alert("Gale Warning", 0, 1, { geometry: null })])).incomplete).toBe(false);
    expect((await make(answer([[0, 0]]), [alert("Winter Storm Warning", 0, 1, { geometry: { type: "MultiPolygon", coordinates: [] } })])).incomplete).toBe(true);
  });

  it("tells of a tornado warning anywhere on the way now, even when it's over before they'd be there", async () => {
    const t = await make(answer([Array.from({ length: 20 }, () => 0)]), [alert("Tornado Warning", 17, 18, { expires: new Date(LEAVE + 0.5 * HOUR).toISOString() })]);
    expect(t.warnings).toEqual([]);
    expect(t.now.map((w) => [w.event, w.act])).toEqual([["Tornado Warning", true]]);
  });

  describe("a stretch under an alert", () => {
    const calm = answer([[0, 0, 0, 0, 0, 0]]);
    it("says so, at every stretch it lies over and no other, however calm the forecast", async () => {
      const t = await make(answer([[rain, rain, 0, 0, snow, snow]]), [alert("Winter Storm Warning", 2.2, 5)]);
      expect(t.stretches!.map((s) => s.warned)).toEqual([[], [{ event: "Winter Storm Warning", act: false, then: true, whole: false }], [{ event: "Winter Storm Warning", act: false, then: true, whole: true }]]);
    });
    it("has the ones to act on first, and one that will be over by then as out right now", async () => {
      const over = { expires: new Date(LEAVE + 0.2 * HOUR).toISOString() };
      const far = answer([Array.from({ length: 20 }, () => 0)]);
      const t = await make(far, [alert("Winter Storm Warning", 0, 19), alert("Tornado Warning", 17, 18, over)]);
      expect(t.stretches![0]!.warned).toEqual([{ event: "Tornado Warning", act: true, then: false, whole: false }, { event: "Winter Storm Warning", act: false, then: true, whole: true }]);
    });
    it("knows an emergency by its name", async () => {
      const t = await make(calm, [alert("Tornado Warning", 1, 2, { tags: ["TORNADO EMERGENCY"] }), alert("Tornado Warning", 3, 4)]);
      expect([t.now, t.warnings].map((l) => l.map((w) => w.event))).toEqual([["Tornado Emergency", "Tornado Warning"], ["Tornado Emergency", "Tornado Warning"]]);
    });
    it("holds at the doors too, where the way has no length", async () => {
      const box = (lat: number, lon: number) => ({ geometry: { type: "Polygon", coordinates: [[[lon - 0.02, lat - 0.02], [lon + 0.02, lat - 0.02], [lon + 0.02, lat + 0.02], [lon - 0.02, lat + 0.02], [lon - 0.02, lat - 0.02]]] } }) as Partial<WeatherAlert>;
      for (const at of [box(47.4, -122), box(46.6, -121.58)]) {
        const t = await makeTrip(answer([[0, 0, 0]]), [{ lat: 47.4, lon: -122 }, { lat: 46.6, lon: -121.58 }], LEAVE, { alerts: [alert("Tornado Warning", 0, 1, at)], incomplete: false, checked: LEAVE }, town);
        expect(t.stretches!.flatMap((s) => s.warned.map((w) => w.event))).toEqual(["Tornado Warning"]);
      }
    });
    it("counts orders to leave or to stay in, a surge and a hurricane as something to act on now", async () => {
      const events = ["Evacuation Immediate", "Shelter In Place Warning", "Civil Danger Warning", "Hazardous Materials Warning", "Storm Surge Warning", "Hurricane Warning", "Flash Flood Warning", "Snow Squall Warning", "Dust Storm Warning", "Dam Break Emergency"];
      expect((await make(calm, events.map((e) => alert(e, 0, 5)))).now.map((w) => w.event).sort()).toEqual([...events].sort());
      expect((await make(calm, ["Winter Storm Warning", "Tornado Watch", "Flood Warning"].map((e) => alert(e, 0, 5)))).now).toEqual([]);
    });
  });

  describe("what is out now and set to end before they'd be there", () => {
    const leaving = (alerts: WeatherAlert[], kinds = [[0, 0, 0]]) => makeTrip(answer(kinds), doors(answer(kinds)), LEAVE + 3 * HOUR, { alerts, incomplete: false, checked: LEAVE }, town);
    const until = (hours: number) => ({ expires: new Date(LEAVE + hours * HOUR).toISOString() });
    it("is told, a tornado watch and a flood warning alike, and shown at its stretches", async () => {
      for (const event of ["Tornado Watch", "Flood Warning"]) {
        const t = await leaving([alert(event, 0, 2, { ...until(2), ends: new Date(LEAVE + 2 * HOUR).toISOString() })]);
        expect([t.now, t.warnings, t.over.map((w) => [w.event, w.ends])]).toEqual([[], [], [[event, LEAVE + 2 * HOUR]]]);
        expect(t.stretches![0]!.warned).toEqual([{ event, act: false, then: false, whole: true }]);
      }
    });
    it("isn't told twice, and not when it's elsewhere, over or still to begin", async () => {
      expect((await leaving([alert("Tornado Watch", 0, 2, until(9))])).over).toEqual([]);
      expect((await leaving([alert("Tornado Warning", 0, 2, until(1))])).over).toEqual([]);
      expect((await leaving([alert("Tornado Watch", 30, 40, until(2)), alert("Flood Watch", 0, 2, until(-2)), alert("Wind Advisory", 0, 2, { onset: new Date(LEAVE + 20 * HOUR).toISOString(), ...until(30) })])).over).toEqual([]);
    });
    it("lets no time be better while it's a storm watch", async () => {
      const kinds = [[snow, snow, snow], [0, 0, 0]];
      expect((await leaving([alert("Severe Thunderstorm Watch", 0, 2, until(2))], kinds)).better).toBeNull();
      expect((await leaving([alert("Wind Advisory", 0, 2, until(2))], kinds)).better).toBe(1);
    });
  });

  it("says when the way goes through another country", async () => {
    const angle = await makeTrip(answer([[0, 0]]), [{ lat: 48.9, lon: -95.31 }, { lat: 49.37, lon: -95.15 }], LEAVE, { alerts: [], incomplete: false, checked: LEAVE }, town);
    expect(angle.abroad).toEqual(["Canada"]);
    expect((await make(answer([[0, 0]]))).abroad).toEqual([]);
  });

  describe("leaving later", () => {
    const bad = [snow, snow, snow, 0];
    const good = [0, 0, rain, 0];
    it("is only better when it's clearly less bad and nothing is in effect then", async () => {
      expect((await make(answer([bad, bad, good]))).better).toBe(2);
      expect((await make(answer([bad, [snow, snow, 0, 0], good]))).better).toBe(2);
      expect((await make(answer([bad, bad, good]), [alert("Winter Storm Warning", 0, 1)])).better).toBeNull();
      // A watch says that it may well come.
      expect((await make(answer([bad, bad, good]), [alert("Tornado Watch", 0, 1)])).better).toBeNull();
      // Over before the third hour, with half an hour to spare.
      expect((await make(answer([bad, bad, good]), [alert("Winter Storm Warning", 0, 1, { expires: new Date(LEAVE + 1.4 * HOUR).toISOString() })])).better).toBe(2);
    });
    it("is never better while a warning to act on is out on the way, or part of it isn't looked at", async () => {
      const soonOver = { expires: new Date(LEAVE + 0.3 * HOUR).toISOString() };
      expect((await make(answer([bad, bad, good]), [alert("Tornado Warning", 0, 1, soonOver)])).better).toBeNull();
      expect((await makeTrip(answer([bad, bad, good]), [{ lat: 48.9, lon: -95.31 }, { lat: 49.37, lon: -95.15 }], LEAVE, { alerts: [], incomplete: false, checked: LEAVE }, town)).better).toBeNull();
    });
    it("is never better because thunderstorms aren't forecast that far", async () => {
      const storm = [KINDS.thunder, KINDS.thunder, KINDS.thunder, KINDS.thunder];
      const calm = [0, 0, 0, 0];
      // Half an hour's drive; thunder is forecast until two hours after the first time of leaving.
      const make2 = (kinds: number[][], temp: number[]) => {
        const a = answer(kinds);
        return make({ ...a, weather: { ...a.weather!, run: LEAVE - 34 * HOUR, temp } });
      };
      const summer = await make2([storm, storm, calm, calm], [25, 25, 25, 25]);
      expect(summer.times.map((x) => x.score)).toEqual([16, 16, null, null]);
      expect(summer.better).toBeNull();
      // Warm, and only later times would have had thunder: not known either.
      expect((await make2([calm, calm, calm], [25, 25, 25, 25])).times.map((x) => x.score)).toEqual([0, 0, null]);
      // One that is near enough may be better.
      expect((await make2([storm, calm, calm], [25, 25, 25, 25])).better).toBe(1);
      // In winter's snow the advice stays, unless there's thunder in it.
      expect((await make2([bad, bad, good], [-5, -5, -5, -5])).better).toBe(2);
      expect((await make2([bad, [snow | KINDS.thunder, 0, 0, 0], good], [-5, -5, -5, -5])).times[2]!.score).toBeNull();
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
    expect((await makeTrip(answer([[0, 0]], { roads }), doors(answer([[0, 0]])), Date.UTC(2026, 7, 1), { alerts: [], incomplete: false, checked: 0 }, town)).unchecked).toEqual([]);
  });

  it("lists a gale warning only where the way lies over the water for a while, by its exact outline, and is never without another warning for it", async () => {
    const a = answer([[0, 0, 0, 0, 0]]);
    const gale = alert("Gale Warning", 1, 3, { category: "marine" });
    const shape = (from: number, to: number) => ({ type: "Polygon" as const, coordinates: [[[-122 + from * 0.21, 46.9], [-122 + to * 0.21, 46.9], [-122 + to * 0.21, 47.1], [-122 + from * 0.21, 47.1], [-122 + from * 0.21, 46.9]]] });
    const trip = (exact?: (x: WeatherAlert) => ReturnType<typeof shape> | null) => makeTrip(a, doors(a), LEAVE, { alerts: [gale, alert("High Wind Warning", 0, 4)], incomplete: false, checked: LEAVE, exact }, town);
    const events = async (exact?: Parameters<typeof trip>[0]) => (await trip(exact)).warnings.map((w) => w.event);
    expect(await events(() => shape(1.5, 2.5))).toEqual(["High Wind Warning", "Gale Warning"]);
    // A road beside the water, 1 km of it inside; no exact outline; none asked for.
    expect(await events(() => shape(1.5, 1.56))).toEqual(["High Wind Warning"]);
    expect(await events(() => null)).toEqual(["High Wind Warning"]);
    expect(await events()).toEqual(["High Wind Warning"]);
    // Then it may be on the way all the same, and the page can't say that there's none; not so far from here.
    expect([(await trip(() => shape(1.5, 1.56))).incomplete, (await trip(() => null)).incomplete, (await trip()).incomplete]).toEqual([false, true, true]);
    const inland = alert("Storm Warning", 40, 42, { category: "marine" });
    expect((await makeTrip(a, doors(a), LEAVE, { alerts: [inland], incomplete: false, checked: LEAVE, exact: () => null }, town)).incomplete).toBe(false);
    const bridge = (await trip(() => shape(1.5, 2.5))).warnings.find((w) => w.event === "Gale Warning")!;
    expect(bridge.parts).toHaveLength(1);
    expect(bridge.parts[0]!.from).toBeCloseTo(24, 0);
    expect(bridge.parts[0]!.to).toBeCloseTo(40, 0);
  });

  it("calls no time better while freezing rain is reported on the way", async () => {
    const a = answer([[snow, snow, snow], [0, 0, 0]]);
    const go = (airports: { id: string; town: string; lat: number; lon: number; at: number; falls: string }[]) => makeTrip(a, doors(a), LEAVE, { alerts: [], incomplete: false, checked: LEAVE, airports }, town);
    expect((await go([])).better).toBe(1);
    const icy = await go([{ id: "KXXX", town: "Icy", lat: 47, lon: -121.8, at: LEAVE - 600_000, falls: "FZRA" }]);
    expect(icy).toMatchObject({ better: null, cold: true, reported: [{ kind: "ice", town: "Icy" }] });
  });
});
