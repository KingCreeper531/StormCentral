import { afterEach, describe, expect, it } from "vitest";
import { messySweep, same } from "@/lib/stormy/kernels/reference/sweeps";
import { useEngine as run } from "@/lib/stormy/runtime";
import { dealiasSweep, gatePlaces, unfoldVolume, unfoldVolumeWithWind, type MeanWind } from "./dealias";
import { polarOf, type Sweep } from "./sweep";
import { rankine, random } from "./test-sweeps";
import { readVolume } from "./test-volumes";

const KT = 1.943844;
const DEG = Math.PI / 180;
afterEach(() => run());

const valueAt = (s: Sweep, i: number) => s.table[s.data[i]!]!;
const middle = (s: Sweep, r: number) => (s.azStart[r]! + s.azWidth[r]! / 2) % 360;

/** The mean wind along the beam at a gate, knots. */
function along(w: MeanWind, s: Sweep, places: ReturnType<typeof gatePlaces>, r: number, g: number) {
  const h = Math.min(19.999, Math.max(0, places.height[g]!));
  const k = Math.floor(h);
  const f = h - k;
  const az = middle(s, r) * DEG;
  return ((w.east[k]! * (1 - f) + w.east[k + 1]! * f) * Math.sin(az) + (w.north[k]! * (1 - f) + w.north[k + 1]! * f) * Math.cos(az)) * places.flat[g]!;
}

/** Share of a sweep's gates with data for which `bad` holds, among those `where` picks (azimuth, km along the ground). */
function share(s: Sweep, where: (az: number, km: number) => boolean, bad: (value: number, r: number, g: number) => boolean) {
  const { ground } = gatePlaces(s);
  let n = 0, wrong = 0;
  for (let r = 0; r < s.nRadials; r++)
    for (let g = 0; g < s.nGates; g++) {
      const v = valueAt(s, r * s.nGates + g);
      if (Number.isNaN(v) || !where(middle(s, r), ground[g]!)) continue;
      n++;
      if (bad(v, r, g)) wrong++;
    }
  return { share: wrong / n, n };
}

/** The same winds folded again at a part of their Nyquist velocity. */
function foldedAgain(unfolded: Sweep[], raw: Sweep[], part: number): Sweep[] {
  return unfolded.map((s, q) => {
    const nyquist = raw[q]!.nyquist!.map((v) => v * part);
    const table = raw[q]!.table;
    const data = new Uint8Array(s.data.length);
    for (let i = 0; i < data.length; i++) {
      if (s.data[i]! < 2) {
        data[i] = s.data[i]!;
        continue;
      }
      const vn = nyquist[(i / s.nGates) | 0]!;
      const v = valueAt(s, i);
      data[i] = Math.round(((v - 2 * vn * Math.round(v / (2 * vn))) / KT) * 2) + 129;
    }
    return { ...raw[q]!, data, nyquist, table };
  });
}

describe("unfolding a whole volume", () => {
  it("puts the area beside the Beauregard tornado back (KMXX, March 3, 2019)", () => {
    // Through the tornado's rotation the folded area north of it hangs together with the winds around it.
    const raw = readVolume("beauregard");
    const { sweeps, wind } = unfoldVolumeWithWind(raw);
    // The 40 km around 32.51 N 85.33 W.
    const { km, az } = polarOf(raw[0]!, 32.51, -85.33);
    const [cx, cy] = [km * Math.sin(az * DEG), km * Math.cos(az * DEG)];
    const box = (a: number, k: number) => Math.abs(k * Math.sin(a * DEG) - cx) < 20 && Math.abs(k * Math.cos(a * DEG) - cy) < 20;
    const off = (list: Sweep[]) => list.map((s, q) => {
      const places = gatePlaces(s);
      return share(s, box, (v, r, g) => Math.abs(v - along(wind!, s, places, r, g)) > raw[q]!.nyquist![r]!);
    });
    const tilts = raw.map((s) => s.elevation);
    const alone = off(raw.map(dealiasSweep));
    const together = off(sweeps);
    expect(alone[tilts.indexOf(5.1)]!.share).toBeGreaterThan(0.25);
    for (const t of together) {
      expect(t.n).toBeGreaterThan(8000);
      expect(t.share).toBeLessThan(0.01);
    }
    // That day's wind 3 km up, as the radars around measured it: about 28 m/s from the west-southwest.
    expect(Math.abs(wind!.east[3]! / KT - 28)).toBeLessThan(8);
    expect(Math.abs(wind!.north[3]! / KT - 12)).toBeLessThan(8);
  });

  it("lets the August 2020 derecho blow toward the radar it was heading for (KDVN)", () => {
    const raw = readVolume("derecho");
    // West of the radar, where the storm came from.
    const west = (az: number, km: number) => az > 255 && az < 290 && km > 70 && km < 120;
    const away = (v: number) => v > 5 * KT;
    expect(share(dealiasSweep(raw[0]!), west, away).share).toBeGreaterThan(0.4);
    const sweeps = unfoldVolume(raw);
    for (const s of sweeps.slice(0, 2)) expect(share(s, west, away).share).toBeLessThan(0.02);
    // Its core: over 50 m/s, more than twice the 21 m/s the radar can tell at once.
    expect(share(sweeps[0]!, west, (v) => v < -50 * KT).share).toBeGreaterThan(0.05);
  });

  it("keeps a storm that stands alone going with the wind (KGLD, May 17, 2019)", () => {
    const raw = readVolume("goodland");
    const back = (list: Sweep[]) => list.map((s) => share(s, () => true, (v) => v < -5 * KT).share);
    expect(Math.max(...back(raw.map(dealiasSweep)))).toBeGreaterThan(0.5);
    for (const x of back(unfoldVolume(raw))) expect(x).toBeLessThan(0.03);
  });

  it("doesn't smooth a tornado's rotation away (KTLX, May 20, 2013)", () => {
    // What it says with the radar's own Nyquist velocity is the answer to find again at 85% of it.
    const raw = readVolume("moore");
    const known = unfoldVolume(raw);
    const again = foldedAgain(known, raw, 0.85);
    const wrong = (list: Sweep[]) => {
      let n = 0, bad = 0;
      list.forEach((s, q) => {
        for (let i = 0; i < s.data.length; i++) {
          if (raw[q]!.data[i]! < 2) continue;
          n++;
          if (Math.abs(valueAt(s, i) - valueAt(known[q]!, i)) > 5) bad++;
        }
      });
      return bad / n;
    };
    const found = unfoldVolume(again);
    expect(wrong(found)).toBeLessThan(0.005);
    expect(wrong(found)).toBeLessThan(wrong(again.map(dealiasSweep)) / 4);
    // The strongest difference between the winds away and toward, about 50 m/s, on the lowest tilts.
    const spread = (s: Sweep) => {
      const v = Array.from(s.data, (l) => s.table[l]!).filter((x) => !Number.isNaN(x)).sort((a, b) => a - b);
      return (v[Math.floor(v.length * 0.999)]! - v[Math.floor(v.length * 0.001)]!) / KT;
    };
    for (const q of [0, 1, 2]) {
      expect(spread(known[q]!)).toBeGreaterThan(45);
      expect(Math.abs(spread(found[q]!) - spread(known[q]!))).toBeLessThan(2);
    }
  });

  it("finds a made-up storm's winds, with a rotation that jumps by over a fold", () => {
    const VN = 24;
    const rnd = random(11);
    const twister = rankine(60, 50, 1.2, 45);
    const truth: Float32Array[] = [];
    const raw = [0.5, 0.9, 1.3, 1.8, 2.4, 3.1, 4].map((elevation): Sweep => {
      const [nRadials, nGates] = [360, 440];
      const table = Float32Array.from({ length: 256 }, (_, l) => (l < 2 ? NaN : ((l - 129) / 2) * KT));
      const s = { lat: 35, lon: -97, heightM: 300, time: 0, elevation, nRadials, nGates, firstGateKm: 2.125, gateKm: 0.25, azStart: Float32Array.from({ length: nRadials }, (_, r) => r), azWidth: new Float32Array(nRadials).fill(1), table, special: [], nyquist: new Float32Array(nRadials).fill(VN * KT), data: new Uint8Array(nRadials * nGates) };
      const { ground, height } = gatePlaces(s);
      const known = new Float32Array(nRadials * nGates).fill(NaN);
      for (let r = 0; r < nRadials; r++)
        for (let g = 0; g < nGates; g++) {
          if (rnd() < 0.05) continue;
          // From the south at the ground, 45 m/s from the west 8 km up.
          const [az, up] = [(r + 0.5) * DEG, Math.min(8, height[g]!)];
          const v = 6 * up * Math.sin(az) + (18 - up) * Math.cos(az) + twister(r + 0.5, ground[g]!) + rnd() * 2 - 1;
          known[r * nGates + g] = v * KT;
          s.data[r * nGates + g] = Math.round((v - 2 * VN * Math.round(v / (2 * VN))) * 2) + 129;
        }
      truth.push(known);
      return s;
    });
    const { sweeps, wind } = unfoldVolumeWithWind(raw);
    let n = 0, bad = 0, core = 0, coreBad = 0;
    sweeps.forEach((s, q) => {
      const { ground } = gatePlaces(s);
      for (let i = 0; i < s.data.length; i++) {
        const want = truth[q]![i]!;
        if (Number.isNaN(want)) continue;
        const [r, g] = [(i / s.nGates) | 0, i % s.nGates];
        const wrong = Math.abs(valueAt(s, i) - want) > 2;
        const near = Math.hypot(ground[g]! * Math.sin((r + 0.5) * DEG) - 50 * Math.sin(60 * DEG), ground[g]! * Math.cos((r + 0.5) * DEG) - 50 * Math.cos(60 * DEG)) < 5;
        n++;
        if (wrong) bad++;
        if (near) core++;
        if (near && wrong) coreBad++;
      }
    });
    expect(bad / n).toBeLessThan(0.001);
    expect(core).toBeGreaterThan(2000);
    expect(coreBad / core).toBeLessThan(0.02);
    for (const k of [1, 2, 3, 4]) {
      expect(Math.abs(wind!.east[k]! / KT - 6 * k)).toBeLessThan(4);
      expect(Math.abs(wind!.north[k]! / KT - (18 - k))).toBeLessThan(4);
    }
  });

  it("gives the same to the last bit with and without WebAssembly", { timeout: 60_000 }, () => {
    const messy = (seed: number, gates: number[]) => gates.map((n, i) => ({ ...messySweep(seed + i, { gates: n, radials: i ? 360 : 720, nyquist: 20 + 3 * i, mixed: i % 2 ? 0.1 : 0, lost: 0.03, holes: 0.1 }), elevation: 0.5 + 0.7 * i }));
    for (const raw of [readVolume("beauregard"), readVolume("goodland"), messy(40, [900, 700, 500]), messy(50, [300])]) {
      const [a, b] = (["wasm", "js"] as const).map((engine) => {
        run(engine);
        return unfoldVolumeWithWind(raw);
      });
      a!.sweeps.forEach((s, q) => {
        same(b!.sweeps[q]!.data, s.data, `tilt ${q}`);
        same(b!.sweeps[q]!.table, s.table, `scale ${q}`);
      });
      same(b!.wind!.east, a!.wind!.east, "wind to the east");
      same(b!.wind!.north, a!.wind!.north, "wind to the north");
    }
  });

  it("copes with tilts that carry nothing, no Nyquist velocity or radials that point nowhere", () => {
    expect(unfoldVolumeWithWind([])).toEqual({ sweeps: [], wind: null });
    const s = messySweep(3, { radials: 360, gates: 400 });
    const bare = { ...s, nyquist: undefined };
    expect(unfoldVolume([bare])[0]).toBe(bare);
    const empty = { ...s, elevation: 1, data: new Uint8Array(s.data.length) };
    const lost = { ...s, elevation: 2, azStart: s.azStart.map((a, r) => (r % 5 ? a : [NaN, -400, 1e9, Infinity][r % 4]!)) };
    for (const engine of ["wasm", "js"] as const) {
      run(engine);
      const out = unfoldVolume([bare, s, empty, lost]);
      expect(out).toHaveLength(4);
      expect(out[0]).toBe(bare);
      expect(out[2]).toBe(empty);
      // Only whole folds are added.
      out.forEach((o, q) => {
        const from = [bare, s, empty, lost][q]!;
        for (let i = 0; i < o.data.length; i += 7) {
          const [x, y] = [valueAt(o, i), from.table[from.data[i]!]!];
          if (Number.isNaN(y)) expect(Number.isNaN(x)).toBe(true);
          else if (from.nyquist) expect(Math.abs((x - y) / (2 * from.nyquist[(i / from.nGates) | 0]!) - Math.round((x - y) / (2 * from.nyquist[(i / from.nGates) | 0]!)))).toBeLessThan(0.03);
        }
      });
    }
  });
});
