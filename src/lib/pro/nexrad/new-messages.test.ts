/** Messages of types that didn't exist when the reader was written, between a real volume's messages. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { elevationsIn, parseLevel2, parseLevel2Volume, recordSize, unpackRecord, volumeDay, VOLUME_HEADER, wayOf } from "./level2";
import { sectorOf } from "./sector";
import { bzip2 } from "./testing";
import { VolumeShelf } from "./volume";

const FILE = new Uint8Array(readFileSync(join(__dirname, "__fixtures__", "KTLX_cut1_V06")));
const DAY = volumeDay(FILE);
const FRAME = 2432;
type Layout = "frame" | "own";

function join2(parts: readonly Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((n, b) => n + b.length, 0));
  let at = 0;
  for (const b of parts) {
    out.set(b, at);
    at += b.length;
  }
  return out;
}

/** The real volume's records, each as its messages. */
const RECORDS = (() => {
  const dv = new DataView(FILE.buffer, FILE.byteOffset, FILE.byteLength);
  const out: Uint8Array[][] = [];
  for (let pos = VOLUME_HEADER; pos + 4 <= FILE.length; ) {
    const size = recordSize(dv, pos);
    const rec = unpackRecord(FILE.subarray(pos + 4, pos + 4 + size))!;
    const at = new DataView(rec.buffer, rec.byteOffset, rec.byteLength);
    const messages: Uint8Array[] = [];
    for (let p = 0; p < rec.length; ) {
      const bytes = at.getUint8(p + 15) === 31 ? 12 + 2 * at.getUint16(p + 12) : FRAME;
      messages.push(rec.slice(p, p + bytes));
      p += bytes;
    }
    out.push(messages);
    pos += 4 + size;
  }
  return out;
})();

/** Bytes as a reflectivity grid might have them: a few levels, in runs, and nothing where there's no echo. */
const grid = (n: number) => Uint8Array.from({ length: n }, (_, i) => (i % 97 < 30 ? 0 : 2 + (((i >> 3) * 37) % 120)));

/** A message of `type` in as many segments as it takes. */
function made(type: number, layout: Layout, bytes: number, o: { perSegment?: number; day?: number } = {}) {
  const per = o.perSegment ?? 2400;
  const body = grid(bytes);
  const segments = Math.max(1, Math.ceil(bytes / per));
  return join2(
    Array.from({ length: segments }, (_, i) => {
      const part = body.subarray(i * per, (i + 1) * per);
      const out = new Uint8Array(layout === "frame" ? FRAME : 28 + part.length);
      const dv = new DataView(out.buffer);
      dv.setUint16(12, (16 + part.length) / 2);
      dv.setUint8(14, 8);
      dv.setUint8(15, type);
      dv.setUint16(16, 7);
      dv.setUint16(18, o.day ?? DAY);
      dv.setUint32(20, 3_700_000);
      dv.setUint16(24, segments);
      dv.setUint16(26, i + 1);
      out.set(part, 28);
      return out;
    }),
  );
}

const FAST = new Map<Uint8Array[], Uint8Array>();
/** A record in the file's own packing, once: packing is slow. */
function packed(messages: Uint8Array[]) {
  let got = FAST.get(messages);
  if (!got) {
    const b = bzip2(join2(messages), { level: 9 });
    got = new Uint8Array(4 + b.length);
    new DataView(got.buffer).setInt32(0, b.length);
    got.set(b, 4);
    FAST.set(messages, got);
  }
  return got;
}

/** Which layouts, types and sizes: up to a frame, exactly one, and long ones in segments (more than a frame each when they go by their own length). */
const KINDS = [28, 32, 33, 63].flatMap((type) =>
  (["frame", "own"] as const).flatMap((layout) => [
    { type, layout, bytes: 112, perSegment: 2400 },
    { type, layout, bytes: 2404, perSegment: 2404 },
    { type, layout, bytes: 9000, perSegment: 2400 },
    ...(layout === "own" ? [{ type, layout, bytes: 50_000, perSegment: 50_000 }, { type, layout, bytes: 130_000, perSegment: 60_000 }] : []),
  ]),
);
const name = (k: (typeof KINDS)[number]) => `type ${k.type}, ${k.layout}, ${k.bytes} bytes in pieces of ${k.perSegment}`;
/** All that a reader says of a plain (unpacked) volume, with its radials' data. */
const plain = (records: Uint8Array[][]) => join2([FILE.subarray(0, VOLUME_HEADER), ...records.flat()]);
/** The same for the same result, with every level of every radial in it (comparing them one by one takes minutes). */
const sum = (result: object) => {
  const hash = createHash("sha256");
  hash.update(JSON.stringify(result, (_, v: unknown) => (ArrayBuffer.isView(v) ? `${v.byteLength}:${createHash("sha256").update(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)).digest("hex")}` : v)));
  return hash.digest("hex");
};
const ways = (records: Uint8Array[][]) => records.map((r) => [elevationsIn(join2(r), DAY), wayOf(join2(r), DAY)]);

describe("a message of a type we don't know", () => {
  const before = { cuts: parseLevel2(plain(RECORDS), "REF", null).cuts, sweep: sum(parseLevel2(plain(RECORDS), "REF", 0.5)), volume: sum(parseLevel2Volume(plain(RECORDS), "VEL")), ways: ways(RECORDS) };

  it("stands between radials that are really there", () => {
    expect(RECORDS.slice(1).flat()).toHaveLength(840);
    expect(parseLevel2(plain(RECORDS), "REF", 0.5).sweep?.nRadials).toBe(720);
    expect(parseLevel2Volume(plain(RECORDS), "VEL").sweeps[0]?.nRadials).toBeGreaterThan(100);
  });

  it.each(KINDS.map((k) => [name(k), k] as const))("loses no radial and makes none up: %s", (_, k) => {
    const message = made(k.type, k.layout, k.bytes, k);
    // Before a record's first message, after its first, in the middle, before its last, and at its end.
    for (const place of [0, 1, 61, -1, Infinity]) {
      const records = RECORDS.map((r, i) => {
        const at = place === -1 ? r.length - 1 : Math.min(place, r.length);
        return i ? [...r.slice(0, at), message, ...r.slice(at)] : r;
      });
      expect(ways(records)).toEqual(before.ways);
      const file = plain(records);
      expect(sum(parseLevel2(file, "REF", 0.5))).toBe(before.sweep);
      expect(sum(parseLevel2Volume(file, "VEL"))).toBe(before.volume);
    }
  });

  it("is passed among the volume's first messages too, some of them weeks old", () => {
    const first = RECORDS[0]!;
    const type = (m: Uint8Array) => (m[12]! | m[13]! ? m[15]! : 0);
    expect(type(first[0]!)).toBe(15);
    for (const k of KINDS)
      for (const before5 of [0, first.findIndex((m) => type(m) === 18), first.findIndex((m) => type(m) === 5), first.length]) {
        const records = [[...first.slice(0, before5), made(k.type, k.layout, k.bytes, k), ...first.slice(before5)], ...RECORDS.slice(1)];
        const got = parseLevel2(plain(records), "REF", null);
        expect(got.cuts.length).toBeGreaterThan(5);
        expect(got.cuts).toEqual(before.cuts);
        expect(elevationsIn(join2(records[0]!), DAY)).toBeNull();
      }
  });

  it("several one after another, of both layouts", () => {
    const all = KINDS.map((k) => made(k.type, k.layout, k.bytes, k));
    const records = RECORDS.map((r, i) => (i ? [...r.slice(0, 40), ...all, ...r.slice(40), ...all.reverse()] : r));
    expect(ways(records)).toEqual(before.ways);
    expect(sum(parseLevel2(plain(records), "REF", 0.5))).toBe(before.sweep);
  });

  it("so long that its size says 65,535 and its length stands elsewhere", () => {
    const message = made(33, "own", 200_000, { perSegment: 200_000 });
    const dv = new DataView(message.buffer);
    dv.setUint16(12, 65535);
    dv.setUint32(24, message.length - 12);
    const records = RECORDS.map((r, i) => (i ? [...r.slice(0, 40), message, ...r.slice(40), made(28, "own", 112), message] : r));
    expect(ways(records)).toEqual(before.ways);
    expect(sum(parseLevel2(plain(records), "REF", 0.5))).toBe(before.sweep);
  });

  it("with an odd date of its own", () => {
    for (const layout of ["frame", "own"] as const)
      for (const day of [0, DAY - 5000, 65535]) {
        const records = RECORDS.map((r, i) => (i ? [...r.slice(0, 40), made(33, layout, 112, { day }), ...r.slice(40)] : r));
        expect(sum(parseLevel2(plain(records), "REF", 0.5))).toBe(before.sweep);
      }
  });

  it("cut off at a record's end, it takes nothing with it and leaves nothing that isn't there", () => {
    for (const k of KINDS) {
      const message = made(k.type, k.layout, k.bytes, k);
      for (const keep of [13, 27, 28, 60, 2431, 2433, 5000, 49_999].filter((n) => n < message.length)) {
        const records = RECORDS.map((r, i) => (i ? [...r, message.slice(0, keep)] : r));
        expect(ways(records)).toEqual(before.ways);
        // Record by record, as they come packed.
        if (keep === 5000 && k.type === 33) expect(sum(parseLevel2(join2([FILE.subarray(0, VOLUME_HEADER), ...records.map(packed)]), "REF", 0.5))).toBe(before.sweep);
      }
    }
  }, 60_000);

  it("whose length is damaged, in a frame, doesn't cost the radials behind it", () => {
    for (const size of [3, 9, 1300, 30_000, 65_000]) {
      const message = made(33, "frame", 112);
      new DataView(message.buffer).setUint16(12, size);
      const records = RECORDS.map((r, i) => (i ? [...r.slice(0, 40), message, ...r.slice(40)] : r));
      expect(sum(parseLevel2(plain(records), "REF", 0.5))).toBe(before.sweep);
    }
  });

  it("that's really damage, several frames of it in a row, costs an old unpacked volume those frames only", () => {
    // Such a file is one long record: a wrong jump would cost the rest of the scan.
    const file = new Uint8Array(gunzipSync(readFileSync(join(__dirname, "__fixtures__", "KTLX20050510_000351_cut12.gz"))));
    const site = { lat: 35.333, lon: -97.278 };
    const radials = (f: Uint8Array) => parseLevel2(f, "REF", 0.5, { site }).sweep?.nRadials ?? 0;
    const all = radials(file);
    expect(all).toBeGreaterThan(300);
    const frames = Math.floor((file.length - VOLUME_HEADER) / FRAME);
    const type = (n: number) => file[VOLUME_HEADER + n * FRAME + 15];
    const first = Array.from({ length: frames }, (_, n) => n).find((n) => type(n) === 1)!;
    let seed = 1;
    const random = () => (seed = (seed * 48_271) % 2_147_483_647);
    for (const n of [1, 2, 3, 8])
      for (let k = 0; k < 40; k++) {
        const bad = file.slice();
        const at = first + 2 + ((k * 9) % (all - 20));
        for (let i = 0; i < n; i++) {
          const p = VOLUME_HEADER + (at + i) * FRAME;
          for (let j = 0; j < FRAME; j++) bad[p + j] = random() >> 8;
          // No type we know: those go as they always did.
          bad[p + 15] = 64 + (random() % 64);
        }
        expect(radials(bad)).toBeGreaterThanOrEqual(all - n);
      }
  }, 60_000);

  it("in the app's download, and with a live volume's pieces", async () => {
    for (const layout of ["frame", "own"] as const) {
      const message = made(33, layout, 9000, { perSegment: layout === "own" ? 9000 : 2400 });
      const records = RECORDS.map((r, i) => (i ? [...r.slice(0, 40), message, ...r.slice(40)] : r)).map(packed);
      // And one with nothing else in its record.
      records.splice(3, 0, packed([message]));
      const file = join2([FILE.subarray(0, VOLUME_HEADER), ...records]);
      const get = async () => new Response(file);
      expect(sum(await new VolumeShelf({ get }).file("a").tilt("REF", 0.5))).toBe(before.sweep);
      const pieces = records.map((r, i) => (i ? r : join2([FILE.subarray(0, VOLUME_HEADER), r])));
      const got = await sectorOf(pieces.map((_, i) => String(i)), async (u) => pieces[+u]!, "VEL", { az: 90, half: 20 });
      expect(sum(got)).toBe(before.volume);
    }
  }, 60_000);

  it("in a piece of its own, it moves a live volume's pieces along: then all of them are loaded", async () => {
    // A scan pattern of two fine turns, and each turn's six pieces. The second turn's last hasn't come.
    const start = RECORDS[0]!.map((m) => m.slice());
    const pattern = new DataView(start.find((m) => (m[12]! | m[13]!) && m[15] === 5)!.buffer, 28);
    pattern.setUint16(6, 2);
    [0.5, 0.9].forEach((angle, i) => {
      pattern.setUint16(22 + i * 46, Math.round((angle * 65536) / 360));
      pattern.setUint8(26 + i * 46, 1);
    });
    const turn = (n: number) =>
      RECORDS.slice(1, 7).map((r) =>
        packed(
          r.map((m) => {
            // The echo doesn't matter here, and without it packing is quick.
            const out = m.slice().fill(0, 400);
            out[28 + 22] = n;
            return out;
          }),
        ),
      );
    const [low, high] = [turn(1), turn(2)];
    const head = join2([FILE.subarray(0, VOLUME_HEADER), packed(start)]);
    const asked = async (pieces: Uint8Array[]) => {
      const got = new Set<string>();
      await sectorOf(pieces.map((_, i) => String(i)), async (u) => (got.add(u), pieces[+u]!), "REF", { az: 90, half: 5 });
      return got.size;
    };
    expect(await asked([head, ...low, ...high])).toBeLessThan(9);
    const extra = packed([made(33, "own", 9000)]);
    expect(await asked([head, ...low, high[0]!, extra, ...high.slice(1, 5)])).toBe(13);
    expect(await asked([head, ...low, extra, ...high])).toBe(14);
  }, 60_000);
});
