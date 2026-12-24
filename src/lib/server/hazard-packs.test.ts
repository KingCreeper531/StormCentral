import { afterEach, describe, expect, it, vi } from "vitest";
import type { WeatherAlert } from "../api/types";
import type { HazardsResponse } from "../feeds/hazards";
import { decodePack, type HazardPacks } from "../hazard-packs";
import { hazardPacker, packBody } from "./hazard-packs";

/** An outline of so many corners near a longitude. */
const at = (id: string, lon: number, corners = 100): WeatherAlert => {
  const ring = Array.from({ length: corners }, (_, i) => [Math.round((lon + (i % 50) / 100) * 100) / 100, Math.round((30 + i / 100) * 100) / 100]);
  return { id, rank: 1, geometry: { type: "Polygon", coordinates: [[...ring, ring[0]]] } } as unknown as WeatherAlert;
};
const list = (alerts: WeatherAlert[], extra: Partial<HazardsResponse> = {}): HazardsResponse => ({ alerts, updated: "", failed: [], ...extra });

/** A browser that keeps what it has got. */
function browser() {
  const have = new Map<string, WeatherAlert[]>();
  return (answer: HazardPacks) => {
    let got = 0;
    for (const { id } of answer.packs) {
      if (have.has(id)) continue;
      const bytes = packBody(id)!;
      got += bytes.length;
      have.set(id, decodePack(bytes));
    }
    return { got, ids: answer.packs.flatMap(({ id, gone }) => have.get(id)!.filter((_, i) => !gone?.includes(i)).map((a) => a.id)).sort() };
  };
}
const ids = (alerts: WeatherAlert[]) => alerts.map((a) => a.id).sort();

describe("hazardPacker", () => {
  afterEach(() => void vi.useRealTimers());

  it("always lists exactly what's out, whatever comes and goes, and sends little of it again", () => {
    const [pack, open] = [hazardPacker(), browser()];
    let out = Array.from({ length: 600 }, (_, i) => at(`a${i}`, -120 + (i % 50)));
    const first = open(pack(list(out)));
    expect(first.ids).toEqual(ids(out));
    let later = 0;
    for (let round = 0; round < 200; round++) {
      out = [...out.filter((_, i) => (i * 7 + round) % 97 !== 0), at(`n${round}`, -120 + (round % 50))];
      const { got, ids: seen } = open(pack(list(out)));
      expect(seen, `round ${round}`).toEqual(ids(out));
      later += got;
    }
    // 200 rounds, each with changes: the whole list each time would be 200 times the first.
    expect(later).toBeLessThan(first.got * 8);
  });

  it("cuts by region, so what's near a place is a few packs", () => {
    const { packs } = hazardPacker()(list(Array.from({ length: 1000 }, (_, i) => at(`r${i}`, -120 + (i % 50)))));
    expect(packs.length).toBeGreaterThan(3);
    expect(packs.length).toBeLessThan(12);
    for (const p of packs) expect(p.box[2] - p.box[0]).toBeLessThan(25);
  });

  it("knows an alert that was read anew, and gives the same answer for the same list", () => {
    const pack = hazardPacker();
    const [one, again] = [list([at("same", -90)]), list([at("same", -90)])];
    const a = pack(one);
    expect(pack(one)).toBe(a);
    expect(pack(again).packs).toEqual(a.packs);
  });

  it("treats an alert whose end or outline changed as another one", () => {
    const [pack, open] = [hazardPacker(), browser()];
    open(pack(list([at("x", -90)])));
    const longer = { ...at("x", -90), ends: "2026-12-24T06:00:00Z" };
    const answer = pack(list([longer]));
    expect(open(answer).ids).toEqual(["x"]);
    expect(answer.packs.flatMap((p) => decodePack(packBody(p.id)!)).map((a) => a.ends)).toEqual([longer.ends]);
  });

  it("passes on what's missing, and cuts anew once everything is there", () => {
    const pack = hazardPacker();
    const some = Array.from({ length: 5 }, (_, i) => at(`s${i}`, -100));
    expect(pack(list(some, { failed: ["nws"], missing: ["late"] }))).toMatchObject({ failed: ["nws"], missing: ["late"] });
    expect(pack(list([...some, at("late", -100)])).packs).toHaveLength(1);
  });

  it("still has a pack for those with an older list, for ten minutes", () => {
    vi.useFakeTimers();
    const pack = hazardPacker();
    const { id } = pack(list([at("old", -80)])).packs[0]!;
    pack(list([at("new", -80)]));
    vi.advanceTimersByTime(9 * 60_000);
    pack(list([at("newer", -80)]));
    expect(packBody(id)).toBeDefined();
    vi.advanceTimersByTime(2 * 60_000);
    pack(list([at("newest", -80)]));
    expect(packBody(id)).toBeUndefined();
  });

  it("is empty when nothing is out", () => expect(hazardPacker()(list([])).packs).toEqual([]));
});
