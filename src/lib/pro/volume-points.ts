/**
 * Makes the 3D view's points: every gate of a volume within a circle around a
 * spot, where the beam really is (see volume3d.ts), and the gaps between tilts
 * filled in. The math is in Stormy (../stormy/kernels/points.stormy). Pure;
 * runs in isosurface.worker.ts.
 */
import { points } from "../stormy/kernels/points";
import { azimuthIndex, type Sweep } from "./nexrad/sweep";
import { focusFromRadar, MAX_POINTS, type VolumeOptions, type VolumePoints } from "./volume3d";

const DEG = Math.PI / 180;

/** A color scale in parts, the way `paint` in kernels/points.stormy reads it: under the scale, between each two stops, over it, and no color at all. */
function partsOf(scale: VolumeOptions["scale"]) {
  const none = [128, 128, 128];
  const stops = scale.stops.map((s) => ({ value: s.value, rgb: [1, 3, 5].map((i) => parseInt(s.color.slice(i, i + 2), 16)) }));
  const [first, last] = [stops[0], stops.at(-1)];
  const parts = [
    { low: 0, high: Infinity, from: first && !scale.clearBelow ? first.rgb : none },
    ...stops.slice(1).map((b, i) => ({ low: stops[i]!.value, high: b.value, from: stops[i]!.rgb, to: b.rgb })),
    { low: 0, high: Infinity, from: last?.rgb ?? none },
    { low: 0, high: Infinity, from: none },
  ] as { low: number; high: number; from: number[]; to?: number[] }[];
  const bottom = first?.value ?? Infinity;
  const per = first && last ? 1024 / (last.value - bottom || 1) : 1;
  const start = new Int32Array(1026);
  // Each slice begins with the part for the slice before it, so that rounding can't put a value past its own.
  for (let b = 0, i = 1; b < start.length; b++) {
    while (i < stops.length && stops[i]!.value < bottom + (b - 1) / per) i++;
    start[b] = i;
  }
  let most = 0;
  for (let b = 0; b < start.length; b++) most = Math.max(most, (start[b + 3] ?? stops.length) - start[b]!);
  return {
    bottom,
    low: Float64Array.from(parts, (p) => p.low),
    wide: Float64Array.from(parts, (p) => (p.to && p.high - p.low) || 1),
    high: Float64Array.from(parts, (p) => p.high),
    shades: Float64Array.from(parts.flatMap((p) => p.from)),
    change: Float64Array.from(parts.flatMap((p) => p.from.map((c, k) => (p.to ? p.to[k]! - c : 0)))),
    start,
    per,
    most,
  };
}

/** The lowest and the highest level with at least that much. */
function levelsFrom(table: Float32Array, least: number): [number, number] {
  let low = table.length;
  let high = -1;
  for (let i = 0; i < table.length; i++)
    if (table[i]! >= least) {
      if (high < 0) low = i;
      high = i;
    }
  return [low, high];
}

/** A sweep's radials that point at the circle around the spot (all of them when the radar is inside it). */
function aimed(s: Sweep, f: { x: number; y: number }, radiusKm: number) {
  const dist = Math.hypot(f.x, f.y);
  const half = dist > radiusKm ? Math.asin(radiusKm / dist) / DEG + 1 : 180;
  const focusAz = (Math.atan2(f.x, f.y) / DEG + 360) % 360;
  const out: { i: number; az: number }[] = [];
  for (let i = 0; i < s.nRadials; i++) {
    const az = s.azStart[i]! + s.azWidth[i]! / 2;
    if (!(Math.abs(((az - focusAz + 540) % 360) - 180) > half)) out.push({ i, az });
  }
  return out;
}

/** The volume's echo at or above the threshold within the circle around the spot. */
export function volumePoints(sweeps: readonly Sweep[], o: VolumeOptions): VolumePoints {
  const max = o.maxPoints ?? MAX_POINTS;
  return points.run((stormy) => {
    const tilts = sweeps.map((s, i) => {
      const f = focusFromRadar(s, o.focus);
      const dist = Math.hypot(f.x, f.y);
      const antenna = s.heightM / 1000;
      const ground = stormy.hold(new Float32Array(s.nGates));
      const height = stormy.hold(new Float32Array(s.nGates));
      const [from, till] = stormy.gates(s.firstGateKm, s.gateKm, s.elevation, Math.max(0, dist - o.radiusKm), dist + o.radiusKm, ground, height);
      const above = stormy.hold(new Int32Array(s.nGates));
      const lift = stormy.hold(new Float64Array(s.nGates));
      const more = stormy.hold(new Int32Array(s.nGates));
      // The tilt above, to fill the gap between them.
      const up = o.fill ? sweeps[i + 1] : undefined;
      if (up && till >= from) stormy.between(ground, height, antenna, from, till, up.firstGateKm, up.gateKm, up.nGates, up.elevation, up.heightM / 1000, above, lift, more);
      const over = up ? azimuthIndex(up) : null;
      const radials = till < from ? [] : aimed(s, f, o.radiusKm).map(({ i, az }) => ({ i, az, up: over ? over[Math.floor((((az % 360) + 360) % 360) * 10) % 3600] ?? -1 : -1 }));
      return { s, f, antenna, ground, height, from, till, above, lift, more, radials };
    });
    // Each sweep goes in once, without the radials nobody asks for.
    const data = sweeps.map((s, i) => {
      const used = [...tilts[i]!.radials.map((r) => r.i), ...(tilts[i - 1]?.radials ?? []).map((r) => r.up).filter((r) => r >= 0)];
      const from = used.reduce((a, b) => Math.min(a, b), s.nRadials);
      const till = used.reduce((a, b) => Math.max(a, b + 1), from);
      const size = s.data.BYTES_PER_ELEMENT;
      const bytes = new Uint8Array(s.data.buffer, s.data.byteOffset + from * s.nGates * size, (till - from) * s.nGates * size);
      return { bytes: stormy.hold(bytes), wide: size > 1, levels: stormy.hold(s.table), row: (r: number) => (r < 0 ? -1 : (r - from) * s.nGates) };
    });
    const nothing = { bytes: new Uint8Array(0), wide: false, levels: new Float32Array(0), row: () => -1 };
    const cells = (stride: number) => tilts.reduce((n, t) => n + Math.ceil(t.radials.length / stride) * Math.ceil(Math.max(0, t.till - t.from + 1) / stride), 0);
    // Room for as many as are allowed; thinned all the way, whatever is left has to fit.
    const hits = stormy.hold(new Int32Array(Math.min(cells(1), Math.max(max, cells(8) + 8 * tilts.length))));
    /** Every so many-th radial and gate with echo in the circle, or null when that's too many points. */
    const found = (stride: number) => {
      let at = 0;
      let count = 0;
      const kept = [];
      for (const [i, t] of tilts.entries()) {
        const radials = t.radials.filter((r) => r.i % stride === 0);
        if (!radials.length) continue;
        const [low, high] = [data[i]!, data[i + 1] ?? nothing];
        const k = {
          ...t,
          stride,
          first: at,
          n: 0,
          sweep: [low.bytes, low.wide, low.levels] as const,
          row: Int32Array.from(radials, (r) => low.row(r.i)),
          over: [high.bytes, high.wide, high.levels, Int32Array.from(radials, (r) => high.row(r.up))] as const,
          sine: Float64Array.from(radials, (r) => Math.sin(r.az * DEG)),
          cosine: Float64Array.from(radials, (r) => Math.cos(r.az * DEG)),
          width: Float64Array.from(radials, (r) => t.s.azWidth[r.i]! * stride * DEG),
          ends: new Int32Array(radials.length),
        };
        [at, k.n] = stormy.find(...k.sweep, ...levelsFrom(t.s.table, o.threshold), k.row, ...k.over, k.sine, k.cosine, t.ground, t.above, t.more, t.from, t.till, stride, t.f.x, t.f.y, o.radiusKm, o.threshold, at, hits, k.ends);
        count += k.n;
        if (at < 0 || (count > max && stride < 8)) return null;
        kept.push(k);
      }
      return { kept, count, stride };
    };
    // Thinning both ways divides the count by about stride².
    const all = found(1) ?? found(2) ?? found(4) ?? found(8)!;
    const { count, stride } = all;
    const positions = new Float32Array(count * 3);
    const colors = new Uint8Array(count * 3);
    const sizes = new Float32Array(count);
    const values = new Float32Array(count);
    const c = partsOf(o.scale);
    const value = stormy.hold(new Float64Array(Math.max(0, ...all.kept.map((t) => t.n))));
    let k = 0;
    for (const t of all.kept) {
      const end = k + t.n;
      stormy.place(...t.sweep, t.row, ...t.over, t.sine, t.cosine, t.width, t.ground, t.height, t.above, t.lift, t.more, t.f.x, t.f.y, t.antenna, t.s.gateKm * stride, t.first, hits, t.ends, positions.subarray(3 * k, 3 * end), sizes.subarray(k, end), value);
      stormy.paint(value, c.bottom, c.low, c.wide, c.high, c.shades, c.change, c.start, c.per, c.most, values.subarray(k, end), colors.subarray(3 * k, 3 * end));
      k = end;
    }
    const first = tilts[0];
    return { positions, colors, sizes, values, count, stride, radar: { x: -(first?.f.x ?? 0), y: -(first?.f.y ?? 0), z: first?.antenna ?? 0 } };
  });
}
