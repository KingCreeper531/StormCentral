// pack.ts
var KE = 4 / 3 * 6371;
var LIN = new Float64Array(256);
for (let i = 2; i < 256; i++) LIN[i] = 10 ** ((i / 2 - 33) / 10);
function load(b) {
  const e = b.indexOf(10), h = JSON.parse(new TextDecoder().decode(b.subarray(0, e)));
  return { ...h, el: Float64Array.from(h.el), at: Float64Array.from(h.at), rows: Int32Array.from(h.rows), gates: Int32Array.from(h.gates), off: Int32Array.from(h.off), data: b.slice(e + 1) };
}

// cube.ts
var K = 40;
var DZ = 0.5;
var RULE = { join: "mean", L: 100, none: 0, reach: 250, least: 5 };
var VAL = new Float32Array(256);

// ../../app/src/lib/stormy/runtime.ts
var KEEP = 16 * 1024 * 1024;
var view = new DataView(new ArrayBuffer(8));

// fast.ts
function tab(p, rule) {
  const T = p.el.length, n = Math.ceil(Math.min(rule.reach, p.reach) / p.dr), t0 = { n, T, wgt: new Float32Array(n), k0: new Uint8Array(n), k1: new Uint8Array(n), seg: new Uint8Array(n * (T + 1)), gate: new Int16Array(n * T).fill(-1), part: new Float32Array(n * K), column: new Uint8Array(360 * n), kf: new Uint8Array(n).fill(K) }, hs = new Float64Array(T), cs = Array.from(p.el, (e) => [Math.cos(e * Math.PI / 180), e * Math.PI / 180]);
  for (let i = 0; i < n; i++) {
    const s = (i + 0.5) * p.dr, f = s / KE, half2 = s * 0.5 * Math.PI / 180, sf = KE * Math.sin(f);
    let last = -1;
    t0.wgt[i] = Math.exp(-((s / rule.L) ** 2)) + 1e-6;
    for (let t = 0; t < T; t++) {
      const c = Math.cos(cs[t][1] + f);
      hs[t] = KE * cs[t][0] / c - KE + p.h;
      const g = Math.floor(sf / c / p.dr);
      if (g < p.gates[t]) {
        t0.gate[i * T + t] = g;
        last = t;
      }
    }
    let up = 0;
    while (up <= last && t0.gate[i * T + up] >= 0) up++;
    let k = Math.max(0, Math.ceil((hs[0] - half2) / DZ) - 1);
    const end = up === 0 ? k : Math.min(K, Math.floor((up === T ? hs[T - 1] + half2 : hs[up]) / DZ - 1e-9));
    t0.k0[i] = k;
    t0.k1[i] = Math.max(k, end);
    for (let t = 0; t <= T; t++) {
      t0.seg[i * (T + 1) + t] = Math.min(k, t0.k1[i]);
      if (t < up) while (k < end && (t === T - 1 || (k + 1) * DZ < hs[t + 1])) {
        const z = (k + 1) * DZ;
        t0.part[i * K + k] = z <= hs[t] || t + 1 >= up ? 0 : (z - hs[t]) / (hs[t + 1] - hs[t]);
        k++;
      }
    }
    if (rule.fill !== void 0 && s < 45 && up === T) {
      t0.kf[i] = t0.k1[i];
      for (let q = t0.k1[i]; q < K; q++) t0.part[i * K + q] = rule.fill * Math.max(0, (q + 1) * DZ - hs[T - 1]);
    }
  }
  for (let t = 0; t < T; t++) {
    const two = p.rows[t] === 720 ? 2 : 1, ng = p.gates[t];
    for (let a = 0; a < 360; a++) for (let q = 0; q < two; q++) {
      const row = p.off[t] + (a * two + q) * ng;
      for (let i = 0; i < n; i++) {
        const g = t0.gate[i * T + t];
        if (g < 0) continue;
        const x = p.data[row + g];
        if (x > t0.column[a * n + i]) t0.column[a * n + i] = x;
      }
    }
  }
  return t0;
}

// t_move.ts
import { readFileSync, readdirSync } from "node:fs";
import { gunzipSync } from "node:zlib";
function moved(p, u, v, ref) {
  const data = new Uint8Array(p.data.length);
  for (let t = 0; t < p.el.length; t++) {
    const d = (ref - p.at[t]) / 36e5, dx = u * d, dy = v * d, R = p.rows[t], G = p.gates[t], o = p.off[t], c = Math.cos(p.el[t] * Math.PI / 180) * p.dr;
    for (let r = 0; r < R; r++) {
      const a = (r + 0.5) * 2 * Math.PI / R, sa = Math.sin(a), ca = Math.cos(a);
      for (let g = 0; g < G; g++) {
        const s = (g + 0.5) * c, X = s * sa - dx, Y = s * ca - dy, q = Math.floor(Math.hypot(X, Y) / c);
        if (q >= G) continue;
        let h = Math.atan2(X, Y);
        if (h < 0) h += 2 * Math.PI;
        data[o + r * G + g] = p.data[o + Math.min(R - 1, Math.floor(h * R / (2 * Math.PI))) * G + q];
      }
    }
  }
  return { ...p, data };
}
var cpu = () => {
  const c = process.cpuUsage();
  return (c.user + c.system) / 1e3;
};
var half = (p) => {
  const off = new Int32Array(p.el.length), gates = p.gates.map((g) => g >> 1), rows = p.rows.map(() => 360);
  let n = 0;
  gates.forEach((g, t) => {
    off[t] = n;
    n += g * 360;
  });
  const data = new Uint8Array(n);
  for (let t = 0; t < gates.length; t++) for (let r = 0; r < 360; r++) for (let g = 0; g < gates[t]; g++) data[off[t] + r * gates[t] + g] = p.data[p.off[t] + p.rows[t] / 360 * r * p.gates[t] + g * 2];
  return { ...p, dr: 1, gates, rows, off, data };
};
var files = readdirSync("../data/tops").filter((x) => x.endsWith(".b.gz")).slice(-24);
for (const [n, fn] of [["500 m", (p) => p], ["1 km", half]]) {
  const P = files.map((f) => fn(load(gunzipSync(readFileSync("../data/tops/" + f)))));
  moved(P[0], 40, 20, P[0].time);
  let t = cpu();
  const M = P.map((p) => moved(p, 40, 20, p.at.at(-1) + 2e5));
  const a = (cpu() - t) / P.length;
  t = cpu();
  for (const p of M) tab(p, RULE);
  console.log(n, "moving one radar's volume", a.toFixed(1), "ms, its tables again", ((cpu() - t) / P.length).toFixed(1), "ms, cells", Math.round(P.reduce((s, p) => s + p.data.length, 0) / P.length));
}
