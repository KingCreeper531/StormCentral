import fs from "node:fs";
import { advectFrames, echoIntensity, motionField, echoCover, downsample, estimateMotion, validCount, meanMotion, cleanMotion } from "/home/user/StormCentral/src/lib/radar/nowcast";
import { motionFactor, kmPerPixel, type Grid } from "/home/user/StormCentral/src/lib/radar/nowcast-view";
import { NOAA_REFLECTIVITY } from "/home/user/StormCentral/src/lib/pro/scales";
const S = NOAA_REFLECTIVITY.stops.map((s) => [s.value, parseInt(s.color.slice(1), 16)] as const);
export function paint(d: Float32Array) {
  const out = new Uint8ClampedArray(d.length * 4);
  for (let i = 0; i < d.length; i++) {
    if (d[i]! < S[0]![0]) continue;
    const c = S[Math.min(S.length - 1, Math.round((d[i]! - S[0]![0])))]![1];
    out[i * 4] = c >> 16; out[i * 4 + 1] = (c >> 8) & 255; out[i * 4 + 2] = c & 255; out[i * 4 + 3] = 255;
  }
  return out;
}
const read = (f: string) => { const b = fs.readFileSync(f); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const pack = (d: Float32Array) => { const o = new Uint8ClampedArray(d.length * 4); for (let i = 0; i < d.length; i++) if (d[i]! > -40) { o[i * 4] = Math.round(d[i]! * 2 + 80); o[i * 4 + 3] = 255; } return o; };
const unpack = (p: Uint8ClampedArray) => { const o = new Float32Array(p.length / 4); for (let i = 0; i < o.length; i++) o[i] = p[i * 4 + 3] ? (p[i * 4]! - 80) / 2 : -999; return o; };
const LE = [15, 30, 45, 60], TH = [20, 35];
const regs = process.argv.slice(2);
for (const reg of regs) {
  const recs = JSON.parse(fs.readFileSync(`data/cases/${reg}.json`, "utf8")).filter((r: any) => !r.missing);
  const why: Record<string, Record<string, number>> = { desktop: {}, phone: {} };
  const wetWhy: Record<string, Record<string, number>> = { desktop: {}, phone: {} };
  const rows: any[] = [];
  for (const r of recs) {
    const p = `data/cases/${reg}/${r.id}`;
    for (const [size, g, a, b] of [["desktop", r.g, ".-15", ".0"], ["phone", r.gp, ".p-15", ".p0"]] as [string, Grid, string, string][]) {
      const old = read(p + a), now = read(p + b);
      const io = echoIntensity(paint(old), g.width, g.height), i1 = echoIntensity(paint(now), g.width, g.height);
      const m = motionField(io, i1, g.width, g.height, motionFactor(g));
      const cov = echoCover(i1);
      const k = m ? "estimate" : cov === 0 ? "no echo at all" : cov < 0.002 ? "too little echo now" : echoCover(io) < 0.002 ? "too little echo before" : "no clear motion";
      why[size]![k] = (why[size]![k] ?? 0) + 1;
      let wet = 0; for (const x of now) if (x >= 20) wet++;
      if (wet / now.length >= 0.0005) wetWhy[size]![k] = (wetWhy[size]![k] ?? 0) + 1;
      if (size !== "desktop" || !r.leads[60]) continue;
      const row: any = { id: r.id, wet: r.wet, est: !!m, speed: 0, c: {} };
      if (m) { const mm = meanMotion(m); row.speed = Math.hypot(mm.u, mm.v) * kmPerPixel(g) / r.gap * 60; row.dir = Math.round((Math.atan2(mm.u, -mm.v) * 180 / Math.PI + 360) % 360); }
      const fr = m ? [...advectFrames(pack(now), g.width, g.height, m, 4, 15 / r.gap)].map(unpack) : null;
      // the middle: the view itself, without the margin
      const mx = Math.round(g.width * 0.115), my = Math.round(g.height * 0.115);
      LE.forEach((l, li) => {
        const t = read(`${p}.${l}`);
        for (const th of TH) {
          const s = [0, 0, 0, 0, 0, 0];
          for (let y = my; y < g.height - my; y++) for (let x = mx; x < g.width - mx; x++) {
            const i = y * g.width + x; const T = t[i]! >= th;
            const P = now[i]! >= th, F = fr ? fr[li]![i]! >= th : P;
            if (T && F) s[0]!++; else if (F) s[1]!++; else if (T) s[2]!++;
            if (T && P) s[3]!++; else if (P) s[4]!++; else if (T) s[5]!++;
          }
          row.c[`${l}/${th}`] = s;
        }
      });
      rows.push(row);
    }
  }
  console.log(`\n=== ${reg}: ${recs.length} random moments`); console.log("all ", JSON.stringify(why)); console.log("rain", JSON.stringify(wetWhy));
  fs.writeFileSync(`work/score-${reg}${process.env.TAG ?? ""}.json`, JSON.stringify(rows));
  const csi = (a: number, b: number, c: number) => a / Math.max(1, a + b + c);
  const use = rows.filter((r) => r.est);
  console.log(`rainy ${rows.length}, with estimate ${use.length}; speed km/h ${use.map((r) => Math.round(r.speed)).join(" ")}`);
  for (const th of TH) for (const l of LE) {
    const sum = [0, 0, 0, 0, 0, 0]; let win = 0, n = 0; const diffs: number[] = [];
    for (const r of use) { const s = r.c[`${l}/${th}`]; if (s[0] + s[1] + s[2] + s[3] + s[4] < 50) continue; s.forEach((v: number, i: number) => (sum[i]! += v)); const d = csi(s[0], s[1], s[2]) - csi(s[3], s[4], s[5]); diffs.push(d); n++; if (d > 0) win++; }
    // bootstrap over moments of the pooled-by-moment mean difference
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const bs = Array.from({ length: 2000 }, () => { let t = 0; for (let i = 0; i < n; i++) t += diffs[Math.floor(rnd() * n)]!; return t / n; }).sort((a, b) => a - b);
    const mean = (f: (s: number[]) => number) => use.filter((r) => { const s = r.c[`${l}/${th}`]; return s[0] + s[1] + s[2] + s[3] + s[4] >= 50; }).reduce((t, r) => t + f(r.c[`${l}/${th}`]), 0) / Math.max(1, n);
    console.log(`>=${th} dBZ +${l}: estimate ${mean((s) => csi(s[0]!, s[1]!, s[2]!)).toFixed(3)}  still ${mean((s) => csi(s[3]!, s[4]!, s[5]!)).toFixed(3)}  better in ${win}/${n}  diff 95% [${bs[50]?.toFixed(3)}, ${bs[1949]?.toFixed(3)}]`);
  }
}
