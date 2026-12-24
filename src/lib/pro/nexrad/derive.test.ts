import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { destination, haversineKm } from "../../geo";
import { unfoldSweep } from "./dealias";
import { bringGuide, cutParts, debris, deriveLevel2, guideComes, guideCompared, guideDecides, guideHelps, markTilts, unfoldedVelocity } from "./derive";
import { gunzipIfNeeded } from "./gzip";
import { parseLevel2, recordSize, unpackRecord, VOLUME_HEADER } from "./level2";
import { NROT_MIN_KM, nrotField } from "./nrot";
import { gateValues } from "./polar";
import { deriveKey, type CutPart } from "./protocol";
import type { Sweep } from "./sweep";
import { KT, polarSweep, random, rankine, xyOf } from "./test-sweeps";
import { bzip2 } from "./testing";
import { RadarVolume, VolumeShelf } from "./volume";
import { workedMs } from "@/lib/test-speed";

const DEG = Math.PI / 180;

/**
 * One super-res tilt of a tornadic storm: rain all round out to 150 km, a
 * 60 m/s tornado 40 km out at 210° with a debris ball 0.8 km across on it,
 * and clutter-like echo (low CC, no rotation) 30 km out at 120°.
 */
function storm(seed = 1) {
  const rnd = random(seed);
  const [tx, ty] = xyOf(210.25, 40);
  const [cx, cy] = xyOf(120.25, 30);
  const where = (a: number, km: number) => {
    const [x, y] = xyOf(a, km);
    return { tor: Math.hypot(x - tx, y - ty), clutter: Math.hypot(x - cx, y - cy) };
  };
  const echo = (km: number) => km < 150;
  const ref = polarSweep((a, km) => (echo(km) ? (where(a, km).tor < 0.8 ? 48 : 40) + 2 * rnd() : null), -32, 94.5, 0.5, { gates: 1832 });
  const rho = polarSweep((a, km) => {
    if (!echo(km)) return null;
    const w = where(a, km);
    return w.tor < 0.8 ? 0.6 + 0.1 * rnd() : w.clutter < 2 ? 0.55 : 0.97 + 0.02 * rnd();
  }, 0.2083, 1.05, 0.00333, { gates: 1192 });
  const zdr = polarSweep((a, km) => (echo(km) ? (where(a, km).tor < 0.8 ? 0.2 * rnd() : 1.5 + 0.5 * rnd()) : null), -13, 20, 0.03125, { gates: 1192 });
  const vortex = rankine(210.25, 40, 0.5, 60);
  // The Doppler scan of a split cut: its own radials (starting a quarter-degree on).
  const vel = polarSweep((a, km) => (echo(km) ? (vortex(a, km) + 15 * Math.cos((a - 60) * DEG) + (rnd() - 0.5)) * KT : null), -250, 250, 0.97, { gates: 1192, start: 0.25 });
  const sw = polarSweep((a, km) => (echo(km) ? (where(a, km).tor < 1.5 ? 9 : 2) * KT : null), 0, 64, 0.97, { gates: 1192, start: 0.25 });
  return { ref, rho, zdr, vel, sw, tornado: destination({ lat: ref.lat, lon: ref.lon }, 210.25, 40 * Math.cos(0.5 * DEG)) };
}

describe("debris signatures, end to end", () => {
  it("finds the tornado's debris ball and leaves rain and clutter alone", () => {
    const s = storm();
    const d = debris({ ref: s.ref, rho: s.rho, zdr: s.zdr, sw: s.sw, nrot: { grid: s.vel, values: nrotField(s.vel) } });
    expect(d.grid).toBe(s.rho);
    expect(d.areas).toHaveLength(1);
    const a = d.areas[0]!;
    expect(haversineKm(a, s.tornado)).toBeLessThan(0.5);
    expect(a.maxPtds).toBeGreaterThan(95);
    expect(a.nrot).toBeGreaterThan(1.5);
    expect(a.areaKm2).toBeGreaterThan(0.5);
    expect(a.areaKm2).toBeLessThan(3);
    // The clutter is debris-like on Z, CC and ZDR alone (90 %), but not a signature.
    const v = d.ptds;
    let clutterMax = 0;
    const [cx, cy] = xyOf(120.25, 30);
    for (let r = 0; r < s.rho.nRadials; r++)
      for (let g = 0; g < s.rho.nGates; g++) {
        const [x, y] = xyOf(s.rho.azStart[r]! + 0.25, s.rho.firstGateKm + g * s.rho.gateKm);
        if (Math.hypot(x - cx, y - cy) < 1.5) clutterMax = Math.max(clutterMax, v[r * s.rho.nGates + g]!);
      }
    expect(clutterMax).toBeGreaterThan(85);
    expect(clutterMax).toBeLessThan(95);
  });

  it("lists the tilts a signature shows on: the shown one, and those above with one within 5 km", () => {
    const area = (x: number, y: number) => ({ lat: 0, lon: 0, x, y, maxPtds: 97, areaKm2: 1, bins: 12, nrot: 2 });
    const marks = markTilts(0.5, [area(10, 10), area(-30, 5)], [
      { angle: 0.9, areas: [area(11, 13), area(-30, 20)] },
      { angle: 1.3, areas: [area(14, 10)] },
    ]);
    expect(marks.map((m) => m.tilts)).toEqual([[0.5, 0.9, 1.3], [0.5]]);
    expect(marks[0]).not.toHaveProperty("x");
  });

  it("works out NROT and PTDS for a super-res tilt quickly", () => {
    const s = storm(2);
    const run = () => debris({ ref: s.ref, rho: s.rho, zdr: s.zdr, sw: s.sw, nrot: { grid: s.vel, values: nrotField(s.vel) } });
    run();
    const times: number[] = [];
    for (let k = 0; k < 5; k++) {
      const t0 = workedMs();
      run();
      times.push(workedMs() - t0);
    }
    times.sort((a, b) => a - b);
    console.log(`NROT + PTDS + TDS, 720 radials: median ${times[2]!.toFixed(0)} ms`);
    // Around 150 ms on a laptop; generous for slow CI machines.
    expect(times[2]).toBeLessThan(600);
  });
});

describe("derived Level II products on a real volume (KTLX 19 Oct 2026, clear air and showers)", () => {
  const file = new Uint8Array(readFileSync(join(__dirname, "__fixtures__", "KTLX_cut1_V06")));
  const volume = RadarVolume.of(file);

  it("NROT stays small in ordinary echo", async () => {
    const r = await deriveLevel2(volume, "KTLX_cut1_V06", 0.5, { kind: "nrot" });
    const v = gateValues(r.sweep!);
    let n = 0, big = 0, extreme = 0;
    for (const x of v) {
      if (x !== x) continue;
      n++;
      if (Math.abs(x) >= 1) big++;
      if (Math.abs(x) >= 2.5) extreme++;
    }
    expect(n).toBeGreaterThan(10_000);
    // No storms in it: a few percent of noisy gates reach 1, hardly any 2.5.
    expect(big / n).toBeLessThan(0.08);
    expect(extreme / n).toBeLessThan(0.015);
  });

  it("PTDS is high only in non-meteorological echo, and no signature is flagged", async () => {
    const r = await deriveLevel2(volume, "KTLX_cut1_V06", 0.5, { kind: "tds" });
    const rho = parseLevel2(file, "RHO", 0.5).sweep!;
    expect(r.sweep!.nRadials).toBe(rho.nRadials);
    expect(r.sweep!.nGates).toBe(rho.nGates);
    expect(r.marks).toEqual([]);
    const p = gateValues(r.sweep!);
    const cc = gateValues(rho);
    let rain = 0, rainHigh = 0, over95 = 0;
    for (let i = 0; i < p.length; i++) {
      if (p[i]! > 95) over95++;
      if (cc[i]! >= 0.97) {
        rain++;
        if (p[i]! > 60) rainHigh++;
      }
    }
    expect(rain).toBeGreaterThan(1000);
    expect(rainHigh).toBe(0);
    expect(over95).toBeLessThan(50);
  });

  it("SRV is the dealiased velocity less the motion along each beam, and the products are cached per volume", async () => {
    const motion = { kind: "srv", towardDeg: 60, speedKt: 30 } as const;
    const a = await deriveLevel2(volume, "KTLX_cut1_V06", 0.5, motion);
    const vel = parseLevel2(file, "VEL", 0.5).sweep!;
    const v = gateValues(vel);
    const s = gateValues(a.sweep!);
    for (let i = 0; i < v.length; i += 997) {
      if (v[i] !== v[i]) continue;
      const az = vel.azStart[(i / vel.nGates) | 0]! + vel.azWidth[0]! / 2;
      expect(Math.abs(s[i]! - (v[i]! - 30 * Math.cos((az - 60) * DEG)))).toBeLessThan(1);
    }
    // A copy each time (the caller moves it to the main thread).
    const b = await deriveLevel2(volume, "KTLX_cut1_V06", 0.5, motion);
    expect(b.sweep).not.toBe(a.sweep);
    expect(b.sweep!.data).toEqual(a.sweep!.data);
    expect(deriveKey(motion)).toBe("srv60/30");
    expect(deriveKey({ kind: "srv", towardDeg: 359.6, speedKt: 30.2 })).toBe("srv0/30");
  });
});

describe("debris in a volume that's still being scanned", () => {
  it("isn't finished before the wind has come", async () => {
    // The lowest tilt is scanned twice: rain first (seven records with the scan pattern), then the wind.
    const bytes = new Uint8Array(readFileSync(join(__dirname, "__fixtures__", "KTLX_cut1_V06")));
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const pieces: Uint8Array[] = [];
    for (let from = 0, to = VOLUME_HEADER; to < bytes.length; from = to) {
      to += 4 + recordSize(dv, to);
      pieces.push(bytes.subarray(from, to));
    }
    // The file ends early in the wind scan: one more piece, whose last radial says it's the scan's end.
    const last = unpackRecord(pieces.at(-1)!.subarray(4))!;
    const size = (p: number) => 12 + 2 * new DataView(last.buffer, last.byteOffset).getUint16(p + 12);
    let p = 0;
    while (p + size(p) < last.length) p += size(p);
    last[p + 28 + 21] = 2;
    const packed = bzip2(last);
    const end = new Uint8Array(4 + packed.length);
    new DataView(end.buffer).setInt32(0, packed.length);
    end.set(packed, 4);
    pieces.push(end);
    const shelf = new VolumeShelf({ get: async (url) => new Response(pieces[Number(url)] as BodyInit) });
    const urls = pieces.map((_, i) => `${i}`);
    const finished = async (n: number) => (await deriveLevel2(shelf.live(urls.slice(0, n)), `first ${n}`, 0.5, { kind: "tds" })).complete;
    expect([await finished(7), await finished(8), await finished(pieces.length)]).toEqual([false, false, true]);
  });
});

describe("derived Level II products on a volume from before dual-pol (KTLX 10 May 2005)", () => {
  const site = { lat: 35.333, lon: -97.278 };
  const read = () => gunzipIfNeeded(new Uint8Array(readFileSync(join(__dirname, "__fixtures__", "KTLX20050510_000351_cut12.gz"))));

  it("says there's no dual-pol data for debris", async () => {
    const r = await deriveLevel2(RadarVolume.of(await read()), "KTLX20050510", 0.5, { kind: "tds" }, { site });
    expect(r.sweep).toBeNull();
    expect(r.error).toBe("This volume has no dual-pol data");
  });

  it("works out NROT on 1° radials (5 × 5 patch), blank next to the radar", async () => {
    const r = await deriveLevel2(RadarVolume.of(await read()), "KTLX20050510", 0.5, { kind: "nrot" }, { site });
    const s = r.sweep!;
    const v = gateValues(s);
    let n = 0, extreme = 0;
    for (let i = 0; i < v.length; i++) {
      if (v[i] !== v[i]) continue;
      n++;
      if (Math.abs(v[i]!) >= 2.5) extreme++;
      expect(s.firstGateKm + (i % s.nGates) * s.gateKm).toBeGreaterThanOrEqual(NROT_MIN_KM);
    }
    expect(n).toBeGreaterThan(90_000);
    expect(extreme / n).toBeLessThan(0.0005);
  });
});

describe("the weather service's folds, once they're there", () => {
  const file = new Uint8Array(readFileSync(join(__dirname, "__fixtures__", "KTLX_cut1_V06")));
  const url = "https://unidata-nexrad-level2.s3.amazonaws.com/2026/10/19/KTLX/KTLX20261019_181535_V06";
  /** The scan as the weather service's file would have it, with a patch of it a fold higher. */
  function guide(patch: boolean): Sweep {
    const vel = parseLevel2(file, "VEL", 0.5).sweep!;
    const own = unfoldSweep(vel);
    const vn = vel.nyquist![0]!;
    const table = Float32Array.from({ length: 1024 }, (_, l) => (l < 2 ? NaN : ((l - 512) / 2) * KT));
    const data = Uint16Array.from(own.data, (l, i) => (l < 2 ? 0 : Math.round((own.table[l]! + (patch && i % vel.nGates > 60 && i % vel.nGates < 90 ? 2 * vn : 0)) / KT * 2) + 512));
    return { ...vel, data, table, nyquist: undefined };
  }

  it("changes the velocity and what's made from it, and only then", async () => {
    const volume = RadarVolume.of(file);
    const before = (await unfoldedVelocity(volume, 0.5)).sweep!;
    const srv = { kind: "srv", towardDeg: 60, speedKt: 30 } as const;
    const [nrot, moved] = [(await deriveLevel2(volume, "a", 0.5, { kind: "nrot" })).sweep!, (await deriveLevel2(volume, "a", 0.5, srv, { dealias: true })).sweep!];
    expect(guideComes(volume, url, 0.5, before)).toBe(true);
    expect(guideCompared(volume, 0.5)).toBe(false);
    let asked = 0;
    const load = async () => {
      asked++;
      return guide(true);
    };
    expect(await Promise.all([bringGuide(volume, url, 0.5, { load }), bringGuide(volume, url, 0.5, { load })])).toEqual([true, true]);
    expect(asked).toBe(1);
    expect(guideComes(volume, url, 0.5, before)).toBe(false);
    expect(guideCompared(volume, 0.5)).toBe(true);
    const after = (await unfoldedVelocity(volume, 0.5)).sweep!;
    const [a, b] = [gateValues(before), gateValues(after)];
    let up = 0, other = 0;
    for (let i = 0; i < a.length; i++) {
      if (Number.isNaN(a[i]!)) continue;
      const patch = i % before.nGates > 60 && i % before.nGates < 90;
      if (Math.abs(b[i]! - a[i]!) <= 1) continue;
      if (patch) up++;
      else other++;
    }
    expect(up).toBeGreaterThan(100);
    expect(other).toBe(0);
    expect((await deriveLevel2(volume, "a", 0.5, { kind: "nrot" })).sweep!.data).not.toEqual(nrot.data);
    expect((await deriveLevel2(volume, "a", 0.5, srv, { dealias: true })).sweep!.data).not.toEqual(moved.data);
    expect((await cutParts(volume, 0.5, ["VEL"])).cut!.VEL!.data).toEqual(after.data);
    // Folded velocity stays as the radar gave it.
    const raw = (await deriveLevel2(volume, "a", 0.5, srv)).sweep!;
    expect((await deriveLevel2(RadarVolume.of(file), "b", 0.5, srv)).sweep!.data).toEqual(raw.data);
  });

  it.each([
    ["agree", true, async () => guide(false)],
    ["aren't there", false, async () => null],
    ["are another scan's", false, async () => ({ ...guide(true), elevation: 0.9 })],
  ])("leaves everything alone when they %s", async (_, compared, load) => {
    const volume = RadarVolume.of(file);
    const before = (await unfoldedVelocity(volume, 0.5)).sweep!;
    expect(await bringGuide(volume, url, 0.5, { load })).toBe(false);
    expect((await unfoldedVelocity(volume, 0.5)).sweep!.data).toEqual(before.data);
    expect(guideComes(volume, url, 0.5, before)).toBe(false);
    expect(guideCompared(volume, 0.5)).toBe(compared);
  });

  it("are asked for before the scan is there, when it's known which ones", async () => {
    const { time } = await RadarVolume.of(file).tilt("VEL", null);
    for (const [ahead, tilts] of [[{ time, elevation: 0.5 }, 1], [{ time: time - 60_000, elevation: 0.5 }, 2]] as const) {
      const asked: number[] = [];
      const load = async (_: string, t: { time: number }) => (asked.push(t.time), guide(true));
      expect(await bringGuide(RadarVolume.of(file), url, 0.5, { ahead, load })).toBe(true);
      expect(asked[0]).toBe(ahead.time);
      // Another scan's after all: the right one is asked for then.
      expect(asked).toHaveLength(tilts);
    }
  });

  it("aren't waited for when the picture isn't torn", async () => {
    expect(await guideHelps(RadarVolume.of(file), url, 0.5)).toBe(false);
  });

  it("are asked for again by the next one when that failed", async () => {
    for (const ahead of [null, { time: (await RadarVolume.of(file).tilt("VEL", null)).time, elevation: 0.5 }]) {
      const volume = RadarVolume.of(file);
      const before = (await unfoldedVelocity(volume, 0.5)).sweep!;
      const lost = () => Promise.reject(new TypeError("Failed to fetch"));
      await expect(bringGuide(volume, url, 0.5, { ahead, load: lost })).rejects.toThrow("Failed to fetch");
      expect(guideComes(volume, url, 0.5, before)).toBe(true);
      expect(await bringGuide(volume, url, 0.5, { load: async () => guide(true) })).toBe(true);
    }
  });

  it("change the debris of a tilt when they come for one above it", async () => {
    // The tilt above has the debris, but its wind turns only in the weather service's velocity.
    const s = storm();
    const [tx, ty] = xyOf(210.25, 40);
    const above = (side: boolean) => polarSweep((a, km) => {
      const [x, y] = xyOf(a, km);
      return km < 150 ? (15 * Math.cos((a - 60) * DEG) + (side && a > 210.25 && Math.hypot(x - tx, y - ty) < 1 ? 70 : 0)) * KT : null;
    }, -250, 250, 0.97, { gates: 1192, start: 0.25, elevation: 1.3 });
    const tilts = { VEL: [{ ...s.vel, nyquist: new Float32Array(720).fill(90 * KT) }, { ...above(false), nyquist: new Float32Array(720).fill(35 * KT) }], REF: s.ref, RHO: s.rho, ZDR: s.zdr, SW: s.sw } as Record<string, Sweep | Sweep[]>;
    const volume = {
      version: 1,
      use: <T>(work: () => Promise<T>) => work(),
      tilt: async (m: string, angle: number) => ({ sweep: m === "VEL" ? (tilts.VEL as Sweep[])[Number(angle > 1)] : { ...(tilts[m] as Sweep), elevation: angle }, cuts: [{ angle: 0.5 }, { angle: 1.3 }], complete: true, over: true }),
    } as unknown as RadarVolume;
    const seen = async () => (await deriveLevel2(volume, "two tilts", 0.5, { kind: "tds" })).marks!.map((m) => m.tilts);
    expect(await seen()).toEqual([[0.5]]);
    expect(await bringGuide(volume, url, 1.3, { load: async () => above(true) })).toBe(true);
    expect(await seen()).toEqual([[0.5, 1.3]]);
  });

  it("waits for the end of a scan that's still being made", async () => {
    const volume = RadarVolume.of(file);
    let asked = 0;
    const load = async () => (asked++, guide(true));
    await expect(bringGuide(volume, url, 0.5, { live: true, load })).rejects.toThrow("isn't over");
    expect(asked).toBe(0);
    // More of it later: then it's asked for.
    expect(await bringGuide(volume, url, 0.5, { load })).toBe(true);
  });

  it("comes for scans the weather service has one of", () => {
    const volume = RadarVolume.of(file);
    const time = Date.UTC(2026, 9, 19, 18, 15, 35);
    expect(guideComes(volume, url, 0.5, { time, elevation: 0.5 })).toBe(true);
    expect(guideComes(volume, url, 0.5, null)).toBe(false);
    expect(guideComes(volume, url, 6.4, { time, elevation: 6.4 })).toBe(false);
    expect(guideComes(volume, url, 0.5, { time: Date.UTC(2013, 4, 20), elevation: 0.5 })).toBe(false);
  });
});

describe("which first picture waits for the weather service's folds", () => {
  const scan = (vcp: number, time: number) => ({ tilt: async (_: string, angle: number | null) => (angle === null ? { vcp, time, cuts: [], sweep: null } : null) }) as unknown as RadarVolume;
  const url = "https://unidata-nexrad-level2.s3.amazonaws.com/2026/01/24/KARX/KARX20260124_003954_V06";
  const then = Date.UTC(2026, 0, 24, 0, 39, 54);

  it("is one that's still torn, but not on a slow computer", async () => {
    // Once around the radar the wind grows by a whole fold: wherever that's put, there's a long step.
    const wind = (az: number) => (az * 50) / 360 - 25;
    const sweep = { ...polarSweep((az, km) => (km < 150 ? wind(az) * KT : null), -100, 100, 1), nyquist: new Float32Array(720).fill(25 * KT), time: then };
    const volume = () => ({ version: 1, use: <T>(work: () => Promise<T>) => work(), tilt: async () => ({ sweep, cuts: [{ angle: 0.5 }], complete: true, over: true }) }) as unknown as RadarVolume;
    expect(await guideHelps(volume(), url, 0.5)).toBe(true);
    let clock = 0;
    const time = vi.spyOn(performance, "now").mockImplementation(() => (clock += 1000));
    expect(await guideHelps(volume(), url, 0.5)).toBe(false);
    time.mockRestore();
  });

  it("is a slow scan's, when they're up already", async () => {
    expect(await guideDecides(scan(31, then), url, 0.5)).toEqual({ time: then, elevation: 0.5 });
    expect(await guideDecides(scan(34, then), url, 1.3)).toEqual({ time: then, elevation: 1.3 });
    expect(await guideDecides(scan(35, then), url, 0.5)).toBeNull();
    expect(await guideDecides(scan(212, then), url, 0.5)).toBeNull();
    // Only just made: they'd take too long. And from before there were any.
    expect(await guideDecides(scan(31, Date.now()), url, 0.5)).toBeNull();
    expect(await guideDecides(scan(31, Date.UTC(2019, 1, 27)), url, 0.5)).toBeNull();
  });
});

describe("several parts of one cut, for radar layers", () => {
  const file = (name: string) => new Uint8Array(readFileSync(join(__dirname, "__fixtures__", name)));

  it("gives each part asked for as it's decoded, and rotation unrounded", async () => {
    const volume = RadarVolume.of(file("KTLX_cut1_V06"));
    const { cut, cuts } = await cutParts(volume, 0.5, ["REF", "ROT", "RHO", "ZDR"]);
    const direct = (m: "REF" | "VEL" | "RHO" | "ZDR") => parseLevel2(file("KTLX_cut1_V06"), m, 0.5).sweep!;
    const vel = unfoldSweep(direct("VEL"));
    // Compared as bytes: going through millions of numbers one by one takes seconds.
    const bytes = (a: ArrayBufferView) => Buffer.from(a.buffer, a.byteOffset, a.byteLength);
    const same = (a: Sweep, b: Sweep) => a.nGates === b.nGates && bytes(a.azStart).equals(bytes(b.azStart)) && bytes(a.table).equals(bytes(b.table)) && bytes(a.data).equals(bytes(b.data));
    expect(same(cut!.VEL!, vel)).toBe(true);
    expect(bytes(cut!.ROT!).equals(bytes(nrotField(vel)))).toBe(true);
    for (const m of ["REF", "RHO", "ZDR"] as const) expect([m, same(cut![m]!, direct(m))]).toEqual([m, true]);
    expect(cuts.length).toBeGreaterThan(0);
    // Its own arrays each time: the caller moves them to another thread.
    const again = (await cutParts(volume, 0.5, ["REF", "ROT"])).cut!;
    expect(again.RHO).toBeUndefined();
    for (const k of ["REF", "VEL"] as const) expect(again[k]!.data.buffer).not.toBe(cut![k]!.data.buffer);
    expect(again.ROT!.buffer).not.toBe(cut!.ROT!.buffer);
  });
  it("waits for the wind of a volume that's still being scanned", async () => {
    // The lowest tilt is scanned twice: rain first (seven records with the scan pattern), then the wind.
    const bytes = file("KTLX_cut1_V06");
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const pieces: Uint8Array[] = [];
    for (let from = 0, to = VOLUME_HEADER; to < bytes.length; from = to) {
      to += 4 + recordSize(dv, to);
      pieces.push(bytes.subarray(from, to));
    }
    const shelf = new VolumeShelf({ get: async (url) => new Response(pieces[Number(url)] as BodyInit) });
    const urls = pieces.map((_, i) => `${i}`);
    const after = async (n: number, parts: CutPart[]) => {
      const { cut, complete } = await cutParts(shelf.live(urls.slice(0, n)), 0.5, parts);
      return { rain: cut!.REF.nRadials, wind: cut!.VEL?.nRadials ?? 0, complete };
    };
    expect(await after(5, ["REF", "ROT"])).toEqual({ rain: 480, wind: 0, complete: false });
    expect(await after(7, ["REF"])).toEqual({ rain: 720, wind: 0, complete: true });
    expect(await after(7, ["REF", "ROT"])).toEqual({ rain: 720, wind: 0, complete: false });
    expect(await after(8, ["REF", "ROT"])).toEqual({ rain: 720, wind: 120, complete: false });
  });
  it("leaves out what the volume doesn't have", async () => {
    const volume = RadarVolume.of(await gunzipIfNeeded(file("KTLX20050510_000351_cut12.gz")));
    const { cut } = await cutParts(volume, 0.5, ["REF", "VEL", "RHO", "ZDR"], { lat: 35.333, lon: -97.278 });
    expect(Object.keys(cut!).sort()).toEqual(["REF", "VEL"]);
    expect((await cutParts(volume, 9, ["REF"], { lat: 35.333, lon: -97.278 })).cut).toBeNull();
  });
});
