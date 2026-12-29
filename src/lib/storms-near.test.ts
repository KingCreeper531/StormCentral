import { describe, expect, it } from "vitest";
import type { StormCell } from "./feeds/storm-cells";
import type { WeatherAlert } from "./api/types";
import { destination } from "./geo";
import "./i18n/all";
import { translator } from "./i18n/core";
import { incomingStorms } from "./storm-eta";
import type { Warned } from "./storm-course";
import { cellOnlyRain, fallsHere, stormsNear, stormsNearWords } from "./storms-near";

const HOME = { lat: 41.52, lon: -72.08 };
const NOW = Date.parse("2026-12-25T06:30:00Z");
let n = 0;
/** A strong storm so many km off on that side, moving from there, `ago` minutes after its scan. */
const storm = (side: number, km: number, fromDeg: number | null, speedKt = 30, more: Partial<StormCell> = {}, ago = 4) =>
  ({ id: `R${++n}-A`, radar: `R${n}`, stormId: "A", ...destination(HOME, side, km), time: new Date(NOW - ago * 60_000).toISOString(), motion: fromDeg == null ? null : { fromDeg, speedKt }, tvs: null, meso: null, maxHailIn: 1, severeHailProb: 60, hailProb: 90, maxDbz: 60, ...more }) as StormCell;
const soft = (warnings: WeatherAlert[] = [], warned: Warned = null) => cellOnlyRain(HOME, warnings, NOW, warned);
const is = (...cells: StormCell[]) => stormsNear(cells, HOME, NOW, soft());
const AWAY = () => storm(45, 100, 225);

describe("whether any storm comes", () => {
  it("is none only where each that could matter is ruled out", () => {
    expect(is(AWAY(), storm(90, 150, 270))).toEqual({ is: "none" });
    expect(is()).toEqual({ is: "none" });
    // Its motion isn't known, it hardly moves, or nobody has seen it for a while: near enough to be here within the hour.
    expect(is(AWAY(), storm(200, 150, null))).toEqual({ is: "unsure", n: 1 });
    expect(is(AWAY(), storm(200, 30, 90, 5))).toEqual({ is: "unsure", n: 1 });
    expect(is(AWAY(), storm(200, 90, 20, 30, {}, 25))).toEqual({ is: "unsure", n: 1 });
    // Too far for that.
    expect(is(AWAY(), storm(200, 170, null), storm(200, 60, 90, 5))).toEqual({ is: "none" });
    // An ordinary strong storm isn't on the list, and counts all the same.
    expect(is(AWAY(), storm(200, 90, null, 0, { maxHailIn: null, severeHailProb: 0, maxDbz: 55 }))).toEqual({ is: "unsure", n: 1 });
  });
  it("counts each storm once, and has the first one's minutes", () => {
    const one = storm(225, 40, 225);
    const twin = { ...storm(225, 42, 225), radar: "X" };
    const first = Math.min(...[one, twin].map((c) => incomingStorms([c], HOME, NOW, { inside: () => false, clear: () => true })[0]!.etaMin));
    expect(is(one, twin, AWAY())).toEqual({ is: "comes", n: 1, eta: first });
    expect(is(one, storm(300, 30, 300))).toMatchObject({ is: "comes", n: 2 });
    expect(is(storm(0, 2, null), one)).toEqual({ is: "over" });
  });
  it("gives an ordinary storm no minutes from 16 on, unless an official warning holds at it", () => {
    const rain = storm(225, 30, 225, 60, { maxHailIn: 0, severeHailProb: 0, hailProb: 0, maxDbz: 55, vil: 3 });
    const far = { ...rain, ...destination(HOME, 225, 60) };
    expect(is(rain)).not.toHaveProperty("vague");
    expect(is(far)).toMatchObject({ is: "comes", n: 1, vague: true });
    expect(stormsNearWords(is(far), translator("en"), null, true)!.line).toBe("A storm is coming toward you, near you within the hour, maybe soon.");
    expect(stormsNearWords(is({ ...rain, ...destination(HOME, 225, 80) }), translator("en"), null, true)!.line).toBe("A storm is coming toward you, near you within the hour.");
    // One that is no storm, by our server: rain or snow, while nothing else comes.
    const none = stormsNear([far], HOME, NOW, soft(), [far.id]);
    expect(stormsNearWords(none, translator("en"), null, true)!.line).toBe("Rain or snow is coming toward you, by the radar, near you within the hour, maybe soon.");
    // Not once the page's own numbers say more, in any radar's entry. One that only has another name now stays what it is.
    expect(stormsNear([{ ...far, vil: 40, maxDbz: 63 }], HOME, NOW, soft(), [far.id])).not.toHaveProperty("echo");
    expect(stormsNear([far, { ...far, id: "OTH-X1", radar: "OTH", vil: 45, maxDbz: 64 }], HOME, NOW, soft(), [far.id])).not.toHaveProperty("echo");
    expect(stormsNear([far, { ...far, id: "OTH-X1", radar: "OTH" }], HOME, NOW, soft(), ["OTH-X1"])).toHaveProperty("echo");
    expect(stormsNear([far, storm(270, 40, 270, 60)], HOME, NOW, soft(), [far.id])).not.toHaveProperty("echo");
    expect(stormsNear([far], HOME, NOW, soft([], "unknown"), [far.id])).not.toHaveProperty("echo");
    const [w, e] = [far.lon - 0.5, far.lon + 0.5];
    const warning = { event: "Severe Thunderstorm Warning", source: "nws", ends: null, expires: new Date(NOW + 30 * 60_000).toISOString(), geometry: { type: "Polygon", coordinates: [[[w, far.lat - 0.5], [e, far.lat - 0.5], [e, far.lat + 0.5], [w, far.lat + 0.5], [w, far.lat - 0.5]]] } } as unknown as WeatherAlert;
    expect(stormsNear([far], HOME, NOW, soft([warning]))).not.toHaveProperty("vague");
    // Nor while the warnings aren't known, or beside Canada, whose list isn't asked here.
    expect(stormsNear([far], HOME, NOW, soft([], "unknown"))).not.toHaveProperty("vague");
    const toronto = { lat: 43.65, lon: -79.38 };
    expect(cellOnlyRain(toronto, [], NOW, null)({ ...far, ...destination(toronto, 225, 60) })).toBe(false);
  });
  it("counts an ordinary storm on its way here, as the list has a row for it", () => {
    const plain = { maxHailIn: null, severeHailProb: 0, hailProb: 0, maxDbz: 47 };
    expect(is(AWAY(), storm(225, 24, 225, 30, plain))).toMatchObject({ is: "comes", n: 1 });
    expect(is(AWAY(), storm(45, 24, 225, 30, plain))).toEqual({ is: "none" });
  });
  it("doesn't rule out one that passes no farther off than its track may be wrong", () => {
    const beside = (km: number) => ({ ...storm(0, 0, 270, 40), ...destination(destination(HOME, 180, km), 270, 65) });
    expect(is(beside(20))).toEqual({ is: "close" });
    expect(is(beside(35))).toEqual({ is: "none" });
  });
  it("never says none while one arrives by the page's own list", () => {
    for (let side = 0; side < 360; side += 15)
      for (const km of [10, 30, 70, 110])
        for (let from = 0; from < 360; from += 15) {
          const c = storm(side, km, from, 40);
          if (incomingStorms([c], HOME, NOW, { inside: () => false, clear: () => true }).length) expect(["comes", "over"]).toContain(is(c).is);
        }
  });
  it("speaks of the strong ones only while it rains at the place, and of nothing calm beside a strong one the list doesn't have", () => {
    const shower = storm(0, 2, 270, 20, { maxHailIn: 0, severeHailProb: 0, hailProb: 0, maxDbz: 38 });
    const list = [AWAY(), shower];
    expect(is(...list)).toEqual({ is: "none" });
    const here = (weather: Parameters<typeof fallsHere>[3], cells = list) => fallsHere(cells, HOME, NOW, weather);
    expect(here(null)).toBe("weak");
    expect(here("dry", [AWAY()])).toBeNull();
    expect(here("soon", [AWAY()])).toBeNull();
    for (const w of ["rain", "snow", "mix"] as const) expect(here(w, [AWAY()])).toBe("weak");
    for (const w of ["storm", "ice"] as const) expect(here(w)).toBe("strong");
    // Seen over the place half an hour ago: nobody knows.
    expect(here(null, [{ ...shower, time: new Date(NOW - 30 * 60_000).toISOString() }])).toBeNull();
    const say = (s: Parameters<typeof stormsNearWords>[0], h: ReturnType<typeof fallsHere>) => stormsNearWords(s, translator("en"), null, true, h)?.line ?? null;
    expect(say({ is: "none" }, "weak")).toBe("None of the strong storms is coming toward you.");
    expect(say({ is: "near" }, "weak")).toBe("A strong storm is near you and moving away. None of the strong ones is coming toward you.");
    for (const s of ["none", "near", "close", "later"] as const) expect(say({ is: s }, "strong")).toBeNull();
    // What alarms stays as it is.
    for (const h of ["weak", "strong"] as const) expect([say({ is: "over" }, h), say({ is: "unsure", n: 1 }, h)]).toEqual([say({ is: "over" }, null), say({ is: "unsure", n: 1 }, null)]);
    for (const s of ["none", "near"] as const) expect(stormsNearWords({ is: s }, translator("es"), null, true, "weak")!.line).not.toBe(say({ is: s }, "weak"));
  });
  it("has each sentence in Spanish, and none that calms under a warning or from half a list", () => {
    const all = [{ is: "over" }, { is: "comes", n: 1, eta: 9 }, { is: "comes", n: 2, eta: 9 }, { is: "unsure", n: 1 }, { is: "unsure", n: 3 }, { is: "later" }, { is: "close" }, { is: "near" }, { is: "none" }] as const;
    const [en, es] = [translator("en"), translator("es")];
    for (const s of all) expect(stormsNearWords(s, es, null, true)!.line).not.toBe(stormsNearWords(s, en, null, true)!.line);
    for (const s of all.slice(5)) for (const [warned, whole] of [["storm", true], ["unknown", true], ["tornado", true], [null, false]] as const) expect(stormsNearWords(s, en, warned, whole)).toBeNull();
    for (const s of all) expect(stormsNearWords(s, en, "here", true)).toBeNull();
  });
});
