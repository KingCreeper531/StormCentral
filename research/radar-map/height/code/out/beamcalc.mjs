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
    const s = (i + 0.5) * p.dr, f2 = s / KE;
    wgt[i] = Math.exp(-((s / rule2.L) ** 2)) + 1e-6;
    for (let t = 0; t < T; t++) {
      const e = p.el[t] * Math.PI / 180, r = KE * Math.sin(f2) / Math.cos(e + f2);
      hs[t] = KE * Math.cos(e) / Math.cos(e + f2) - KE + p.h;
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
function block(box, radars, env2, rule2) {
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
      const la = box.north - (y + 0.5) * box.step, lo = box.west + (x + 0.5) * box.step, e = Math.min(env2.rows - 1, Math.max(0, Math.floor((env2.lat0 - la) / env2.step))) * env2.cols + Math.min(env2.cols - 1, Math.max(0, Math.floor((lo - env2.lon0) / env2.step))), h0 = env2.zero[e], h2 = env2.m20[e];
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

// beamcalc.ts
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
var [which, name, rj, lag, ref, still] = process.argv.slice(2);
var step = 5e-3;
var rule = { ...RULE, ...JSON.parse(rj ?? "{}") };
var L = JSON.parse(readFileSync(process.env.LIST ?? "../data/list_tops.json", "utf8"));
var C = JSON.parse(readFileSync(process.env.CASES ?? "../data/topcases.json", "utf8"));
var B = JSON.parse(readFileSync(process.env.BOXES ?? "../data/tops_box.json", "utf8"));
mkdirSync("../data/topsw", { recursive: true });
var f = new Float32Array(245e3).fill(4);
var env = { rows: 350, cols: 700, lat0: 55, lon0: -130, step: 0.1, zero: f, m20: f.map(() => 7.5) };
var n = 0;
var mean = (p) => p.at.reduce((a, b) => a + b, 0) / p.at.length;
var cos = (la) => Math.cos(la * Math.PI / 180);
function motion(pairs, rows, cols, kmY, kmX) {
  const F = pairs.map(({ a, b, dt }) => {
    const g = (x) => Float32Array.from(x, (v) => Math.max(0, Math.min(55, v / 2 - 33) - 20));
    const A = g(a), Bb = g(b), at = [];
    for (let i = 0; i < A.length; i++) if (A[i] > 0) at.push(i);
    let sb = 0;
    for (const x of Bb) sb += x * x;
    let sa = 0;
    for (const x of A) sa += x * x;
    return { A, B: Bb, at, dt, norm: Math.sqrt(sa * sb) + 1 };
  });
  const score = (u, v) => {
    let s = 0;
    for (const q of F) {
      const dx = Math.round(u * q.dt / 3600 / kmX), dy = Math.round(-v * q.dt / 3600 / kmY);
      let t = 0;
      for (const i of q.at) {
        const y = (i / cols | 0) + dy, x = i % cols + dx;
        if (y >= 0 && y < rows && x >= 0 && x < cols) t += q.A[i] * q.B[y * cols + x];
      }
      s += t / Math.sqrt(q.norm);
    }
    return s;
  };
  let best = [0, 0, score(0, 0)];
  for (let u = -120; u <= 120; u += 10) for (let v = -120; v <= 120; v += 10) {
    const s = score(u, v);
    if (s > best[2]) best = [u, v, s];
  }
  const [u0, v0] = best;
  for (let u = u0 - 9; u <= u0 + 9; u += 3) for (let v = v0 - 9; v <= v0 + 9; v += 3) {
    const s = score(u, v);
    if (s > best[2]) best = [u, v, s];
  }
  return [best[0], best[1]];
}
var REF = 0;
function moved(p, u, v, ref2) {
  const data = new Uint8Array(p.data.length);
  for (let t = 0; t < p.el.length; t++) {
    const d = (ref2 - p.at[t]) / 36e5, dx = u * d, dy = v * d, R = p.rows[t], G = p.gates[t], o = p.off[t], c = Math.cos(p.el[t] * Math.PI / 180) * p.dr;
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
function newest(a, b, limit) {
  const el = [], at = [], rows = [], gates = [], off = [], base = a.data.length, used = /* @__PURE__ */ new Set();
  for (let t = 0; t < a.el.length; t++) {
    let j = -1;
    for (let q = 0; q < b.el.length; q++) if (!used.has(q) && Math.abs(b.el[q] - a.el[t]) < 0.26 && b.at[q] <= limit && (process.env.BACK ? Math.abs(b.at[q] - REF) < Math.abs(a.at[t] - REF) : b.at[q] > a.at[t]) && (j < 0 || Math.abs(b.el[q] - a.el[t]) < Math.abs(b.el[j] - a.el[t]))) j = q;
    const [p, i, o2] = j >= 0 ? [b, j, base] : [a, t, 0];
    if (j >= 0) used.add(j);
    el.push(p.el[i]);
    at.push(p.at[i]);
    rows.push(p.rows[i]);
    gates.push(p.gates[i]);
    off.push(o2 + p.off[i]);
  }
  const data = new Uint8Array(base + b.data.length);
  data.set(a.data);
  data.set(b.data, base);
  const o = el.map((_, i) => i).sort((x, y) => el[x] - el[y]);
  return { ...a, el: Float64Array.from(o, (i) => el[i]), at: Float64Array.from(o, (i) => at[i]), rows: Int32Array.from(o, (i) => rows[i]), gates: Int32Array.from(o, (i) => gates[i]), off: Int32Array.from(o, (i) => off[i]), data };
}
for (const c of C) {
  const id = c.s + c.h, l = L[id];
  if (c.set !== which || !l?.meta || !B[id]) continue;
  const [no, we, h, w] = B[id], box = { north: no, west: we, step, rows: Math.round(h / step), cols: Math.round(w / step) }, half = { ...box, step: 0.01, rows: Math.round(h / 0.01), cols: Math.round(w / 0.01) }, now = /* @__PURE__ */ new Map(), before = /* @__PURE__ */ new Map(), T0 = Date.parse(l.meta.time), next = /* @__PURE__ */ new Map();
  for (const [k, , end] of l.vols) {
    if (end > +lag && process.env.ONE) continue;
    const q = `../data/tops/${k.split("/").at(-1)}.b.gz`;
    if (!existsSync(q)) continue;
    const p = load(gunzipSync(readFileSync(q)));
    if (p.el.length < 3) continue;
    const s = k.split("/")[3];
    if (end > +lag) {
      const a = now.get(s);
      if (a && !next.has(s)) next.set(s, p);
      continue;
    }
    if (now.has(s)) before.set(s, now.get(s));
    now.set(s, { p, t: tables(p, rule), age: +lag - end });
  }
  let mv = [0, 0];
  if (!still) {
    const pairs = [];
    for (const [s, b] of before) {
      const a = now.get(s);
      if (!inReach(half, [a]).length) continue;
      const dt = (mean(a.p) - mean(b.p)) / 1e3;
      if (dt < 60) continue;
      pairs.push({ a: block(half, [b], env, rule).comp, b: block(half, [a], env, rule).comp, dt });
    }
    if (pairs.length) mv = motion(pairs, half.rows, half.cols, 1.112, 1.112 * cos(no - h / 2));
  }
  const T1 = REF = T0 + +ref * 1e3, all = [...now.entries()].map(([s, r]) => {
    const b = next.get(s), p = b ? newest(r.p, b, T0 + +lag * 1e3 - 75e3) : r.p, m = still ? p : moved(p, mv[0], mv[1], T1);
    return { p: m, t: tables(m, rule), age: 0 };
  });
  const o = block(box, inReach(box, all), env, rule);
  writeFileSync(`../data/topsw/${id}.${name}.gz`, gzipSync(o.top18));
  writeFileSync(`../data/topsw/${id}.${name}.comp.gz`, gzipSync(o.comp));
  n++;
  console.log(id, "motion km/h east", mv[0], "north", mv[1], "scan times against the map", all.map((r) => Math.round((mean(r.p) - T0) / 1e3) - +ref).join(" "));
}
console.log(name, rj, lag, n, "moments");
export {
  motion
};
