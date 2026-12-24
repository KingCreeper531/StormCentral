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
function tables(p, rule2) {
  const T = p.el.length, n2 = Math.ceil(Math.min(rule2.reach, p.reach) / p.dr), low = new Int8Array(n2 * K).fill(-1), part = new Float32Array(n2 * K), gate = new Int16Array(n2 * T).fill(-1), wgt = new Float32Array(n2);
  const hs = new Float64Array(T);
  for (let i = 0; i < n2; i++) {
    const s = (i + 0.5) * p.dr, f = s / KE;
    wgt[i] = Math.exp(-((s / rule2.L) ** 2)) + 1e-6;
    for (let t = 0; t < T; t++) {
      const e = p.el[t] * Math.PI / 180, r = KE * Math.sin(f) / Math.cos(e + f);
      hs[t] = KE * Math.cos(e) / Math.cos(e + f) - KE + p.h;
      const g = Math.floor(r / p.dr);
      if (g < p.gates[t]) gate[i * T + t] = g;
    }
    const half = s * 0.5 * Math.PI / 180;
    for (let k = 0; k < K; k++) {
      const z = (k + 1) * DZ;
      if (rule2.fill !== void 0 && s < 45 && z > hs[T - 1] + half && gate[i * T + T - 1] >= 0) {
        low[i * K + k] = 64 + T - 1;
        part[i * K + k] = rule2.fill * (z - hs[T - 1]);
        continue;
      }
      if (z < hs[0] - half || z > hs[T - 1] + half) continue;
      let t = 0;
      while (t < T - 1 && hs[t + 1] <= z) t++;
      if (gate[i * T + t] < 0) continue;
      low[i * K + k] = t;
      part[i * K + k] = z <= hs[0] || t === T - 1 || gate[i * T + t + 1] < 0 ? 0 : (z - hs[t]) / (hs[t + 1] - hs[t]);
    }
  }
  const column = new Uint8Array(360 * n2);
  for (let t = 0; t < T; t++) {
    const two = p.rows[t] === 720 ? 2 : 1, ng = p.gates[t];
    for (let a = 0; a < 360; a++) for (let i = 0; i < n2; i++) {
      const g = gate[i * T + t];
      if (g < 0) continue;
      for (let q = 0; q < two; q++) {
        const x = p.data[p.off[t] + (a * two + q) * ng + g];
        if (x > column[a * n2 + i]) column[a * n2 + i] = x;
      }
    }
  }
  return { n: n2, low, part, gate, column, wgt };
}
var VAL = new Float32Array(256);
function block(box, radars, env, rule2) {
  const N = box.rows * box.cols, out = { comp: new Uint8Array(N), top18: new Uint8Array(N), top30: new Uint8Array(N), top50: new Uint8Array(N), top60: new Uint8Array(N), shi: new Float32Array(N), vil: new Uint8Array(N), cells: 0, pairs: 0 };
  const M = radars.length;
  if (!M) return out;
  VAL[0] = VAL[1] = rule2.none;
  for (let i = 2; i < 256; i++) VAL[i] = Math.max(rule2.none, i / 2 - 33);
  const dist = new Int16Array(M * N), dir = new Int16Array(M * N), wet = new Uint8Array(N), R = Math.PI / 180, least = 66 + 2 * rule2.least;
  for (let m = 0; m < M; m++) {
    const { p, t } = radars[m], s1 = Math.sin(p.lat * R), c1 = Math.cos(p.lat * R), sl = new Float64Array(box.cols), cl = new Float64Array(box.cols);
    for (let x = 0; x < box.cols; x++) {
      const d = (box.west + (x + 0.5) * box.step - p.lon) * R;
      sl[x] = Math.sin(d);
      cl[x] = Math.cos(d);
    }
    for (let y = 0; y < box.rows; y++) {
      const la = (box.north - (y + 0.5) * box.step) * R, s2 = Math.sin(la), c2 = Math.cos(la), a = c1 * s2, b = s1 * c2;
      for (let x = 0; x < box.cols; x++) {
        const X = c2 * sl[x], Y = a - b * cl[x], q = X * X + Y * Y, i = 6371 * Math.sqrt(q) * (1 + q / 6) / p.dr | 0, c = m * N + y * box.cols + x;
        if (i >= t.n) {
          dist[c] = -1;
          continue;
        }
        let h = Math.atan2(X, Y) / R * 2;
        if (h < 0) h += 720;
        let d = h | 0;
        if (d > 719) d = 719;
        dist[c] = i;
        dir[c] = d;
        if (t.column[(d >> 1) * t.n + i] >= least) wet[y * box.cols + x] = 1;
      }
    }
  }
  const late = Float64Array.from(radars, (r) => rule2.tau ? Math.exp(-(((r.age ?? 0) / rule2.tau) ** 2)) + 1e-6 : 1);
  let soft = false;
  const sum = new Float64Array(K), wt = new Float64Array(K), col = new Float64Array(K + 1), join = rule2.join;
  for (let y = 0; y < box.rows; y++) for (let x = 0; x < box.cols; x++) {
    const c = y * box.cols + x;
    if (!wet[c]) continue;
    out.cells++;
    sum.fill(0);
    wt.fill(0);
    soft = false;
    for (let m = 0; m < M; m++) {
      const i = dist[m * N + c];
      if (i < 0) continue;
      out.pairs++;
      const { p, t } = radars[m], T = p.el.length, d = dir[m * N + c], w = t.wgt[i] * late[m], D = p.data;
      let was = -1, v0 = 0, v1 = 0;
      for (let k = 0, e = i * K; k < K; k++, e++) {
        let lo = t.low[e];
        if (lo < 0) continue;
        if (lo >= 64) {
          lo -= 64;
          if (wt[k] > 1e-3) continue;
          const v2 = VAL[D[p.off[lo] + (p.rows[lo] === 720 ? d : d >> 1) * p.gates[lo] + t.gate[i * T + lo]]] - t.part[e];
          if (!wt[k] || v2 > sum[k] / wt[k]) {
            sum[k] = v2 * 1e-9;
            wt[k] = 1e-9;
            soft = true;
          }
          continue;
        }
        if (lo !== was) {
          was = lo;
          v0 = VAL[D[p.off[lo] + (p.rows[lo] === 720 ? d : d >> 1) * p.gates[lo] + t.gate[i * T + lo]]];
          const g = lo + 1 < T ? t.gate[i * T + lo + 1] : -1;
          v1 = g < 0 ? v0 : VAL[D[p.off[lo + 1] + (p.rows[lo + 1] === 720 ? d : d >> 1) * p.gates[lo + 1] + g]];
        }
        const v = v0 + (v1 - v0) * t.part[e];
        if (wt[k] === 1e-9) {
          sum[k] = 0;
          wt[k] = 0;
        }
        if (join === "mean") {
          sum[k] += w * v;
          wt[k] += w;
        } else if (join === "max") {
          if (!wt[k] || v > sum[k]) sum[k] = v;
          wt[k] = 1;
        } else if (w > wt[k]) {
          sum[k] = v;
          wt[k] = w;
        }
      }
    }
    let best = -99, vil = 0;
    for (let k = 0; k < K; k++) {
      const v = col[k] = wt[k] > 0 ? join === "mean" || wt[k] === 1e-9 ? sum[k] / wt[k] : sum[k] : -99;
      if (v > best) best = v;
    }
    col[K] = -99;
    if (best < rule2.least) continue;
    out.comp[c] = Math.round((best + 33) * 2);
    const top = (T) => {
      if (best < T) return 0;
      let k = K - 1;
      while (k >= 0 && (col[k] < T || wt[k] === 1e-9)) k--;
      if (k < 0) return 0;
      const u = col[k + 1], z = (k + 1) * DZ + (u > -99 ? (col[k] - T) / (col[k] - u) * DZ : 0);
      return Math.min(255, Math.max(1, Math.round(z * 10)));
    };
    out.top18[c] = top(18);
    out.top30[c] = top(30);
    out.top50[c] = top(50);
    out.top60[c] = top(60);
    if (best >= 18) {
      for (let k = 0; k < K; k++) if (col[k] >= 18) vil += 344e-8 * 10 ** (Math.min(56, col[k]) / 10 * (4 / 7)) * DZ * 1e3;
      out.vil[c] = Math.min(255, Math.round(vil * 2));
    }
    if (best > 40) {
      const la = box.north - (y + 0.5) * box.step, lo = box.west + (x + 0.5) * box.step, e = Math.min(env.rows - 1, Math.max(0, Math.floor((env.lat0 - la) / env.step))) * env.cols + Math.min(env.cols - 1, Math.max(0, Math.floor((lo - env.lon0) / env.step))), h0 = env.zero[e], h2 = env.m20[e];
      let s = 0;
      for (let k = 0; k < K; k++) {
        const v = col[k], z = (k + 1) * DZ;
        if (v <= 40 || z <= h0) continue;
        const wT = z >= h2 ? 1 : (z - h0) / (h2 - h0), wZ = v >= 50 ? 1 : (v - 40) / 10;
        s += wT * wZ * 5e-6 * 10 ** (0.084 * v) * DZ * 1e3;
      }
      out.shi[c] = 0.1 * s;
    }
  }
  return out;
}
function inReach(box, all) {
  const s = box.north - box.rows * box.step, e = box.west + box.cols * box.step;
  return all.filter(({ p, t }) => {
    const la = Math.min(box.north, Math.max(s, p.lat)), lo = Math.min(e, Math.max(box.west, p.lon)), dy = (la - p.lat) * 111.2, dx = (lo - p.lon) * 111.2 * Math.cos(Math.max(Math.abs(la), Math.abs(p.lat)) * Math.PI / 180);
    return Math.hypot(dx, dy) < t.n * p.dr;
  });
}

// casecalc.ts
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
var [which, ext, name, rj, sec] = process.argv.slice(2);
var step = ext === "a" ? 0.01 : 5e-3;
var rule = { ...RULE, ...JSON.parse(rj ?? "{}") };
var C = JSON.parse(readFileSync("../data/cases.json", "utf8"));
var L = JSON.parse(readFileSync("../data/list_hail.json", "utf8"));
mkdirSync("../data/sw", { recursive: true });
var envOf = (h) => {
  const raw = readFileSync(`../data/env_${h}.bin`), f = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  return { rows: 350, cols: 700, lat0: 55, lon0: -130, step: 0.1, zero: f.subarray(0, 245e3), m20: f.subarray(245e3) };
};
var RS = JSON.parse(readFileSync("../../stick/radars.json", "utf8"));
var t0 = Date.now();
var n = 0;
for (const c of C) {
  if (c.kind !== "hail" || !(which === c.set || which.split(",").includes(c.id)) || existsSync(`../data/sw/${c.id}.${name}.gz`)) continue;
  const far = (k) => {
    const r = RS.find((x) => x[0] === k.split("/")[3]), [n2, w2, h2, d] = c.box, a = Math.min(n2, Math.max(n2 - h2, r[2])), o = Math.min(w2 + d, Math.max(w2, r[3]));
    return Math.hypot((a - r[2]) * 111.2, (o - r[3]) * 111.2 * Math.cos(r[2] * Math.PI / 180));
  }, want = L[c.id].vols.filter(([k]) => far(k) <= (rule.within ?? 999));
  const vols = want.filter(([k]) => existsSync(`../data/case/${k.split("/").at(-1)}.${ext}.gz`));
  if (vols.length < 0.95 * want.length) {
    console.log(c.id, "only", vols.length, "of", want.length);
    continue;
  }
  const [no, we, h, w] = c.box, box = { north: no + 0.1, west: we - 0.1, step, rows: Math.round((h + 0.2) / step), cols: Math.round((w + 0.2) / step) }, N = box.rows * box.cols, env = envOf(c.hour.slice(0, 13).replace(/[-T]/g, ""));
  const now = /* @__PURE__ */ new Map();
  let next = 0;
  const M = { shi: new Float32Array(N), vil: new Float32Array(N), t50: new Float32Array(N), t30: new Float32Array(N), t18: new Float32Array(N), comp: new Float32Array(N) };
  for (let T = 0; T <= 3660; T += +(sec ?? 180)) {
    let any = false;
    for (; next < vols.length && vols[next][2] <= T; next++) {
      const k = vols[next][0].split("/").at(-1), p = load(gunzipSync(readFileSync(`../data/case/${k}.${ext}.gz`)));
      if (p.el.length < 3) continue;
      now.set(k.slice(0, 4), { p, t: tables(p, rule), at: vols[next][2], age: 0 });
      any = true;
    }
    if (!any) continue;
    for (const r of now.values()) r.age = T - r.at;
    const o = block(box, inReach(box, [...now.values()]), env, rule);
    n++;
    for (let i = 0; i < N; i++) {
      if (o.shi[i] > M.shi[i]) M.shi[i] = o.shi[i];
      if (o.vil[i] > M.vil[i]) M.vil[i] = o.vil[i];
      if (o.top50[i] > M.t50[i]) M.t50[i] = o.top50[i];
      if (o.top30[i] > M.t30[i]) M.t30[i] = o.top30[i];
      if (o.top18[i] > M.t18[i]) M.t18[i] = o.top18[i];
      if (o.comp[i] > M.comp[i]) M.comp[i] = o.comp[i];
    }
  }
  const all = new Float32Array(N * 6);
  Object.values(M).forEach((x, i) => all.set(x, i * N));
  writeFileSync(`../data/sw/${c.id}.${name}.gz`, gzipSync(new Uint8Array(all.buffer), { level: 1 }));
}
console.log(name, ext, rj, "cycles", n, ((Date.now() - t0) / 1e3).toFixed(0), "s");
