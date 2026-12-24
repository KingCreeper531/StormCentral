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
function tables(p, rule) {
  const T = p.el.length, n2 = Math.ceil(Math.min(rule.reach, p.reach) / p.dr), low = new Int8Array(n2 * K).fill(-1), part = new Float32Array(n2 * K), gate = new Int16Array(n2 * T).fill(-1), wgt = new Float32Array(n2);
  const hs = new Float64Array(T);
  for (let i = 0; i < n2; i++) {
    const s = (i + 0.5) * p.dr, f2 = s / KE;
    wgt[i] = Math.exp(-((s / rule.L) ** 2)) + 1e-6;
    for (let t = 0; t < T; t++) {
      const e = p.el[t] * Math.PI / 180, r = KE * Math.sin(f2) / Math.cos(e + f2);
      hs[t] = KE * Math.cos(e) / Math.cos(e + f2) - KE + p.h;
      const g = Math.floor(r / p.dr);
      if (g < p.gates[t]) gate[i * T + t] = g;
    }
    const half = s * 0.5 * Math.PI / 180;
    for (let k = 0; k < K; k++) {
      const z = (k + 1) * DZ;
      if (rule.fill !== void 0 && s < 45 && z > hs[T - 1] + half && gate[i * T + T - 1] >= 0) {
        low[i * K + k] = 64 + T - 1;
        part[i * K + k] = rule.fill * (z - hs[T - 1]);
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
function block(box2, radars, env2, rule) {
  const N = box2.rows * box2.cols, out = { comp: new Uint8Array(N), top18: new Uint8Array(N), top30: new Uint8Array(N), top50: new Uint8Array(N), top60: new Uint8Array(N), shi: new Float32Array(N), vil: new Uint8Array(N), cells: 0, pairs: 0 };
  const M = radars.length;
  if (!M) return out;
  VAL[0] = VAL[1] = rule.none;
  for (let i = 2; i < 256; i++) VAL[i] = Math.max(rule.none, i / 2 - 33);
  const dist = new Int16Array(M * N), dir = new Int16Array(M * N), wet = new Uint8Array(N), R = Math.PI / 180, least = 66 + 2 * rule.least;
  for (let m = 0; m < M; m++) {
    const { p, t } = radars[m], s1 = Math.sin(p.lat * R), c1 = Math.cos(p.lat * R), sl = new Float64Array(box2.cols), cl = new Float64Array(box2.cols);
    for (let x = 0; x < box2.cols; x++) {
      const d = (box2.west + (x + 0.5) * box2.step - p.lon) * R;
      sl[x] = Math.sin(d);
      cl[x] = Math.cos(d);
    }
    for (let y = 0; y < box2.rows; y++) {
      const la = (box2.north - (y + 0.5) * box2.step) * R, s2 = Math.sin(la), c2 = Math.cos(la), a = c1 * s2, b = s1 * c2;
      for (let x = 0; x < box2.cols; x++) {
        const X = c2 * sl[x], Y = a - b * cl[x], q = X * X + Y * Y, i = 6371 * Math.sqrt(q) * (1 + q / 6) / p.dr | 0, c = m * N + y * box2.cols + x;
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
        if (t.column[(d >> 1) * t.n + i] >= least) wet[y * box2.cols + x] = 1;
      }
    }
  }
  const late = Float64Array.from(radars, (r) => rule.tau ? Math.exp(-(((r.age ?? 0) / rule.tau) ** 2)) + 1e-6 : 1);
  let soft = false;
  const sum = new Float64Array(K), wt = new Float64Array(K), col = new Float64Array(K + 1), join = rule.join;
  for (let y = 0; y < box2.rows; y++) for (let x = 0; x < box2.cols; x++) {
    const c = y * box2.cols + x;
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
    if (best < rule.least) continue;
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
      const la = box2.north - (y + 0.5) * box2.step, lo = box2.west + (x + 0.5) * box2.step, e = Math.min(env2.rows - 1, Math.max(0, Math.floor((env2.lat0 - la) / env2.step))) * env2.cols + Math.min(env2.cols - 1, Math.max(0, Math.floor((lo - env2.lon0) / env2.step))), h0 = env2.zero[e], h2 = env2.m20[e];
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
function inReach(box2, all2) {
  const s = box2.north - box2.rows * box2.step, e = box2.west + box2.cols * box2.step;
  return all2.filter(({ p, t }) => {
    const la = Math.min(box2.north, Math.max(s, p.lat)), lo = Math.min(e, Math.max(box2.west, p.lon)), dy = (la - p.lat) * 111.2, dx = (lo - p.lon) * 111.2 * Math.cos(Math.max(Math.abs(la), Math.abs(p.lat)) * Math.PI / 180);
    return Math.hypot(dx, dy) < t.n * p.dr;
  });
}

// ../../app/src/lib/stormy/runtime.ts
var KEEP = 16 * 1024 * 1024;
var view = new DataView(new ArrayBuffer(8));

// fast.ts
function tab(p, rule) {
  const T = p.el.length, n2 = Math.ceil(Math.min(rule.reach, p.reach) / p.dr), t0 = { n: n2, T, wgt: new Float32Array(n2), k0: new Uint8Array(n2), k1: new Uint8Array(n2), seg: new Uint8Array(n2 * (T + 1)), gate: new Int16Array(n2 * T).fill(-1), part: new Float32Array(n2 * K), column: new Uint8Array(360 * n2), kf: new Uint8Array(n2).fill(K) }, hs = new Float64Array(T), cs = Array.from(p.el, (e) => [Math.cos(e * Math.PI / 180), e * Math.PI / 180]);
  for (let i = 0; i < n2; i++) {
    const s = (i + 0.5) * p.dr, f2 = s / KE, half = s * 0.5 * Math.PI / 180, sf = KE * Math.sin(f2);
    let last2 = -1;
    t0.wgt[i] = Math.exp(-((s / rule.L) ** 2)) + 1e-6;
    for (let t = 0; t < T; t++) {
      const c = Math.cos(cs[t][1] + f2);
      hs[t] = KE * cs[t][0] / c - KE + p.h;
      const g = Math.floor(sf / c / p.dr);
      if (g < p.gates[t]) {
        t0.gate[i * T + t] = g;
        last2 = t;
      }
    }
    let up = 0;
    while (up <= last2 && t0.gate[i * T + up] >= 0) up++;
    let k = Math.max(0, Math.ceil((hs[0] - half) / DZ) - 1);
    const end = up === 0 ? k : Math.min(K, Math.floor((up === T ? hs[T - 1] + half : hs[up]) / DZ - 1e-9));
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
      for (let i = 0; i < n2; i++) {
        const g = t0.gate[i * T + t];
        if (g < 0) continue;
        const x = p.data[row + g];
        if (x > t0.column[a * n2 + i]) t0.column[a * n2 + i] = x;
      }
    }
  }
  return t0;
}
function lists(R) {
  const M = R.length, sum = (f2) => R.reduce((a2, r) => a2 + f2(r), 0), N = sum((r) => r.t.n), G = sum((r) => r.t.n * r.t.T), S = sum((r) => r.t.T);
  const l = { M, lat: new Float64Array(M), lon: new Float64Array(M), n: new Int32Array(M), T: new Int32Array(M), one: new Int32Array(M), two: new Int32Array(M), three: new Int32Array(M), tilt: new Int32Array(M), wgt: new Float32Array(N), k0: new Uint8Array(N), k1: new Uint8Array(N), seg: new Uint8Array(G + N), gate: new Int16Array(G), part: new Float32Array(N * K), column: new Uint8Array(360 * N), kf: new Uint8Array(N), off: new Int32Array(S), gates: new Int32Array(S), fine: new Uint8Array(S), data: new Uint8Array(sum((r) => r.p.data.length)) };
  let a = 0, g = 0, s = 0, d = 0;
  R.forEach(({ p, t }, m) => {
    l.lat[m] = p.lat;
    l.lon[m] = p.lon;
    l.n[m] = t.n;
    l.T[m] = t.T;
    l.one[m] = a;
    l.two[m] = g;
    l.three[m] = g + a;
    l.tilt[m] = s;
    l.wgt.set(t.wgt, a);
    l.k0.set(t.k0, a);
    l.k1.set(t.k1, a);
    l.seg.set(t.seg, g + a);
    l.gate.set(t.gate, g);
    l.part.set(t.part, a * K);
    l.column.set(t.column, a * 360);
    l.kf.set(t.kf, a);
    for (let q = 0; q < t.T; q++) {
      l.off[s + q] = d + p.off[q];
      l.gates[s + q] = p.gates[q];
      l.fine[s + q] = p.rows[q] === 720 ? 1 : 0;
    }
    l.data.set(p.data, d);
    a += t.n;
    g += t.n * t.T;
    s += t.T;
    d += p.data.length;
  });
  return l;
}
function plain(b, l, pick, dr, env2, least) {
  const N = b.rows * b.cols, M = pick.length, o = { comp: new Uint8Array(N), tops: new Uint8Array(N * 4), shi: new Float32Array(N), vil: new Uint8Array(N) };
  const dist = new Int16Array(M * N), dir = new Int16Array(M * N), wet = new Uint8Array(N), R = Math.PI / 180, lv = 66 + 2 * least;
  for (let m = 0; m < M; m++) {
    const q0 = pick[m], s1 = Math.sin(l.lat[q0] * R), c1 = Math.cos(l.lat[q0] * R), sl = new Float64Array(b.cols), cl = new Float64Array(b.cols), n2 = l.n[q0], col = l.one[q0] * 360;
    for (let x = 0; x < b.cols; x++) {
      const d = (b.west + (x + 0.5) * b.step - l.lon[q0]) * R;
      sl[x] = Math.sin(d);
      cl[x] = Math.cos(d);
    }
    for (let y = 0; y < b.rows; y++) {
      const la = (b.north - (y + 0.5) * b.step) * R, s2 = Math.sin(la), c2 = Math.cos(la), a = c1 * s2, q1 = s1 * c2;
      for (let x = 0; x < b.cols; x++) {
        const X = c2 * sl[x], Y = a - q1 * cl[x], q = X * X + Y * Y, i = Math.floor(6371 * Math.sqrt(q) * (1 + q / 6) / dr), c = m * N + y * b.cols + x;
        if (i >= n2) {
          dist[c] = -1;
          continue;
        }
        const e = turn(X, Y);
        dist[c] = i;
        dir[c] = e;
        if (l.column[col + (e >> 1) * n2 + i] >= lv) wet[y * b.cols + x] = 1;
      }
    }
  }
  const sum = new Float64Array(K), wt = new Float64Array(K + 1), v = new Float64Array(K + 1), sf = new Float64Array(K), wf = new Float64Array(K), soft = new Uint8Array(K + 1);
  for (let y = 0; y < b.rows; y++) for (let x = 0; x < b.cols; x++) {
    const c = y * b.cols + x;
    if (!wet[c]) continue;
    sum.fill(0);
    wt.fill(0);
    let filled = K;
    for (let m = 0; m < M; m++) {
      const i = dist[m * N + c];
      if (i < 0) continue;
      const r = pick[m], n2 = l.n[r], T = l.T[r], one = l.one[r] + i, w = l.wgt[one], d = dir[m * N + c];
      const a = l.k0[one], z = l.k1[one];
      if (a >= z) continue;
      wt[a] += w;
      wt[z] -= w;
      if (!l.column[l.one[r] * 360 + (d >> 1) * n2 + i]) continue;
      const g0 = l.two[r] + i * T, s0 = l.three[r] + i * (T + 1), t0 = l.tilt[r], p0 = one * K;
      let lo = at(l, g0, t0, d);
      for (let t = 0; t < T; t++) {
        const hi = t + 1 < T ? at(l, g0 + t + 1, t0 + t + 1, d) : lo;
        if (lo > 0 || hi > 0) {
          const e = l.seg[s0 + t + 1];
          for (let k = l.seg[s0 + t]; k < e; k++) sum[k] += w * (lo + (hi - lo) * l.part[p0 + k]);
        }
        lo = hi;
      }
      const kf = l.kf[one];
      if (kf < K && lo > 0) {
        if (filled === K) {
          sf.fill(0);
          wf.fill(0);
        }
        if (kf < filled) filled = kf;
        for (let k = kf; k < K; k++) {
          sf[k] += w * Math.max(0, lo - l.part[p0 + k]);
          wf[k] += w;
        }
      }
    }
    let best = -99, run = 0;
    for (let k = 0; k < K; k++) {
      run += wt[k];
      let q = run > 1e-7 ? sum[k] / run : -99;
      soft[k] = 0;
      if (k >= filled && q === -99 && wf[k]) {
        q = sf[k] / wf[k];
        soft[k] = 1;
      }
      v[k] = q;
      if (q > best) best = q;
    }
    v[K] = -99;
    if (best < least) continue;
    o.comp[c] = Math.floor((best + 33) * 2 + 0.5);
    for (let h = 0; h < 4; h++) {
      const th = h === 0 ? 18 : h === 1 ? 30 : h === 2 ? 50 : 60;
      if (best < th) break;
      let k = K - 1;
      while (k >= 0 && (v[k] < th || soft[k])) k--;
      if (k < 0) break;
      const u = v[k + 1];
      o.tops[c * 4 + h] = Math.floor(Math.min(255, ((k + 1) * DZ + (u > -99 ? (v[k] - th) / (v[k] - u) * DZ : 0)) * 10) + 0.5);
    }
    if (best >= 18) {
      let s = 0;
      for (let k = 0; k < K; k++) if (v[k] >= 18) s += 172e-5 * Math.exp(Math.min(56, v[k]) * 0.1315762910282312);
      o.vil[c] = Math.floor(Math.min(255, s * 2) + 0.5);
    }
    if (best > 40) {
      const la = b.north - (y + 0.5) * b.step, ln = b.west + (x + 0.5) * b.step, e = Math.min(env2.rows - 1, Math.max(0, Math.floor((env2.lat0 - la) / env2.step))) * env2.cols + Math.min(env2.cols - 1, Math.max(0, Math.floor((ln - env2.lon0) / env2.step))), h0 = env2.zero[e], h2 = env2.m20[e];
      let s = 0;
      for (let k = 0; k < K; k++) {
        const q = v[k], z = (k + 1) * DZ;
        if (q <= 40 || z <= h0) continue;
        s += (z >= h2 ? 1 : (z - h0) / (h2 - h0)) * (q >= 50 ? 1 : (q - 40) / 10) * 25e-4 * Math.exp(0.19341714781149985 * q);
      }
      o.shi[c] = 0.1 * s;
    }
  }
  return o;
}
var at = (l, g, t, d) => {
  const j = l.gate[g];
  if (j < 0) return 0;
  const x = l.data[l.off[t] + (l.fine[t] ? d : d >> 1) * l.gates[t] + j];
  return x > 66 ? x / 2 - 33 : 0;
};
var turn = (X, Y) => {
  const a = Math.abs(X), b = Math.abs(Y), q = Math.min(a, b) / (Math.max(a, b) + 1e-12), s = q * q;
  let r = q * (0.99997726 + s * (-0.33262347 + s * (0.19354346 + s * (-0.11643287 + s * (0.05265332 + s * -0.0117212)))));
  if (a > b) r = Math.PI / 2 - r;
  if (Y < 0) r = Math.PI - r;
  if (X < 0) r = 2 * Math.PI - r;
  return Math.min(719, Math.floor(r * (360 / Math.PI)));
};

// t_fill.ts
import { readFileSync, readdirSync } from "node:fs";
import { gunzipSync } from "node:zlib";
var f = new Float32Array(245e3).fill(4);
var env = { rows: 350, cols: 700, lat0: 55, lon0: -130, step: 0.1, zero: f, m20: f.map(() => 7.5) };
var cpu = () => {
  const c = process.cpuUsage();
  return (c.user + c.system) / 1e3;
};
var files = readdirSync("../data/case").filter((x) => x.endsWith(".a.gz") && x.slice(4, 14) === process.argv[2]).sort();
var last = new Map(files.map((x) => [x.slice(0, 4), x]));
var all = [...last.values()].map((x) => load(gunzipSync(readFileSync(`../data/case/${x}`))));
console.log([...last.keys()].join(" "));
var me = all.find((p) => p.site === process.argv[3]);
var n = 200;
var box = { north: me.lat + 1, west: me.lon - 1, step: 0.01, rows: n, cols: n };
for (const [nm, r] of [["none", { ...RULE, L: 50 }], ["fill", { ...RULE, L: 50, fill: 1 }]]) {
  const A = inReach(box, all.map((p) => ({ p, t: tables(p, r) }))), B = inReach(box, all.map((p) => ({ p, t: tab(p, r) })));
  const o1 = block(box, A, env, r);
  let o2 = plain(box, lists(B), Int32Array.from(B, (_, i) => i), 1, env, 5);
  const t = cpu();
  for (let k = 0; k < 5; k++) o2 = plain(box, lists(B), Int32Array.from(B, (_, i) => i), 1, env, 5);
  const ms = (cpu() - t) / 5;
  let c = 0, s = 0, tp = 0;
  for (let i = 0; i < n * n; i++) {
    if (Math.abs(o1.comp[i] - o2.comp[i]) > 2) c++;
    const a = 2.54 * Math.sqrt(o1.shi[i]), b = 2.54 * Math.sqrt(o2.shi[i]);
    if (Math.abs(a - b) > 3) s++;
    if (Math.abs(o1.top18[i] - o2.tops[i * 4]) > 5) tp++;
  }
  console.log(nm, "cells that differ: echo", c, "hail over 3 mm", s, "tops over 0.5 km", tp, "of", n * n, "| wet", o1.cells, "biggest hail", (2.54 * Math.sqrt(o1.shi.reduce((m, x) => Math.max(m, x), 0))).toFixed(0), (2.54 * Math.sqrt(o2.shi.reduce((m, x) => Math.max(m, x), 0))).toFixed(0), "ms", ms.toFixed(0));
}
