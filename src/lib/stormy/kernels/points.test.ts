import { afterEach, describe, expect, it } from "vitest";
import { azimuthIndex, slantRange, type Sweep } from "@/lib/pro/nexrad/sweep";
import { BUILTIN_PALETTES, paletteScale } from "@/lib/pro/palettes";
import { DECODED_SCALES, scaleColor } from "@/lib/pro/scales";
import { focusFromRadar, MAX_FILL_KM, MAX_POINTS, type VolumeOptions, type VolumePoints } from "@/lib/pro/volume3d";
import { volumePoints as pointsNow } from "@/lib/pro/volume-points";
import { useEngine } from "../runtime";
import { BEAM_DEG, beamPosition, dice, madeUpVolume, same, spot } from "./volume.fixture";

// The points as they were made in plain TypeScript, before Stormy.

const DEG = Math.PI / 180;

/** The gates of each sweep near the spot (and the filled gaps above them), as `visit(x, y, z, size, value)` calls. Returns how many there were. */
function walk(sweeps: readonly Sweep[], o: VolumeOptions, stride: number, visit: ((x: number, y: number, z: number, size: number, value: number) => void) | null): number {
  let n = 0;
  const r2 = o.radiusKm * o.radiusKm;
  const emit = (x: number, y: number, z: number, size: number, v: number) => {
    n++;
    visit?.(x, y, z, size, v);
  };
  // The tilt above each one, for filling (its azimuth lookup made once).
  const above = o.fill ? sweeps.map((_, i) => sweeps[i + 1]) : [];
  const luts = new Map<Sweep, Int32Array>();
  const lut = (s: Sweep) => {
    let l = luts.get(s);
    if (!l) luts.set(s, (l = azimuthIndex(s)));
    return l;
  };
  sweeps.forEach((s, si) => {
    const f = focusFromRadar(s, o.focus);
    const dist = Math.hypot(f.x, f.y);
    const zRadar = s.heightM / 1000;
    // Gates within reach of the circle, by ground range.
    const nearKm = Math.max(0, dist - o.radiusKm);
    const farKm = dist + o.radiusKm;
    const ground = new Float32Array(s.nGates);
    const height = new Float32Array(s.nGates);
    let g0 = s.nGates;
    let g1 = -1;
    for (let g = 0; g < s.nGates; g++) {
      const p = beamPosition(s.firstGateKm + g * s.gateKm, s.elevation);
      ground[g] = p.ground;
      height[g] = p.height;
      if (p.ground >= nearKm && p.ground <= farKm) {
        if (g < g0) g0 = g;
        g1 = g;
      }
    }
    if (g1 < g0) return;
    const up = above[si];
    const upLut = up ? lut(up) : null;
    // Radials pointing at the circle (all of them when the radar is inside it).
    const half = dist > o.radiusKm ? Math.asin(o.radiusKm / dist) / DEG + 1 : 180;
    const focusAz = (Math.atan2(f.x, f.y) / DEG + 360) % 360;
    for (let i = 0; i < s.nRadials; i += stride) {
      const az = s.azStart[i]! + s.azWidth[i]! / 2;
      const off = Math.abs(((az - focusAz + 540) % 360) - 180);
      if (off > half) continue;
      const sin = Math.sin(az * DEG);
      const cos = Math.cos(az * DEG);
      const wideRad = s.azWidth[i]! * stride * DEG;
      const row = i * s.nGates;
      const upRadial = upLut ? upLut[Math.floor((((az % 360) + 360) % 360) * 10) % 3600]! : -1;
      for (let g = g0; g <= g1; g += stride) {
        const v = s.table[s.data[row + g]!]!;
        if (!(v >= o.threshold)) continue;
        const x = ground[g]! * sin - f.x;
        const y = ground[g]! * cos - f.y;
        if (x * x + y * y > r2) continue;
        const size = Math.max(s.gateKm * stride, ground[g]! * wideRad);
        const z = zRadar + height[g]!;
        emit(x, y, z, size, v);
        // The same spot on the tilt above: fill between when it has echo too.
        if (!up || upRadial < 0) continue;
        const slant = slantRange(ground[g]!, up.elevation);
        const ug = Math.round((slant - up.firstGateKm) / up.gateKm);
        if (!(ug >= 0 && ug < up.nGates)) continue;
        const uv = up.table[up.data[upRadial * up.nGates + ug]!]!;
        if (!(uv >= o.threshold)) continue;
        const dz = beamPosition(slant, up.elevation).height + up.heightM / 1000 - z;
        const depth = Math.max(0.25, ground[g]! * BEAM_DEG * DEG);
        if (!(dz > depth) || dz > MAX_FILL_KM) continue;
        const steps = Math.ceil(dz / depth);
        for (let k = 1; k < steps; k++) emit(x, y, z + (dz * k) / steps, size, v + ((uv - v) * k) / steps);
      }
    }
  });
  return n;
}

/** The volume's echo at or above the threshold within the circle around the spot. */
function volumePoints(sweeps: readonly Sweep[], o: VolumeOptions): VolumePoints {
  const max = o.maxPoints ?? MAX_POINTS;
  let stride = 1;
  let count = walk(sweeps, o, 1, null);
  // Thinning both ways divides the count by about stride².
  while (count > max && stride < 8) {
    stride *= 2;
    count = walk(sweeps, o, stride, null);
  }
  const positions = new Float32Array(count * 3);
  const colors = new Uint8Array(count * 3);
  const sizes = new Float32Array(count);
  const values = new Float32Array(count);
  let k = 0;
  walk(sweeps, o, stride, (x, y, z, size, v) => {
    if (k >= count) return;
    positions[k * 3] = x;
    positions[k * 3 + 1] = y;
    positions[k * 3 + 2] = z;
    const c = scaleColor(o.scale, v) ?? [128, 128, 128];
    colors.set(c, k * 3);
    sizes[k] = size;
    values[k] = v;
    k++;
  });
  const first = sweeps[0];
  const r = first ? focusFromRadar(first, o.focus) : { x: 0, y: 0 };
  return { positions, colors, sizes, values, count: k, stride, radar: { x: -r.x, y: -r.y, z: (first?.heightM ?? 0) / 1000 } };
}

describe.each(["wasm", "js"] as const)("the 3D points as %s", { timeout: 60_000 }, (engine) => {
  afterEach(() => useEngine());
  const scale = DECODED_SCALES.ref;

  it("are the ones plain TypeScript made, bit for bit", () => {
    useEngine(engine);
    let filled = 0;
    for (const [seed, at] of [[1, spot(9, 4)], [2, spot(-6, 21)], [3, spot(0, 0)], [4, spot(40, 0)]] as const) {
      const v = madeUpVolume(seed);
      for (const [radiusKm, threshold, fill] of [[8, 25, true], [20, 0, true], [30, -40, false], [30, 60, true]] as const) {
        const o = { focus: at, radiusKm, threshold, fill, scale };
        const now = pointsNow(v, o);
        same(now, volumePoints(v, o));
        if (fill) filled += now.count;
      }
    }
    expect(filled).toBeGreaterThan(20_000);
  });

  it("are the same thinned out, down to where thinning stops", () => {
    useEngine(engine);
    const v = madeUpVolume(5);
    const strides = new Set<number>();
    for (const maxPoints of [0, 1, 40, 500, 3000, 9000, 20_000, 200_000]) {
      const o = { focus: spot(4, 4), radiusKm: 25, threshold: 5, fill: true, scale, maxPoints };
      const now = pointsNow(v, o);
      strides.add(now.stride);
      same(now, volumePoints(v, o), `at most ${maxPoints}`);
    }
    expect([...strides].sort()).toEqual([1, 2, 4, 8]);
  });

  it("have the same colors on any scale", () => {
    useEngine(engine);
    const v = madeUpVolume(6);
    const d = dice(8);
    const color = () => `#${Math.floor(d.next() * 0x1000000).toString(16).padStart(6, "0")}`;
    const stops = (n: number) => Array.from({ length: n }, () => ({ value: d.pick([d.between(-40, 90), Math.round(d.between(-40, 90)), 20]), color: color() })).sort((a, b) => a.value - b.value);
    const scales: VolumeOptions["scale"][] = [
      scale,
      ...BUILTIN_PALETTES.slice(0, 2).map((p) => paletteScale("ref", p)),
      { ...scale, stops: [] },
      { ...scale, stops: [], clearBelow: false },
      ...[1, 2, 3, 9, 40, 200].flatMap((n) => [true, false].map((clearBelow) => ({ ...scale, stops: stops(n), clearBelow }))),
      // One stop far away from the rest.
      { ...scale, stops: [...stops(30), { value: 1e9, color: color() }] },
    ];
    for (const [i, s] of scales.entries()) {
      const o = { focus: spot(5, 2), radiusKm: 18, threshold: -33, fill: true, scale: s };
      same(pointsNow(v, o), volumePoints(v, o), `scale ${i}`);
    }
  });

  it("are the same for odd and damaged volumes", () => {
    useEngine(engine);
    const odd: Record<string, Sweep[]> = {
      "nothing at all": [],
      "one tilt": madeUpVolume(5, { elevations: [0.5] }),
      "16-bit levels": madeUpVolume(6, { wide: true }),
      "a scale of 0": madeUpVolume(7, { scale: 0 }),
      "a scale below 0": madeUpVolume(7, { scale: -2 }),
      "a scale that isn't a number": madeUpVolume(8, { scale: NaN }),
      "tilts in a jumble": madeUpVolume(9, { elevations: [4, 0.5, 0.5, 9, 2.4, 19.5] }),
      "a beam past straight up": madeUpVolume(10, { elevations: [0.5, 60, 89.9, 90.2, 359.9] }),
      "an angle that isn't a number": madeUpVolume(11, { elevations: [0.5, NaN, 2.4] }),
      "gates of no length": madeUpVolume(12, { gateKm: 0 }),
      "most radials gone": madeUpVolume(13, { radials: 25 }),
      "no radials": madeUpVolume(14, { radials: 0 }),
      "a radar that goes up": madeUpVolume(15).map((s, i) => ({ ...s, heightM: 1100 + 400 * (i % 3) })),
      "a height that isn't a number": madeUpVolume(17).map((s, i) => ({ ...s, heightM: i ? NaN : 1100 })),
      "radials that point nowhere": madeUpVolume(18).map((s) => ({ ...s, azStart: s.azStart.map((a, i) => (i % 9 ? a : NaN)) })),
    };
    for (const [name, v] of Object.entries(odd))
      for (const at of [spot(2, 1), spot(15, 9)])
        for (const [threshold, maxPoints] of [[20, undefined], [-33, 4000]] as const) {
          const o = { focus: at, radiusKm: 9, threshold, maxPoints, fill: true, scale };
          same(pointsNow(v, o), volumePoints(v, o), name);
        }
  });
});
