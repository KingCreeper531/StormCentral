import { describe, expect, it } from "vitest";
import { warningLayers } from "@/components/map/layers/warnings-style";
import { SLOTS } from "./dress";
import { groundOrder, groundSets, homeOrder, moves, type Lying } from "./ground-order";

const slot = (id: string): Lying => ({ id, type: "background" });
const [line, fill, words]: ((id: string) => Lying)[] = ["line", "fill", "symbol"].map((type) => (id: string) => ({ id, type }));
const warnings: Lying[] = warningLayers([]).map(({ id, type }) => ({ id, type }));
/** As the radar map has them, without terrain. */
const HOME: Lying[] = [
  slot("land"),
  fill!("water"),
  line!("road"),
  { id: "radar", type: "raster" },
  slot(SLOTS.radar),
  line!("street-line"),
  slot(SLOTS.streets),
  slot(SLOTS.buildings),
  words!("sign-places"),
  slot(SLOTS.signs),
  words!("lightning-bolts"),
  slot(SLOTS.tropical),
  ...warnings,
  slot(SLOTS.warnings),
  words!("city"),
  words!("country"),
  fill!("path-cone"),
  words!("path-town"),
  slot(SLOTS.tracks),
  line!("cell-track"),
  words!("cell-label"),
  slot(SLOTS.cells),
  line!("draw-mine-casing"),
  line!("draw-mine-line"),
  words!("draw-mine-text"),
  words!("place-name-room-1"),
];
const ids = (l: readonly Lying[]) => l.map((x) => x.id);
const shown = (l: readonly Lying[]) => l.filter((x) => !x.id.startsWith("slot-"));
const over = (l: readonly Lying[], a: string, b: string) => ids(l).indexOf(a) > ids(l).indexOf(b);
const apply = (now: readonly Lying[], wanted: readonly Lying[]) => {
  const out = [...now];
  const done = moves(now, wanted);
  for (const { id, before } of done) {
    const [l] = out.splice(out.findIndex((x) => x.id === id), 1);
    out.splice(before === undefined ? out.length : out.findIndex((x) => x.id === before), 0, l!);
  }
  return { out, done };
};

describe("the order of the layers on 3D terrain", () => {
  it("paints the ground once where it took four times", () => {
    expect(groundSets(shown(HOME))).toBe(5);
    expect(groundSets(shown(groundOrder(HOME, false)))).toBe(1);
  });
  it("paints a warning over the signs it covers, and far out, where there are none, all at once", () => {
    const there = groundOrder(HOME, true);
    expect(groundSets(shown(there))).toBe(2);
    expect(groundSets(shown(there).filter((l) => !/sign|bolts/.test(l.id)))).toBe(1);
  });
  it("lets a warning win over everything it wins over without terrain", () => {
    const there = groundOrder(HOME, true);
    for (const { id, type } of warnings) {
      if (type === "symbol") continue;
      for (const l of shown(HOME)) if (over(HOME, id, l.id)) expect(over(there, id, l.id), `${id} over ${l.id}`).toBe(true);
    }
    // And its own words stay readable on it.
    expect(over(there, "warn-spotter-label", "warn-spotter")).toBe(true);
  });
  it("leaves the leading warning on air over the names", () => {
    const air = [...HOME.slice(0, -1), line!("air-lead"), slot("slot-x"), HOME.at(-1)!];
    expect(over(groundOrder(air, true), "air-lead", "city")).toBe(true);
  });
  it.each([true, false])("keeps flat layers in their order, and signs in theirs (warned: %s)", (warned) => {
    const there = groundOrder(HOME, warned);
    expect(there).toHaveLength(HOME.length);
    for (const type of ["line", "fill", "raster"]) expect(ids(there.filter((l) => l.type === type))).toEqual(ids(HOME.filter((l) => l.type === type)));
    const marks = (l: readonly Lying[]) => ids(l.filter((x) => x.type === "symbol" && x.id !== "warn-spotter-label"));
    expect(marks(there)).toEqual(marks(HOME));
  });
  it("moves only what has to, and puts everything back", () => {
    const wanted = groundOrder(HOME, false);
    const { out, done } = apply(HOME, wanted);
    expect(ids(out)).toEqual(ids(wanted));
    expect(done.length).toBeLessThan(9);
    expect(moves(out, wanted)).toEqual([]);
    expect(ids(apply(out, homeOrder(HOME, out)).out)).toEqual(ids(HOME));
  });
  it("finds a new layer's place, also when it comes while the others are moved", () => {
    const there = groundOrder(HOME, false);
    const at = there.findIndex((l) => l.id === SLOTS.tracks);
    const now = [...there.slice(0, at), line!("new-track"), ...there.slice(at)].filter((l) => l.id !== "cell-track");
    const home = homeOrder(HOME, now);
    expect(home[home.findIndex((l) => l.id === SLOTS.tracks) - 1]!.id).toBe("new-track");
    expect(ids(home)).not.toContain("cell-track");
    expect(groundSets(shown(groundOrder(home, false)))).toBe(1);
  });
  it("leaves buildings in 3D and our own drawing code alone", () => {
    const now = [...HOME.slice(0, 10), { id: "buildings-3d", type: "fill-extrusion" }, ...HOME.slice(10)];
    expect(ids(homeOrder([], now))).toEqual(ids(HOME));
  });
});
