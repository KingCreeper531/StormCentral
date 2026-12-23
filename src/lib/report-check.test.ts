import { describe, expect, it } from "vitest";
import type { StormCell } from "./feeds/storm-cells";
import type { StormReport } from "./feeds/storm-reports";
import { destination } from "./geo";
import { basisOf, checkReport, clear, closestPass, heldBack, mayAlert, nearestEcho, needsCaution, parseCheck, saysEarlier, settle, unclear, type CheckedReport, type EchoField, type Evidence, type Station } from "./report-check";

const NORMAN = { lat: 35.22, lon: -97.44 };
const AT = Date.parse("2023-04-20T00:35:00Z");
const MIN = 60_000;

const report = (category: string, extra: Partial<CheckedReport> = {}): CheckedReport => ({ ...NORMAN, category, at: AT, ...extra });
/** An echo field with these spots: [dBZ, km, bearing]. */
function field(spots: [number, number, number][] = [], at = AT - 3 * MIN): EchoField {
  const size = 100;
  const radiusKm = 110;
  const dbz = new Int8Array(size * size).fill(-99);
  for (const [v, km, deg] of spots) {
    const x = Math.floor(size / 2 + (Math.sin((deg * Math.PI) / 180) * km * size) / (2 * radiusKm));
    const y = Math.floor(size / 2 - (Math.cos((deg * Math.PI) / 180) * km * size) / (2 * radiusKm));
    dbz[y * size + x] = v;
  }
  return { at, radiusKm, size, dbz };
}
const cell = (km: number, deg: number, extra: Partial<StormCell> = {}): StormCell => ({
  id: "TLX-A0",
  radar: "TLX",
  stormId: "A0",
  ...destination(NORMAN, deg, km),
  time: new Date(AT - 6 * MIN).toISOString(),
  hailProb: 0,
  severeHailProb: 0,
  maxHailIn: 0,
  meso: null,
  tvs: null,
  vil: 20,
  maxDbz: 52,
  topKft: 32,
  motion: null,
  ...extra,
});
const official = (kind: StormReport["kind"], km: number, minutes = -10): StormReport =>
  ({ id: "x", kind, typeText: kind.toUpperCase(), ...destination(NORMAN, 90, km), time: new Date(AT + minutes * MIN).toISOString(), magnitude: null, unit: null, place: "Norman", state: "OK", source: null, remark: null }) as unknown as StormReport;
const station = (km: number, tempC: number | null, extra: Partial<Station> = {}): Station => ({ ...destination(NORMAN, 200, km), at: AT - 20 * MIN, elevM: 350, tempC, gustMs: null, wintry: false, ...extra });
const box = (km: number, half = 0.1) => {
  const c = destination(NORMAN, 90, km);
  return { type: "Polygon" as const, coordinates: [[[c.lon - half, c.lat - half], [c.lon + half, c.lat - half], [c.lon + half, c.lat + half], [c.lon - half, c.lat + half], [c.lon - half, c.lat - half]]] };
};
const warning = (event: string, km = 0) => ({ event, geometry: box(km), from: AT - 20 * MIN, to: AT + 25 * MIN });

/** A quiet evening with everything known and nothing on radar. */
const quiet: Evidence = { cells: [], echo: field(), earlier: [field([], AT - 60 * MIN), field([], AT - 120 * MIN)], alerts: [], officials: [], lightningKm: null, stations: [station(10, 26), station(40, 25)], spot: { tempC: 26, elevM: 357 }, people: [], radarKm: [30, 110] };
const with_ = (e: Partial<Evidence>): Evidence => ({ ...quiet, ...e });
const level = (category: string, e: Partial<Evidence>, extra?: Partial<CheckedReport>) => checkReport(report(category, extra), with_(e))?.level;

describe("what backs a report up", () => {
  it("finds the rotation next to a tornado report and says how far and which way", () => {
    const got = checkReport(report("tornado"), with_({ cells: [cell(5, 270, { tvs: "TVS", meso: 9 })] }))!;
    expect(got.level).toBe("fits");
    expect(got.reasons[0]).toEqual({ kind: "rotation", km: 5, deg: 270, at: AT - 6 * MIN });
    expect(basisOf(got)).toBe("radar");
  });

  it("needs a real circulation, not a weak one, for a tornado", () => {
    expect(level("tornado", { cells: [cell(5, 270, { meso: 3 })] })).toBe("unconfirmed");
    expect(level("tornado", { cells: [cell(5, 270, { meso: 6 })] })).toBe("fits");
    expect(level("tornado", { cells: [cell(60, 270, { tvs: "TVS" })] })).toBe("unconfirmed");
  });

  it("takes hail from a storm that passed a few minutes ago, by its motion", () => {
    // Now 30 km east and moving east at 50 kt (1.5 km a minute): 20 minutes ago it was overhead.
    const c = cell(30, 90, { maxHailIn: 1.75, motion: { fromDeg: 270, speedKt: 50 }, time: new Date(AT).toISOString() });
    const got = checkReport(report("hail"), with_({ cells: [c] }))!;
    expect(got.level).toBe("fits");
    expect(got.reasons[0]).toMatchObject({ kind: "hail", inches: 1.75 });
    expect((got.reasons[0] as { km: number }).km).toBeLessThan(4);
    // Said with the time it was here, not that of the scan, when it was long gone.
    expect((got.reasons[0] as { at: number }).at).toBe(AT - 20 * MIN);
    expect((got.reasons[0] as { deg: number; km: number }).km).toBeCloseTo(0.9, 0);
    // The same storm going the other way hasn't been here yet.
    expect(level("hail", { cells: [{ ...c, motion: { fromDeg: 90, speedKt: 50 } }] })).toBe("unconfirmed");
  });

  it("tells of a storm on its way as it was when the report was written", () => {
    // 22 km west at the report and coming closer at 1.5 km a minute.
    const c = cell(22, 270, { tvs: "TVS", motion: { fromDeg: 270, speedKt: 50 }, time: new Date(AT).toISOString() });
    expect(checkReport(report("tornado"), with_({ cells: [c] }))!.reasons[0]).toEqual({ kind: "rotation", km: 22, deg: 270, at: AT });
    // Within reach only minutes later: it still counts.
    expect(checkReport(report("tornado"), with_({ cells: [{ ...c, ...destination(NORMAN, 270, 30) }] }))).toMatchObject({ level: "fits", reasons: [{ km: 30, at: AT }] });
  });

  it("leaves out a hail size the radar doesn't know", () => {
    expect(checkReport(report("hail"), with_({ cells: [cell(5, 0, { hailProb: 70, maxHailIn: 0.01 })] }))!.reasons[0]).not.toHaveProperty("inches");
    expect(checkReport(report("hail"), with_({ cells: [cell(5, 0, { hailProb: 70, maxHailIn: 0.25 })] }))!.reasons[0]).toHaveProperty("inches", 0.25);
  });

  it("takes wind damage well away from the core", () => {
    expect(level("wind", { cells: [cell(35, 180)] })).toBe("fits");
    expect(level("wind", { cells: [cell(55, 180)] })).toBe("unconfirmed");
    expect(checkReport(report("wind"), with_({ stations: [station(12, 20, { gustMs: 24 })] }))!.reasons).toEqual([{ kind: "gust", km: 12, gustMs: 24 }]);
  });

  it("reads heavy rain off the mosaic where the report stands", () => {
    expect(level("rain", { echo: field([[45, 5, 10]]) })).toBe("fits");
    expect(level("rain", { echo: field([[45, 40, 10]]) })).toBe("unconfirmed");
    expect(level("flooding", { echo: field([[45, 15, 10]]) })).toBe("fits");
    expect(level("flooding", {})).toBe("unconfirmed"); // the water stays after the rain
  });

  it("takes snow when something falls and it is cold, or a station reports it", () => {
    expect(level("snow", { echo: field([[18, 6, 0]]), stations: [station(20, -2)] })).toBe("fits");
    expect(level("snow", { echo: field([[18, 6, 0]]), stations: [station(20, 9)], spot: { tempC: 9, elevM: 350 } })).toBe("unconfirmed");
    expect(basisOf(checkReport(report("snow"), with_({ stations: [station(20, 0, { wintry: true })] }))!)).toBe("station");
    // The forecast for the place says it's cold where no station is near, or none disagrees.
    const falling = { echo: field([[18, 6, 0]]), spot: { tempC: -5, elevM: 1650 } };
    expect(level("snow", { ...falling, stations: [] })).toBe("fits");
    expect(level("snow", { ...falling, stations: [station(20, 8), station(30, 21)] })).toBe("fits");
    expect(level("snow", { ...falling, stations: [station(20, 28), station(30, 27), station(80, 2)] })).toBe("unconfirmed");
  });

  it("goes by the lightning data for lightning", () => {
    expect(basisOf(checkReport(report("lightning"), with_({ lightningKm: 8 }))!)).toBe("lightning");
    // The strikes themselves say more than the storm around them.
    expect(basisOf(checkReport(report("lightning"), with_({ lightningKm: 8, cells: [cell(5, 0)] }))!)).toBe("lightning");
    expect(level("lightning", { lightningKm: null })).toBe("unconfirmed");
    expect(level("lightning", { lightningKm: undefined })).toBe("unconfirmed");
  });

  it("takes a warning for that very thing, over the place, at that time", () => {
    const got = checkReport(report("tornado"), with_({ alerts: [warning("Tornado Warning")] }))!;
    expect(basisOf(got)).toBe("warning");
    expect(level("tornado", { alerts: [warning("Severe Thunderstorm Warning")] })).toBe("unconfirmed");
    expect(level("tornado", { alerts: [warning("Tornado Watch")] })).toBe("unconfirmed");
    expect(level("tornado", { alerts: [warning("Tornado Warning", 60)] })).toBe("unconfirmed");
    expect(level("tornado", { alerts: [{ ...warning("Tornado Warning"), from: AT + 60 * MIN, to: AT + 90 * MIN }] })).toBe("unconfirmed");
    expect(level("flooding", { alerts: [{ event: "Flash Flood Warning", geometry: null, from: AT - MIN, to: AT + 60 * MIN }] })).toBe("fits");
  });

  it("takes an official report of the same kind close by", () => {
    expect(basisOf(checkReport(report("hail"), with_({ officials: [official("hail", 18)] }))!)).toBe("official");
    expect(level("hail", { officials: [official("hail", 60)] })).toBe("unconfirmed");
    expect(level("hail", { officials: [official("flood", 5)] })).not.toBe("fits");
    expect(level("hail", { officials: [official("hail", 5, -200)] })).toBe("unconfirmed");
    // Told about hours later, and saying so.
    expect(checkReport(report("hail", { body: "Golf balls about three hours ago, both cars dented" }), with_({ officials: [official("hail", 5, -200)] }))!.level).toBe("fits");
    expect(checkReport(report("hail", { body: "Granizo grande hace tres horas" }), with_({ officials: [official("hail", 5, -200)] }))!.level).toBe("fits");
    expect(checkReport(report("hail", { body: "Golf balls about three hours ago" }), with_({ officials: [official("hail", 5, -1200)] }))!.level).toBe("unconfirmed");
  });

  it("doesn't let this morning's tornado back up one of now", () => {
    const body = "Huge tornado on the ground heading for the school, bigger than earlier";
    const got = checkReport(report("tornado", { body }), with_({ officials: [official("tornado", 15, -11 * 60)] }))!;
    expect(got).toMatchObject({ level: "unconfirmed", reasons: [{ kind: "official", past: true }, { kind: "not-seen" }] });
    expect(needsCaution({ category: "tornado", body, confirmed: false, check: got })).toBe(true);
    // One of just now does, also when the old one is nearer; and the old one names no label.
    const both = checkReport(report("tornado", { body }), with_({ officials: [official("tornado", 3, -11 * 60), official("tornado", 15, -10)] }))!;
    expect(both).toMatchObject({ level: "fits", reasons: [{ kind: "official", km: 15 }] });
    expect(basisOf(checkReport(report("tornado", { body }), with_({ officials: [official("tornado", 3, -11 * 60)], alerts: [warning("Tornado Warning")] }))!)).toBe("warning");
  });

  it("wants two other people, not one", () => {
    const by = (km: number) => ({ ...destination(NORMAN, 45, km), at: AT - 5 * MIN });
    expect(level("wind", { people: [by(4)] })).toBe("unconfirmed");
    expect(checkReport(report("wind"), with_({ people: [by(4), by(9)] }))!.reasons).toEqual([{ kind: "people", n: 2, km: 9 }]);
    expect(level("wind", { people: [by(4), by(90)] })).toBe("unconfirmed");
  });

  it("goes by the strongest thing there is for the label", () => {
    const got = checkReport(report("tornado"), with_({ cells: [cell(5, 270, { tvs: "TVS" })], alerts: [warning("Tornado Warning")] }))!;
    expect(got.reasons.map((r) => r.kind)).toEqual(["rotation", "warning"]);
    expect(basisOf(got)).toBe("radar");
  });
});

describe("what doesn't fit", () => {
  it("is hail or a tornado with nothing on good radar for a long way around", () => {
    expect(checkReport(report("hail"), quiet)).toEqual({ level: "misfit", reasons: [{ kind: "no-storm", km: 100 }] });
    expect(level("tornado", {})).toBe("misfit");
  });

  it("is never rain: a gauge is read in the morning", () => {
    expect(checkReport(report("rain", { body: "1.02 in the gauge" }), quiet)).toEqual({ level: "unconfirmed", reasons: [{ kind: "not-seen" }] });
  });

  it("goes easy on a report about earlier, but alerts nobody to it until a person confirms it", () => {
    for (const body of ["Baseball hail smashing cars downtown right now, it was sunny this morning", "hail damage to my car from Tuesday"]) {
      const got = checkReport(report("hail", { body }), quiet)!;
      expect(got).toEqual({ level: "unconfirmed", reasons: [{ kind: "no-storm", km: 100 }, { kind: "earlier" }] });
      expect(heldBack(got)).toBe(true);
      expect(mayAlert({ category: "hail", createdAt: AT - 60_000, check: got }, AT)).toBe(false);
      expect(heldBack(clear(got))).toBe(false);
      expect(unclear(clear(got))).toEqual(got);
    }
    // With anything at all around, the word changes nothing.
    const got = checkReport(report("hail", { body: "Hail, worse than earlier" }), with_({ echo: field([[28, 80, 300]]) }))!;
    expect(got).toEqual({ level: "unconfirmed", reasons: [{ kind: "not-seen" }] });
    expect(heldBack(got)).toBe(false);
  });

  it("is snow where even the coolest station is warm", () => {
    expect(checkReport(report("snow"), quiet)).toEqual({ level: "misfit", reasons: [{ kind: "warm", km: 40, tempC: 25 }] });
    expect(level("snow", { stations: [station(10, 26), station(70, 12)] })).toBe("unconfirmed"); // a mountain station
    // The forecast for the place itself has to say so too, and be there.
    expect(level("snow", { spot: { tempC: 24, elevM: 357 } })).toBe("misfit");
    expect(level("snow", { spot: { tempC: -3, elevM: 357 } })).toBe("unconfirmed");
    expect(level("snow", { spot: null })).toBe("unconfirmed");
    expect(level("snow", { stations: null })).toBe("unconfirmed");
    expect(level("snow", { cells: [cell(20, 90)] })).toBe("unconfirmed"); // hail can lie like snow
  });

  it("isn't snow on a mountain above warm valleys, or snow that has been lying there", () => {
    // Paradise on Mt. Rainier, May 14, 2023: 1,650 m, the airports below at 24 to 31 °C.
    const rainier = { stations: [station(60, 31, { elevM: 130 }), station(80, 24, { elevM: 360 })], spot: { tempC: 19, elevM: 1650 } };
    expect(level("snow", rainier)).toBe("unconfirmed");
    expect(level("snow", { ...rainier, spot: { tempC: 19, elevM: null } })).toBe("unconfirmed");
    for (const body of ["Paradise still has 11 ft of snow on the ground, road is plowed", "nieve en Pradollano, 80 cm de nieve", "old snow pack melting"]) expect(level("snow", {}, { body }), body).toBe("unconfirmed");
    expect(checkReport(report("snow", { body: "Six inches of snow since this morning" }), quiet)).toMatchObject({ level: "unconfirmed", reasons: [{ kind: "warm" }, { kind: "earlier" }] });
  });

  it("is never said when anything is missing, old, far away or in doubt", () => {
    const doubts: [string, Partial<Evidence>, Partial<CheckedReport>?][] = [
      ["no storm cells", { cells: null }],
      ["no mosaic", { echo: null }],
      ["no earlier mosaics", { earlier: null }],
      ["an old mosaic", { echo: field([], AT - 18 * MIN) }],
      ["no warnings feed", { alerts: null }],
      ["no official reports", { officials: null }],
      ["a radar too far off", { radarKm: [145, 150] }],
      ["only one radar", { radarKm: [40, 270] }],
      ["beyond any radar", { radarKm: [900, 1000] }],
      ["a shower 80 km off", { echo: field([[28, 80, 300]]) }],
      ["a storm an hour before", { earlier: [field([[45, 30, 300]], AT - 60 * MIN)] }],
      ["a storm cell 90 km off", { cells: [cell(90, 300)] }],
      ["a warning 70 km off", { alerts: [warning("Severe Thunderstorm Warning", 70)] }],
      ["hail reported nearby that day", { officials: [official("hail", 70, -400)] }],
      ["one other person saying the same", { people: [{ ...NORMAN, at: AT }] }],
    ];
    for (const [why, e, extra] of doubts) for (const c of ["hail", "tornado"]) expect(level(c, e, extra), `${c}: ${why}`).toBe("unconfirmed");
  });

  it("is never said of wind, floods or lightning, which radar can miss", () => {
    for (const c of ["wind", "flooding", "lightning", "rain"]) expect(level(c, {}), c).toBe("unconfirmed");
  });

  it("says why it can't be told", () => {
    const why = (category: string, e: Partial<Evidence>) => checkReport(report(category), with_(e))!.reasons;
    expect(why("hail", { radarKm: [220, 300] })).toEqual([{ kind: "far-radar", km: 220 }]);
    // Berlin: those of the US have nothing to do with it.
    expect(why("tornado", { radarKm: [5618, 5700] })).toEqual([{ kind: "no-radar" }]);
    expect(why("snow", {})).toEqual([{ kind: "warm", km: 40, tempC: 25 }]);
    expect(why("snow", { spot: null })).toEqual([{ kind: "no-snow" }]);
    expect(why("snow", { stations: [] })).toEqual([{ kind: "no-data" }]);
    expect(why("hail", { cells: null })).toEqual([{ kind: "no-data" }]);
    expect(why("flooding", { echo: null })).toEqual([{ kind: "no-data" }]);
    expect(why("wind", {})).toEqual([{ kind: "not-seen" }]);
  });
});

describe("kinds with nothing to check", () => {
  it("get nothing at all", () => {
    for (const c of ["sky", "observation", "fog", "something new"]) expect(checkReport(report(c), quiet)).toBeNull();
  });
});

describe("looking again", () => {
  const fits = checkReport(report("hail"), with_({ cells: [cell(5, 0, { maxHailIn: 1 })] }))!;
  const misfit = checkReport(report("hail"), quiet)!;
  const unsure = checkReport(report("hail"), with_({ cells: null }))!;

  it("keeps what once fitted", () => {
    expect(settle(fits, misfit)).toBe(fits);
    expect(settle(fits, unsure)).toBe(fits);
    expect(settle(misfit, fits)).toBe(fits);
    expect(settle(unsure, misfit)).toBe(misfit);
    expect(settle(null, unsure)).toBe(unsure);
    // A source that doesn't answer for once changes nothing about what was plain before.
    expect(settle(misfit, unsure)).toBe(misfit);
    const near = checkReport(report("hail"), with_({ echo: field([[28, 80, 300]]) }))!;
    expect(settle(misfit, near)).toBe(near);
  });

  it("lets a person's word stand", () => {
    const cleared = clear(misfit);
    expect(cleared.level).toBe("unconfirmed");
    expect(settle(cleared, misfit)).toBe(cleared);
    expect(settle(cleared, fits)).toBe(fits);
    expect(clear(fits)).toBe(fits);
    expect(clear(unsure)).toBe(unsure);
    expect(settle(cleared, unsure)).toBe(cleared);
    // Taken back; but not a moderator's.
    expect(unclear(cleared)).toEqual(misfit);
    const let_ = clear(cleared, "moderator");
    expect(let_.reasons).toEqual([...misfit.reasons, { kind: "cleared", by: "moderator" }]);
    expect(unclear(let_)).toBe(let_);
    expect(clear(let_)).toBe(let_);
  });

  it("sets off no alert while it doesn't fit, or before anyone looked", () => {
    const p = (check: typeof misfit | null, category = "hail", age = 60_000) => ({ category, createdAt: AT - age, check });
    expect(mayAlert(p(misfit), AT)).toBe(false);
    expect(mayAlert(p(misfit, "tornado"), AT)).toBe(false);
    expect(mayAlert(p(unsure), AT)).toBe(true);
    expect(mayAlert(p(fits, "hail", 2_000), AT)).toBe(true);
    // Nothing found out after half a minute: the checker is down, and the report counts as before.
    expect(mayAlert(p(null), AT)).toBe(true);
    expect(mayAlert(p(null, "hail", 5_000), AT)).toBe(false);
    expect(mayAlert(p(null, "tornado", 5_000), AT)).toBe(true);
    expect(mayAlert(p(null, "fog", 5_000), AT)).toBe(true);
  });

  it("has an alert say so when nothing real backs it up", () => {
    const needs = (category: string, body: string, check?: typeof misfit | null, confirmed = false) => needsCaution({ category, body, check, confirmed });
    const by = (km: number) => ({ ...destination(NORMAN, 45, km), at: AT - 5 * MIN });
    const others = checkReport(report("tornado"), with_({ people: [by(4), by(9)] }))!;
    const radar = checkReport(report("tornado"), with_({ cells: [cell(5, 270, { tvs: "TVS" })], people: [by(4), by(9)] }))!;
    expect(basisOf(others)).toBe("people");
    expect(needs("tornado", "Tornado", others)).toBe(true);
    expect(needs("tornado", "Tornado", radar)).toBe(false);
    expect(needs("tornado", "Tornado", unsure)).toBe(true);
    expect(needs("tornado", "Tornado", null)).toBe(true);
    expect(needs("tornado", "Tornado", unsure, true)).toBe(false);
    // Filed as something else.
    expect(needs("observation", "HUGE TORNADO on the ground heading for Norman")).toBe(true);
    expect(needs("sky", "This cloud is turning")).toBe(true);
    expect(needs("wind", "Tornado on the ground, roofs gone", radar)).toBe(true);
    expect(needs("hail", "Tornadote y granizo", radar)).toBe(true);
    expect(needs("hail", "Golf balls, tornado warning and the tornado sirens going", radar)).toBe(false);
    expect(needs("hail", "Golf balls", misfit)).toBe(false);
  });

  it("survives being stored", () => {
    expect(parseCheck(fits.level, JSON.stringify(fits.reasons))).toEqual(fits);
    expect(parseCheck("fits", "nonsense")).toBeNull();
    expect(parseCheck("sure", "[]")).toBeNull();
    expect(parseCheck(null, null)).toBeNull();
    expect(parseCheck("fits", '[{"kind":"from-the-future"},{"kind":"warning","event":"X","km":0}]')!.reasons).toHaveLength(1);
  });
});

describe("the pieces", () => {
  it("measures echoes by distance and direction", () => {
    const got = nearestEcho(field([[30, 50, 90], [50, 80, 180]]), 25)!;
    expect(got.km).toBeGreaterThan(48);
    expect(got.km).toBeLessThan(52);
    expect(got.deg).toBeGreaterThan(87);
    expect(got.deg).toBeLessThan(93);
    expect(nearestEcho(field([[30, 50, 90]]), 40)).toBeNull();
  });

  it("ignores a scan from another time", () => {
    expect(closestPass(cell(5, 0, { time: new Date(AT - 3 * 60 * MIN).toISOString() }), NORMAN, AT - 25 * MIN, AT)).toBeNull();
    expect(closestPass(cell(5, 0), NORMAN, AT - 25 * MIN, AT)!.km).toBeCloseTo(5, 0);
  });

  it("knows a report about earlier in both languages", () => {
    const yes = [
      ...["Hail last night", "this was 2 hours ago", "from earlier today", "1.02 in the gauge overnight", "2 in since midnight", "hail this am", "hail last nite", "came down this afternoon", "30 min ago", "an hr ago", "last weekend", "hail on Tuesday"],
      ...["tornado damage from saturday", "damage from the storm", "a couple of hours ago", "a while ago"],
      ...["Granizo de anoche", "hace dos horas cayó esto", "Ayer por la tarde", "cayó hace rato", "hace 3 días", "en la madrugada", "Granizo del sábado", "hace media hora"],
    ];
    const no = ["Hail falling now", "quarter size hail in Moore", "2 min", "Friday Harbor", "Está cayendo granizo", "Se hace grande", "hace calor", "antes de que llegue la tormenta", undefined];
    expect(yes.filter((s) => !saysEarlier(s))).toEqual([]);
    expect(no.filter((s) => saysEarlier(s))).toEqual([]);
  });
});
