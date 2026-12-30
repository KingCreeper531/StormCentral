import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader, PbfWriter } from "pbf";
import { describe, expect, it } from "vitest";
import { readTile, type TileFeature } from "./tile-reader";

type Value = string | number | boolean | { float: number } | { signed: number } | { int: number };
interface Made {
  type: 1 | 2 | 3;
  id?: number;
  props?: Record<string, Value>;
  /** Commands as the format has them: [1, x, y], [2, ...], [7]. */
  lines: number[][][];
}
const bytes = (write: (w: PbfWriter) => void) => {
  const w = new PbfWriter();
  write(w);
  return w.finish();
};
/** A tile as a server makes it, with things in it that we don't read. */
function tile(layers: Record<string, { extent?: number; features: Made[]; keysFirst?: boolean }>): ArrayBuffer {
  const all = bytes((w) => {
    for (const [name, { extent, features, keysFirst }] of Object.entries(layers)) {
      const keys: string[] = [];
      const values: Value[] = [];
      const made = features.map((f) =>
        bytes((p) => {
          if (f.id != null) p.writeVarintField(1, f.id);
          p.writePackedVarint(2, Object.entries(f.props ?? {}).flatMap(([k, v]) => [keys.includes(k) ? keys.indexOf(k) : keys.push(k) - 1, values.push(v) - 1]));
          p.writeVarintField(3, f.type);
          p.writeBytesField(4, bytes((g) => {
            let [x, y] = [0, 0];
            const step = (to: number, from: number) => g.writeSVarint(to - from);
            for (const line of f.lines) {
              g.writeVarint((1 << 3) | 1);
              step(line[0]![0]!, x);
              step(line[0]![1]!, y);
              [x, y] = line[0] as [number, number];
              if (line.length > 1) g.writeVarint(((line.length - 1) << 3) | 2);
              for (const [a, b] of line.slice(1) as [number, number][]) {
                step(a, x);
                step(b, y);
                [x, y] = [a, b];
              }
              if (f.type === 3) g.writeVarint((1 << 3) | 7);
            }
          }));
          p.writeStringField(15, "something newer");
        }),
      );
      const words = (p: PbfWriter) => {
        for (const k of keys) p.writeStringField(3, k);
        for (const v of values)
          p.writeBytesField(4, bytes((q) => {
            if (typeof v === "string") q.writeStringField(1, v);
            else if (typeof v === "boolean") q.writeBooleanField(7, v);
            else if (typeof v === "number" && v % 1) q.writeDoubleField(3, v);
            else if (typeof v === "number") q.writeVarintField(5, v);
            else if ("float" in v) q.writeFloatField(2, v.float);
            else if ("signed" in v) q.writeSVarintField(6, v.signed);
            else q.writeVarintField(4, v.int);
          }));
      };
      w.writeBytesField(3, bytes((p) => {
        p.writeVarintField(15, 2);
        p.writeStringField(1, name);
        if (keysFirst) words(p);
        for (const f of made) p.writeBytesField(2, f);
        if (!keysFirst) words(p);
        if (extent) p.writeVarintField(5, extent);
        p.writeFixed32Field(9, 7);
        p.writeFixed64Field(10, 7);
      }));
    }
    w.writeVarintField(9, 300);
  });
  return all.slice().buffer;
}

/** The same out of the usual libraries. */
function theirs(data: ArrayBuffer, wanted: Iterable<string>): Map<string, TileFeature[]> {
  const { layers } = new VectorTile(new PbfReader(data));
  return new Map(
    [...wanted].flatMap((name) => {
      const l = layers[name];
      if (!l) return [];
      return [[name, Array.from({ length: l.length }, (_, i) => l.feature(i)).map((f) => ({ type: f.type, props: { ...f.properties }, extent: f.extent, lines: f.loadGeometry().map((line) => line.flatMap((p) => [p.x, p.y])) }))]];
    }),
  );
}
const ours = (data: ArrayBuffer, wanted: Iterable<string>) => new Map([...readTile(data, new Set(wanted))].map(([k, v]) => [k, v.map((f) => ({ ...f, props: { ...f.props } }))]));

/** The same numbers with every run. */
function dice(seed: number) {
  let s = seed;
  return (n: number) => ((s = (s * 1103515245 + 12345) % 2147483648), Math.floor((s / 2147483648) * n));
}

describe("our reader of map tiles", () => {
  it("reads what the usual libraries read, for tiles of every kind", () => {
    const roll = dice(7);
    let features = 0;
    for (let k = 0; k < 150; k++) {
      const value = (): Value =>
        [() => "motorway", () => "Ciudad de México – Ñandú 東京".slice(0, roll(26)), () => roll(2) === 1, () => roll(2 ** 30), () => 2 ** 40 + roll(1000), () => roll(1000) / 7, () => ({ float: roll(1000) / 8 }), () => ({ signed: roll(4000) - 2000 }), () => ({ signed: -(2 ** 40) - roll(9) }), () => ({ int: roll(5000) - 2500 }), () => ({ int: -(2 ** 33) - roll(99) })][roll(11)]!();
      const point = () => [roll(9000) - 2000, roll(9000) - 2000];
      const feature = (): Made => {
        const type = (1 + roll(3)) as 1 | 2 | 3;
        return { type, id: roll(2) ? roll(2 ** 30) : undefined, props: Object.fromEntries(Array.from({ length: roll(5) }, () => [["class", "admin_level", "disputed", "name", "layer"][roll(5)]!, value()])), lines: Array.from({ length: 1 + roll(3) }, () => Array.from({ length: type === 1 ? 1 : 2 + roll(40) }, point)) };
      };
      const names = ["water", "boundary", "transportation", "landcover"];
      const layers = Object.fromEntries(names.slice(0, 1 + roll(4)).map((n) => [n, { extent: [undefined, 4096, 512, 8192][roll(4)], keysFirst: roll(2) === 1, features: Array.from({ length: roll(12) }, feature) }]));
      const data = tile(layers);
      const wanted = [...names.filter(() => roll(4)), "missing"];
      const mine = ours(data, wanted);
      expect(new Map([...mine].sort()), `tile ${k}`).toEqual(new Map([...theirs(data, wanted)].sort()));
      features += [...mine.values()].flat().length;
    }
    expect(features).toBeGreaterThan(800);
  });

  it("says so when it's no tile, or half of one, and doesn't read on forever", () => {
    const whole = tile({ water: { features: [{ type: 3, props: { class: "lake" }, lines: [[[0, 0], [900, 0], [900, 900]]] }] } });
    expect(readTile(whole, new Set(["water"])).get("water")![0]!.lines).toEqual([[0, 0, 900, 0, 900, 900, 0, 0]]);
    for (const n of [5, 20, whole.byteLength - 30]) expect(() => readTile(whole.slice(0, n), new Set(["water"]))).toThrow();
    expect(() => readTile(new TextEncoder().encode("<html>404 not found</html>").buffer as ArrayBuffer, new Set(["water"]))).toThrow();
    expect(readTile(new ArrayBuffer(0), new Set(["water"])).size).toBe(0);
    // The last command, "close it", as often as the format can say: took a second and 2 GB.
    const often = (head: number) =>
      bytes((w) => w.writeBytesField(3, bytes((p) => {
        p.writeStringField(1, "water");
        p.writeBytesField(2, bytes((f) => f.writeBytesField(4, bytes((g) => [(1 << 3) | 1, 2, 2, head].forEach((n) => g.writeVarint(n))))));
      }))).slice().buffer as ArrayBuffer;
    expect(readTile(often(2 ** 32 - 1), new Set(["water"])).get("water")![0]!.lines).toEqual([[1, 1, 1, 1]]);
    expect(() => readTile(often((1 << 3) | 5), new Set(["water"]))).toThrow();
  });
});
