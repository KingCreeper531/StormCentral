import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import { bzip2 as bzip2Program } from "@/lib/stormy/kernels/bzip2";
import { parseLevel2, parseLevel2Volume, type Level2Result, type Moment } from "./level2";
import { bzip2 } from "./testing";
import { RadarVolume, VolumeShelf, type Get } from "./volume";

const fixture = (name: string) => new Uint8Array(readFileSync(join(__dirname, "__fixtures__", name)));
/** Everything in a result, with its big arrays as checksums (comparing them number by number takes seconds). */
const sum = (x: unknown) => JSON.stringify(x, (_, v: unknown) => (ArrayBuffer.isView(v) ? `${v.constructor.name} ${v.byteLength} ${createHash("sha1").update(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)).digest("hex")}` : v));
const join2 = (parts: Uint8Array[]) => new Uint8Array(Buffer.concat(parts));

// ── A made-up volume: eight cuts as a radar scans them (split cuts low down, the lowest one again later) ──

const CUTS = [
  { angle: 0.48, surveillance: true, moments: ["REF", "RHO"] },
  { angle: 0.48, surveillance: false, moments: ["VEL"] },
  { angle: 0.88, surveillance: true, moments: ["REF", "RHO"] },
  { angle: 0.88, surveillance: false, moments: ["VEL"] },
  { angle: 1.8, surveillance: false, moments: ["REF", "VEL", "RHO"] },
  { angle: 0.48, surveillance: true, moments: ["REF", "RHO"] },
  { angle: 0.48, surveillance: false, moments: ["VEL"] },
  { angle: 3.1, surveillance: false, moments: ["REF", "VEL", "RHO"] },
];
const PER_CUT = 3;
const RADIALS = 8;
const GATES = 40;

function message(type: number, body: Uint8Array, frame?: number) {
  const size = 16 + body.length;
  const out = new Uint8Array(12 + (frame ? frame - 12 : size));
  const dv = new DataView(out.buffer);
  dv.setUint16(12, size / 2);
  dv.setUint8(15, type);
  out.set(body, 28);
  return out;
}

function pattern() {
  const body = new Uint8Array(22 + CUTS.length * 46);
  const dv = new DataView(body.buffer);
  dv.setUint16(4, 212);
  dv.setUint16(6, CUTS.length);
  CUTS.forEach((c, i) => {
    dv.setUint16(22 + i * 46, Math.round((c.angle * 65536) / 360));
    dv.setUint8(25 + i * 46, c.surveillance ? 1 : 2);
  });
  return message(5, body, 2432);
}

function radial(cut: number, r: number) {
  const c = CUTS[cut]!;
  const blocks = ["VOL", "RAD", ...c.moments];
  const sizes = blocks.map((b) => (b === "VOL" ? 44 : b === "RAD" ? 28 : 28 + GATES));
  const body = new Uint8Array(32 + blocks.length * 4 + sizes.reduce((a, b) => a + b, 0));
  const dv = new DataView(body.buffer);
  const text = (at: number, t: string) => [...t].forEach((x, i) => (body[at + i] = x.charCodeAt(0)));
  dv.setFloat32(12, (r * 360) / (PER_CUT * RADIALS));
  dv.setUint8(20, 2);
  const last = r === PER_CUT * RADIALS - 1;
  dv.setUint8(21, last ? (cut === CUTS.length - 1 ? 4 : 2) : r ? 1 : 0);
  dv.setUint8(22, cut + 1);
  dv.setFloat32(24, c.angle + 0.01);
  dv.setUint16(30, blocks.length);
  let at = 32 + blocks.length * 4;
  blocks.forEach((b, i) => {
    dv.setUint32(32 + i * 4, at);
    text(at, (b === "VOL" || b === "RAD" ? "R" : "D") + b.padEnd(3));
    if (b === "VOL") {
      dv.setFloat32(at + 8, 35.3);
      dv.setFloat32(at + 12, -97.3);
      dv.setInt16(at + 16, 380);
      dv.setUint16(at + 40, 212);
    } else if (b === "RAD") dv.setInt16(at + 16, 2600);
    else {
      dv.setUint16(at + 8, GATES);
      dv.setUint16(at + 10, 2125);
      dv.setUint16(at + 12, 250);
      dv.setUint8(at + 19, 8);
      dv.setFloat32(at + 20, 2);
      dv.setFloat32(at + 24, 66);
      for (let g = 0; g < GATES; g++) body[at + 28 + g] = 2 + ((cut * 31 + r * 7 + g * (b === "VEL" ? 5 : 3)) % 250);
    }
    at += sizes[i]!;
  });
  return message(31, body);
}

const header = () => {
  const out = new Uint8Array(24);
  [..."AR2V0006.001"].forEach((x, i) => (out[i] = x.charCodeAt(0)));
  new DataView(out.buffer).setUint32(12, 20_000);
  [..."KTST"].forEach((x, i) => (out[20 + i] = x.charCodeAt(0)));
  return out;
};
const record = (messages: Uint8Array) => {
  const packed = bzip2(messages, { level: 1 });
  const out = new Uint8Array(4 + packed.length);
  new DataView(out.buffer).setInt32(0, packed.length);
  out.set(packed, 4);
  return out;
};
/** The scan pattern, then three records for each cut. */
const RECORDS = [record(pattern()), ...CUTS.flatMap((_, c) => Array.from({ length: PER_CUT }, (_, k) => record(join2(Array.from({ length: RADIALS }, (_, r) => radial(c, k * RADIALS + r))))))];
const FILE = join2([header(), ...RECORDS]);
/** Where record `n` ends in the file. */
const endOf = (n: number) => 24 + RECORDS.slice(0, n).reduce((a, r) => a + r.length, 0);

// ── A server that counts, and misbehaves when told to ──

interface Server {
  file: Uint8Array;
  modified?: string;
  ranges?: boolean;
  /** Bytes in one piece of the answer. */
  piece?: number;
  /** The connection breaks after so many bytes of an answer (once). */
  breakAt?: number;
  status?: number;
  noLength?: boolean;
}
function serve(s: Server) {
  const log = { sent: 0, asked: [] as string[], open: 0 };
  const get: Get = async (_, init) => {
    const range = init?.headers?.Range;
    log.asked.push(range ?? "all");
    if (s.status) return new Response("no", { status: s.status });
    const from = range && s.ranges !== false ? Number(/bytes=(\d+)-/.exec(range)![1]) : 0;
    if (from >= s.file.length && from) return new Response(null, { status: 416 });
    const breakAt = s.breakAt;
    s.breakAt = undefined;
    let at = from;
    const file = s.file;
    log.open++;
    let closed = false;
    const close = () => {
      if (!closed) log.open--;
      closed = true;
    };
    const body = new ReadableStream<Uint8Array>(
      {
        pull(c) {
          if (init?.signal?.aborted) return;
          if (breakAt !== undefined && at - from >= breakAt) {
            close();
            return c.error(new TypeError("network error"));
          }
          if (at >= file.length) {
            close();
            return c.close();
          }
          const part = file.slice(at, at + (s.piece ?? 1000));
          at += part.length;
          log.sent += part.length;
          c.enqueue(part);
        },
      },
      { highWaterMark: 0 },
    );
    init?.signal?.addEventListener("abort", close);
    return new Response(body, { status: from ? 206 : 200, headers: { ...(!s.noLength && { "content-length": String(file.length - from) }), "last-modified": s.modified ?? "Mon" } });
  };
  return { get, log };
}
/** A question inside a job, inside a job... as the derived products ask: told of a failure a little later than the others. */
const deep = (volume: RadarVolume, n: number, m: Moment, a: number): Promise<Level2Result> => (n ? volume.use(() => deep(volume, n - 1, m, a)) : volume.tilt(m, a));
const WANTED: [Moment, number][] = [["REF", 0.5], ["VEL", 0.5], ["RHO", 0.9], ["VEL", 0.9], ["REF", 1.8], ["REF", 3.1], ["SW", 0.5], ["REF", 9]];

describe("a volume opened while it downloads", () => {
  it("is a volume the reader understands", () => {
    const r = parseLevel2(FILE, "REF", 0.5);
    expect(r.cuts.map((c) => c.angle)).toEqual(CUTS.map((c) => c.angle));
    expect([r.sweep!.nRadials, r.complete, r.damaged]).toEqual([PER_CUT * RADIALS, true, 0]);
    expect(parseLevel2Volume(FILE, "VEL").sweeps.map((s) => s.elevation)).toEqual([0.48, 0.88, 1.8, 3.1]);
  });

  it("gives what the whole file gives, in any order and any pieces", async () => {
    for (const piece of [1, 17, 999, 1e6])
      for (const order of [WANTED, WANTED.slice().reverse()]) {
        const { get } = serve({ file: FILE, piece });
        const volume = new VolumeShelf({ get }).file("a");
        for (const [m, a] of order) expect(await volume.tilt(m, a)).toEqual(parseLevel2(FILE, m, a));
        expect(await volume.all("REF")).toEqual(parseLevel2Volume(FILE, "REF"));
        expect(await volume.tilt("REF", null)).toEqual(parseLevel2(FILE, "REF", null));
      }
  });

  it("downloads up to the end of the tilt, and goes on from there for another", async () => {
    const { get, log } = serve({ file: FILE, piece: 100 });
    const volume = new VolumeShelf({ get }).file("a");
    await volume.tilt("REF", 0.5);
    expect(log.asked).toEqual(["all"]);
    expect(log.sent).toBeGreaterThanOrEqual(endOf(4));
    expect(log.sent).toBeLessThan(endOf(4) + 200);
    expect(log.open).toBe(0);
    // Already here, or a little further on.
    await volume.tilt("RHO", 0.5);
    expect(log.asked).toHaveLength(1);
    const at = log.sent;
    await volume.tilt("VEL", 0.5);
    expect(log.asked).toEqual(["all", `bytes=${at}-`]);
    expect(log.sent).toBeLessThan(endOf(7) + 200);
    await volume.all("REF");
    expect(log.sent).toBe(FILE.length);
    expect(log.asked).toHaveLength(3);
    await volume.all("VEL");
    expect(log.asked).toHaveLength(3);
  });

  it("downloads once for everyone who asks at the same time", async () => {
    const { get, log } = serve({ file: FILE, piece: 100 });
    const shelf = new VolumeShelf({ get });
    const got = await Promise.all(WANTED.slice(0, 5).map(([m, a]) => shelf.file("a").tilt(m, a)));
    got.forEach((r, i) => expect(r).toEqual(parseLevel2(FILE, ...WANTED[i]!)));
    expect(log.asked).toEqual(["all"]);
    expect(log.sent).toBeLessThan(FILE.length);
  });

  it("doesn't stop the download between the questions of one job", async () => {
    const { get, log } = serve({ file: FILE, piece: 100 });
    const volume = new VolumeShelf({ get }).file("a");
    await volume.use(async () => {
      await volume.tilt("REF", 0.5);
      await volume.tilt("REF", 1.8);
    });
    expect(log.asked).toEqual(["all"]);
    expect(log.open).toBe(0);
  });

  it("starts over when the server doesn't do ranges, or the file changed or grew", async () => {
    const { get, log } = serve({ file: FILE, piece: 100, ranges: false });
    const volume = new VolumeShelf({ get }).file("a");
    await volume.tilt("REF", 0.5);
    expect(await volume.tilt("VEL", 0.5)).toEqual(parseLevel2(FILE, "VEL", 0.5));
    expect(log.asked).toEqual(["all", expect.stringMatching("bytes="), "all"]);

    // Another file at the same address, and the same one with more behind it.
    const other = join2([header(), RECORDS[0]!, ...RECORDS.slice(7, 13)]);
    for (const [first, second, modified] of [[FILE, other, "Tue"], [FILE.slice(0, endOf(5)), FILE, "Mon"], [FILE, other, "Mon"]] as const) {
      const state: Server = { file: first, piece: 100 };
      const s = serve(state);
      const v = new VolumeShelf({ get: s.get }).file("a");
      expect(await v.tilt("REF", 0.5)).toEqual(parseLevel2(first, "REF", 0.5));
      Object.assign(state, { file: second, modified });
      const version = v.version;
      expect(await v.tilt("REF", 0.9)).toEqual(parseLevel2(second, "REF", 0.9));
      expect(v.version).toBeGreaterThan(version);
    }
  });

  it("says when the download is interrupted, and goes on from there the next time", async () => {
    const { get, log } = serve({ file: FILE, piece: 100, breakAt: endOf(3) });
    const volume = new VolumeShelf({ get }).file("a");
    await expect(volume.tilt("REF", 0.5)).rejects.toThrow("network error");
    expect(await volume.tilt("REF", 0.5)).toEqual(parseLevel2(FILE, "REF", 0.5));
    expect(log.asked).toEqual(["all", expect.stringMatching(/^bytes=/)]);
    // A tilt that was complete before the break doesn't notice.
    const late = serve({ file: FILE, piece: 100, breakAt: endOf(4) + 100 });
    expect((await new VolumeShelf({ get: late.get }).file("a").tilt("REF", 0.5)).complete).toBe(true);
    // An answer that ends before the length it promised.
    const short: Get = async () => new Response(FILE.slice(0, endOf(3)) as BodyInit, { headers: { "content-length": String(FILE.length) } });
    await expect(new VolumeShelf({ get: short }).file("a").tilt("REF", 0.5)).rejects.toThrow("cut off");
  });

  it("fails like a download that fails, and tries again when asked again", async () => {
    const state: Server = { file: FILE, status: 503 };
    const shelf = new VolumeShelf({ get: serve(state).get });
    await expect(shelf.file("a").tilt("REF", 0.5)).rejects.toThrow("HTTP 503");
    state.status = undefined;
    state.file = new TextEncoder().encode("<html>Please log in to this wireless network</html>");
    await expect(shelf.file("a").tilt("REF", 0.5)).rejects.toThrow("Not an Archive II file");
    state.file = FILE;
    expect((await shelf.file("a").tilt("REF", 0.5)).complete).toBe(true);
  });

  it("gives everyone their answer when some ask again the moment it fails", async () => {
    for (const breaks of [["no"], ["no", "no", "no"], [0], [10, "no", 5], [40, 300], ["page"], ["page", "no", "page"]] as const)
      for (const piece of [97, 5000]) {
        const real = serve({ file: FILE, piece });
        const left: (string | number)[] = [...breaks];
        const get: Get = async (url, init) => {
          const now = left.shift();
          await new Promise((r) => setTimeout(r));
          if (now === "no") return new Response("no", { status: 503 });
          if (now === "page") return new Response("<html>Please log in to this wireless network</html>");
          return now === undefined ? real.get(url, init) : serve({ file: FILE, piece, breakAt: Number(now) }).get(url, init);
        };
        const volume = new VolumeShelf({ get }).file("a");
        // Nobody is told of more failures than there were.
        const ask = async (m: Moment, a: number, i: number) => {
          for (let n = 1; ; n++)
            try {
              return await deep(volume, i % 4, m, a);
            } catch (e) {
              if (n > breaks.length || !/HTTP 503|network error|Not an Archive II file/.test((e as Error).message)) throw e;
            }
        };
        const got = await Promise.all(WANTED.map(([m, a], i) => ask(m, a, i)));
        got.forEach((r, i) => expect(r, `${breaks} ${piece} ${WANTED[i]}`).toEqual(parseLevel2(FILE, ...WANTED[i]!)));
        expect(real.log.open).toBe(0);
      }
  });

  it("treats cut-off and damaged files as before", async () => {
    const hurt = FILE.slice();
    // A record's contents, and the length word of a later one.
    hurt[endOf(2) + 60]! ^= 255;
    const lost = FILE.slice();
    new DataView(lost.buffer).setInt32(endOf(5), 0x40000000);
    const empty = FILE.slice();
    new DataView(empty.buffer).setInt32(endOf(5), 0);
    const files = [hurt, lost, empty, FILE.slice(0, endOf(3) + 50), FILE.slice(0, endOf(3)), FILE.slice(0, endOf(3) + 2), FILE.slice(0, 31), FILE.slice(0, 24)];
    for (const file of files)
      for (const noLength of [false, true]) {
        const volume = new VolumeShelf({ get: serve({ file, piece: 300, noLength }).get }).file("a");
        for (const [m, a] of WANTED) expect(await volume.tilt(m, a)).toEqual(parseLevel2(file, m, a));
        expect(await volume.all("REF")).toEqual(parseLevel2Volume(file, "REF"));
      }
    for (const file of [new Uint8Array(0), FILE.slice(0, 10)]) {
      const message = (() => {
        try {
          parseLevel2(file, "REF", 0.5);
        } catch (e) {
          return (e as Error).message;
        }
      })();
      await expect(new VolumeShelf({ get: serve({ file }).get }).file("a").tilt("REF", 0.5)).rejects.toThrow(message);
    }
    // Its length says there's no such record: no need to load the rest to find out.
    const { get, log } = serve({ file: lost, piece: 100 });
    await new VolumeShelf({ get }).file("a").tilt("REF", 3.1);
    expect(log.sent).toBeLessThan(endOf(5) + 200);
  });

  it("opens the older archive's files whole", async () => {
    const site = { lat: 35.333, lon: -97.278 };
    for (const name of ["KTLX19990503_230052.gz", "KTLX20050510_000351_cut12.gz"]) {
      const { get, log } = serve({ file: fixture(name), piece: 5000 });
      const shelf = new VolumeShelf({ get });
      const plain = new Uint8Array(gunzipSync(fixture(name)));
      for (const m of ["REF", "VEL"] as const) expect(sum(await shelf.file("a").tilt(m, 0.5, site))).toBe(sum(parseLevel2(plain, m, 0.5, { site })));
      expect(sum(await shelf.file("a").all("REF", site))).toBe(sum(parseLevel2Volume(plain, "REF", { site })));
      expect(log.asked).toEqual(["all"]);
    }
    // Records inside a gzipped file.
    expect(await new VolumeShelf({ get: serve({ file: new Uint8Array(gzipSync(FILE)) }).get }).file("a").tilt("VEL", 0.9)).toEqual(parseLevel2(FILE, "VEL", 0.9));
  });

  it("gives what the whole file gives for a real one", async () => {
    const file = fixture("KTLX_cut1_V06");
    const { get, log } = serve({ file, piece: 16384 });
    const volume = new VolumeShelf({ get }).file("a");
    for (const m of ["REF", "VEL", "RHO", "PHI"] as const) expect(sum(await volume.tilt(m, 0.5))).toBe(sum(parseLevel2(file, m, 0.5)));
    expect(log.asked.length).toBeLessThan(4);
    expect(sum(await RadarVolume.of(file).tilt("ZDR", 0.5))).toBe(sum(parseLevel2(file, "ZDR", 0.5)));
  });
});

describe("a volume that's still being scanned", () => {
  const chunk = (i: number) => (i ? RECORDS[i]! : join2([header(), RECORDS[0]!]));
  const urls = (n: number) => Array.from({ length: n }, (_, i) => `v/${i}`);
  const chunks = (bad = new Set<number>()) => {
    const asked: number[] = [];
    const get: Get = async (url) => {
      const i = Number(url.slice(2));
      asked.push(i);
      return bad.has(i) ? new Response("no", { status: 404 }) : new Response(chunk(i) as BodyInit);
    };
    return { get, asked };
  };
  const soFar = (n: number) => join2(Array.from({ length: n }, (_, i) => chunk(i)));

  it("grows, and loads each chunk once", async () => {
    const { get, asked } = chunks();
    const shelf = new VolumeShelf({ get });
    for (const n of [1, 2, 4, 6, 7, 20, 25]) for (const [m, a] of WANTED.slice(0, 5)) expect(await shelf.live(urls(n)).tilt(m, a)).toEqual(parseLevel2(soFar(n), m, a));
    expect(new Set(asked).size).toBe(asked.length);
  });

  it("knows when no more of a tilt will come", async () => {
    const shelf = new VolumeShelf({ get: chunks().get });
    const over = async (n: number, m: Moment, a: number) => (await shelf.live(urls(n)).tilt(m, a)).over;
    // Rain is in the first scan of the tilt (pieces 2 to 4), wind in the second (5 to 7), and spectrum width in none.
    expect([await over(3, "REF", 0.5), await over(4, "REF", 0.5)]).toEqual([false, true]);
    expect([await over(4, "VEL", 0.5), await over(5, "VEL", 0.5), await over(7, "VEL", 0.5)]).toEqual([false, false, true]);
    expect([await over(1, "SW", 0.5), await over(7, "SW", 0.5), await over(8, "SW", 0.5)]).toEqual([false, false, true]);
    // Nothing is scanned higher than the last tilt: there it's the volume's end.
    expect([await over(24, "SW", 3.1), await over(25, "SW", 3.1)]).toEqual([false, true]);
  });

  it("loads only the chunks the tilt needs", async () => {
    const { get, asked } = chunks();
    const shelf = new VolumeShelf({ get });
    await shelf.live(urls(25)).tilt("REF", 0.5);
    expect(asked.length).toBe(4);
    // The scan pattern says how far on it is.
    await shelf.live(urls(25)).tilt("VEL", 0.9);
    expect(asked.length).toBe(13);
    expect(await shelf.live(urls(25)).all("REF")).toEqual(parseLevel2Volume(FILE, "REF"));
    expect(asked.length).toBe(25);
  });

  it("only minds a missing chunk when it needs it, and asks again the next time", async () => {
    const bad = new Set([5]);
    const { get } = chunks(bad);
    const shelf = new VolumeShelf({ get });
    expect((await shelf.live(urls(25)).tilt("REF", 0.5)).complete).toBe(true);
    await expect(shelf.live(urls(25)).tilt("VEL", 0.5)).rejects.toThrow("HTTP 404");
    bad.clear();
    expect(await shelf.live(urls(25)).tilt("VEL", 0.5)).toEqual(parseLevel2(FILE, "VEL", 0.5));
  });

  it("gives everyone their answer when some ask again the moment it fails", async () => {
    for (const fails of [[0], [0, 0, 0], [0, 1, 2, 3], [3, 3, 9]]) {
      const left = [...fails];
      const get: Get = async (url) => {
        const i = Number(url.slice(2));
        await new Promise((r) => setTimeout(r));
        if (!left.includes(i)) return new Response(chunk(i) as BodyInit);
        left.splice(left.indexOf(i), 1);
        return new Response("no", { status: 503 });
      };
      const shelf = new VolumeShelf({ get });
      const ask = async (m: Moment, a: number, i: number) => {
        for (let n = 0; ; n++)
          try {
            return await deep(shelf.live(urls(25)), i % 4, m, a);
          } catch (e) {
            if (n >= fails.length || (e as Error).message !== "HTTP 503") throw e;
          }
      };
      const got = await Promise.all(WANTED.map(([m, a], i) => ask(m, a, i)));
      got.forEach((r, i) => expect(r, `${fails} ${WANTED[i]}`).toEqual(parseLevel2(FILE, ...WANTED[i]!)));
    }
  });
});

describe("two moments in one go", () => {
  const all = (m: Moment) => parseLevel2Volume(FILE, m);

  it("gives both as if each had been asked for alone, whenever the second question comes", async () => {
    for (const file of [FILE, new Uint8Array(gzipSync(FILE))]) {
      const { get, log } = serve({ file, piece: 700 });
      const volume = new VolumeShelf({ get }).file("a");
      // While the first is on its way, and after it.
      expect(await Promise.all([volume.all("REF", undefined, "VEL"), volume.all("VEL")])).toEqual([all("REF"), all("VEL")]);
      expect(await volume.all("REF", undefined, "VEL")).toEqual(all("REF"));
      const once = await volume.all("VEL");
      expect(once).toEqual(all("VEL"));
      // They're the asker's now, so the next one gets others.
      const again = await volume.all("VEL");
      expect(again).toEqual(all("VEL"));
      expect(again.sweeps[0]!.data).not.toBe(once.sweeps[0]!.data);
      expect(log.asked).toHaveLength(1);
    }
  });

  it("doesn't unpack the records again for the second", async () => {
    const run = vi.spyOn(bzip2Program, "run");
    const volume = new VolumeShelf({ get: serve({ file: FILE }).get, unpackedBytes: 1 }).file("a");
    await volume.all("REF", undefined, "VEL");
    const unpacked = run.mock.calls.length;
    expect(unpacked).toBe(RECORDS.length);
    await volume.all("VEL");
    expect(run.mock.calls).toHaveLength(unpacked);
    run.mockRestore();
  });

  it("lets go of what nobody asks for, and of what's old", async () => {
    vi.useFakeTimers();
    const volume = RadarVolume.of(FILE);
    const kept = (volume as unknown as { beside: Map<string, unknown> }).beside;
    await volume.all("REF", undefined, "VEL");
    expect(kept.size).toBe(1);
    await vi.advanceTimersByTimeAsync(61_000);
    expect(kept.size).toBe(0);
    await volume.all("REF", undefined, "VEL");
    volume.grown();
    expect(kept.size).toBe(0);
    vi.useRealTimers();
  });

  it("tries again after a failure", async () => {
    let bad = true;
    const { get } = serve({ file: FILE });
    const volume = new VolumeShelf({ get: async (url, init) => (bad ? new Response("no", { status: 503 }) : get(url, init)) }).file("a");
    await expect(volume.all("REF", undefined, "VEL")).rejects.toThrow("503");
    bad = false;
    expect(await volume.all("VEL")).toEqual(all("VEL"));
    expect(await volume.all("REF", undefined, "VEL")).toEqual(all("REF"));
  });
});

describe("the shelf", () => {
  it("keeps old zipped files zipped, but for the one on the screen", async () => {
    const zipped = new Uint8Array(gzipSync(FILE));
    const { get, log } = serve({ file: zipped });
    const shelf = new VolumeShelf({ get });
    shelf.look(shelf.file("c"));
    for (const f of ["c", "b", "a"]) expect(await shelf.file(f).tilt("REF", 0.5)).toEqual(parseLevel2(FILE, "REF", 0.5));
    expect(shelf.bytes.packed).toBe(3 * zipped.length + FILE.length);
    // Several questions at once about one that's zipped again.
    expect(await Promise.all(WANTED.map(([m, a]) => shelf.file("a").tilt(m, a)))).toEqual(WANTED.map(([m, a]) => parseLevel2(FILE, m, a)));
    expect(shelf.bytes.packed).toBe(3 * zipped.length + FILE.length);
    expect(log.asked).toHaveLength(3);
  });

  it("keeps to its limits, and still answers", async () => {
    const shelf = new VolumeShelf({ get: serve({ file: FILE }).get, newest: 1, packedBytes: 3 * FILE.length, unpackedBytes: 20_000 });
    for (let i = 0; i < 12; i++) {
      expect(await shelf.file(`f${i}`).tilt("REF", 3.1)).toEqual(parseLevel2(FILE, "REF", 3.1));
      expect(shelf.bytes.packed).toBeLessThanOrEqual(3 * FILE.length);
      expect(shelf.bytes.unpacked).toBeLessThanOrEqual(20_000);
      expect(shelf.bytes.unpacked).toBeGreaterThan(0);
    }
  });

  it("keeps the last few volumes whatever their size", async () => {
    // Unzipped, one of these is over the limit alone, like the 45 MB files of 2013.
    const { get, log } = serve({ file: new Uint8Array(gzipSync(FILE)), piece: 5000 });
    const zipped = gzipSync(FILE).length;
    const shelf = new VolumeShelf({ get, packedBytes: zipped / 2 });
    const loop = ["a", "b", "c", "d"];
    for (const [m, a] of WANTED) for (const f of loop) expect(await shelf.file(f).tilt(m, a)).toEqual(parseLevel2(FILE, m, a));
    expect(await shelf.file("a").all("REF")).toEqual(parseLevel2Volume(FILE, "REF"));
    expect(log.asked).toHaveLength(4);
    expect(shelf.bytes.packed).toBe(4 * zipped);
    // Another scan takes the place of the one nobody asked for the longest.
    await shelf.file("e").tilt("REF", 0.5);
    expect(shelf.bytes.packed).toBe(4 * zipped);
    for (const f of ["a", "c", "d", "e"]) await shelf.file(f).tilt("REF", 0.5);
    expect(log.asked).toHaveLength(5);
    await shelf.file("b").tilt("REF", 0.5);
    expect(log.asked).toHaveLength(6);
    // A download that failed takes nobody's place.
    const bad = new VolumeShelf({ get: async (url, init) => (url === "x" ? new Response("no", { status: 404 }) : get(url, init)), packedBytes: 1 });
    for (const f of loop) await bad.file(f).tilt("REF", 0.5);
    await expect(bad.file("x").tilt("REF", 0.5)).rejects.toThrow("HTTP 404");
    expect(bad.bytes.packed).toBe(4 * zipped);
  });

  it("refuses files a server shouldn't open", async () => {
    const big = new VolumeShelf({ get: serve({ file: FILE }).get, mostDownloaded: 5000 });
    await expect(big.file("a").tilt("REF", 0.5)).rejects.toThrow("too big");
    const unsaid = new VolumeShelf({ get: serve({ file: FILE, noLength: true }).get, mostDownloaded: 5000 });
    await expect(unsaid.file("a").tilt("REF", 3.1)).rejects.toThrow("too big");
    const zipped = new VolumeShelf({ get: serve({ file: new Uint8Array(gzipSync(new Uint8Array(1e6))) }).get, mostUnpacked: 1e5 });
    await expect(zipped.file("a").tilt("REF", 0.5)).rejects.toThrow("too big");
    // A record that unpacks to 5 MB is lost like a damaged one; the rest of the file isn't.
    const bomb = join2([header(), RECORDS[0]!, record(new Uint8Array(5_000_000)), ...RECORDS.slice(1)]);
    const r = await new VolumeShelf({ get: serve({ file: bomb }).get, mostUnpacked: 1e6 }).file("a").tilt("REF", 0.5);
    expect(r.damaged).toBe(1);
    expect(r.sweep).toEqual(parseLevel2(FILE, "REF", 0.5).sweep);
  });
});
