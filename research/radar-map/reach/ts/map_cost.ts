// The whole map as it would leave the server: every radar's scan cleaned by how likely rain is at the ground, higher beams past mountains, joined by the lowest beam that sees the place.
// node map.mjs <raw folder> <forest.json> <tables folder> <out.bin> <points.json>
import { parseLevel3, type Level3Product } from "@/lib/pro/nexrad/level3";
import { azimuthIndex, R_EARTH_KM } from "@/lib/pro/nexrad/sweep";
import { features, likely, A, K, KA, type Forest } from "./likely";
import { grib2, box, cellOf } from "./grib";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
const D = Math.PI / 180, [dir, forest, tabs, outFile, points] = process.argv.slice(2) as [string, string, string, string, string], F = JSON.parse(readFileSync(forest, "utf8")) as Forest & { p0: number; lift: number[] };
// the same trees without the forecast: they may keep echo of 15 dBZ and more that the forecast knows nothing of. EST: from this likelihood on, rain is estimated where every beam is over 3 km up
const F2 = JSON.parse(readFileSync(forest.replace(/\.json$/, "_without_forecast.json"), "utf8")) as typeof F, EST = 0.922, FAR_UP = 3;
const L = JSON.parse(readFileSync(dir + "/list.json", "utf8")) as { radars: Record<string, Record<string, [string, number, number]>>; hrrr: { w: number } };
const cpu = () => { const c = process.cpuUsage(); return (c.user + c.system) / 1e3; }, T: Record<string, number> = {}, tick = (n: string, t: number) => { const u = cpu(); T[n] = (T[n] ?? 0) + u - t; return u; };
const TILTS = ["N0B", "NAB", "N1B", "NBB", "N2B", "N3B"], FAR = [455, 415, 372, 328, 284, 250], GK = 1840;
// ---- the short forecast's rain fields, once an hour
let t = cpu(); const W = 1799, H = 1059, planes: Record<string, Float32Array> = {}; const useH = F.features.some((n) => n.startsWith("h_"));
if (useH) for (const k of ["pr", "rc", "rd"]) {
  const a = grib2(readFileSync(`${dir}/hrrr_${k}0.grib2`)).v, b = grib2(readFileSync(`${dir}/hrrr_${k}1.grib2`)).v, s = k === "pr" ? 3600 : 1, w = L.hrrr.w, m = new Float32Array(a.length), x = new Float32Array(a.length); for (let i = 0; i < a.length; i++) { m[i] = ((1 - w) * a[i]! + w * b[i]!) * s; x[i] = Math.max(a[i]!, b[i]!) * s; }
  planes["h_" + k] = m; planes[`h_${k}mean`] = box(m, W, H, 3, false); planes[`h_${k}max`] = box(x, W, H, 5, true); if (k === "pr") planes.h_prf = box(m.map((y) => (y >= 0.1 ? 1 : 0)), W, H, 6, false);
}
t = tick("forecast", t);
interface Radar { s: string; age: number; piece: Uint8Array; est: Uint8Array; P: Float32Array; tilt: Uint8Array; h: Float32Array; p1: number; l1: number; c1: number; s1: number }
const R: Radar[] = []; let lost = 0, count = 0;
for (const [s, f] of Object.entries(L.radars)) {
  try {
    t = cpu(); const load = (p: string): Level3Product | null => { try { return f[p] ? parseLevel3(new Uint8Array(readFileSync(dir + "/" + f[p]![0]))) : null; } catch { return null; } };
    const b = load("N0B"); if (!b || !existsSync(`${tabs}/${s}.bin`)) { lost++; continue; } const h = load("N0H"), c = load("N0C"), e = load("EET"), b1 = load("N1B"), h1 = load("N1H"), V: (Level3Product | null)[] = [b, load("NAB"), b1, load("NBB"), load("N2B"), load("N3B")]; t = tick("decode", t);
    const tb = readFileSync(`${tabs}/${s}.bin`), n = 720 * K, mask = tb.subarray(0, n), blk = tb.subarray(n, 2 * n), hab = tb.subarray(2 * n, 3 * n), usual = tb.subarray(3 * n, 4 * n), ground = new Int16Array(tb.buffer.slice(tb.byteOffset + 4 * n, tb.byteOffset + 4 * n + A * K * 2));
    // the lowest tilt the ground lets through, and how high it is there
    const up = V.map((v) => { const o = new Float32Array(K); if (v) { const el = v.elevation * D; for (let k = 0; k < K; k++) o[k] = b.heightM / 1000 + (KA * Math.cos(el)) / Math.cos(el + (k + 0.5) / KA) - KA; } return o; });
    const tilt = new Uint8Array(n).fill(255), high = new Float32Array(n).fill(Infinity); for (let a = 0; a < 720; a++) for (let k = 0; k < K; k++) { const i = a * K + k; for (let j = 0; j < 6; j++) if (V[j] && !((mask[i]! >> j) & 1) && k + 0.5 < FAR[j]!) { tilt[i] = j; high[i] = up[j]![k]!; break; } }
    const X: Record<string, Float32Array> = {}, take = (from: string[], as: string[], x: Float32Array[]) => from.forEach((_, i) => (X[as[i]!] = x[i]!));
    take(["v", "m1"], ["v", "m1"], features(b, null, null, null, ["v", "m1"]));
    const cell = () => new Float32Array(A * K), Q = (X.val = cell()), vm = (X.vm1 = cell()), tl = (X.tilt = cell()), ag = (X.agl = cell()), b0 = (X.blk0 = cell()), ha = (X.habit = cell()), hm = (X.habitm = cell()), us = (X.usual = cell()); const more: (Float32Array[] | null)[] = V.map((v, j) => (j === 0 ? [X.v!, X.m1!] : null));
    for (let a = 0; a < A; a++) for (let k = 0; k < K; k++) { const o = a * K + k, i = 2 * a * K + k, j = tilt[i]!; b0[o] = blk[i]!; us[o] = usual[i]! / 2 - 33; let x = 0, y = 0; for (let da = -1; da <= 1; da++) for (let dk = -1; dk <= 1; dk++) { const z = hab[((2 * a + da + 720) % 720) * K + Math.min(K - 1, Math.max(0, k + dk))]!; y += z; if (z > x) x = z; } ha[o] = x; hm[o] = y / 9; if (j === 255) { Q[o] = vm[o] = tl[o] = ag[o] = NaN; continue; } const m = (more[j] ??= features(V[j]!, null, null, null, ["v", "m1"])); Q[o] = m[0]![o]!; vm[o] = m[1]![o]!; tl[o] = j; ag[o] = high[i]! - ground[o]! / 1000; }
    // the rest only where something could be drawn: echo within about 1 km, or the hole right over the radar
    const only = new Uint8Array(A * K), high1 = new Uint8Array(A * K); for (let i = 0; i < only.length; i++) { only[i] = vm[i]! > -9.99 || i % K < 2 ? 1 : 0; high1[i] = !(ag[i]! <= FAR_UP) ? 1 : 0; }
    const p1 = b.lat * D, l1 = b.lon * D, c1 = Math.cos(p1), s1 = Math.sin(p1), at = new Int32Array(A * K).fill(-1);
    if (useH) for (let a = 0; a < A; a++) { const az = (a + 0.5) * D, ca = Math.cos(az), sa = Math.sin(az); for (let k = 0; k < K; k++) { const i = a * K + k; if (!only[i] && !high1[i]) continue; const g = (k + 0.5) / R_EARTH_KM, cg = Math.cos(g), sg = Math.sin(g), la = Math.asin(s1 * cg + c1 * sg * ca), q = (at[i] = cellOf(la, l1 + Math.atan2(sa * sg * c1, cg - s1 * Math.sin(la)))); if (high1[i] && !(q >= 0 && planes.h_rcmax![q]! > 0)) high1[i] = 0; if (high1[i]) only[i] = 1; } } else high1.fill(0);
    const w0 = [...new Set([...F.features.filter((q) => /^(e|m|f5_|f15_|f0_|f25_|bio|clu|ice|rain|big|hail|cc|cch|ccl|topx|topm)(4|12|30)$/.test(q) || q === "km"), "m4"])]; take(w0, w0, features(b, h, c, e, w0, only));
    if (b1) { const from = ["v", "m1", "m4", "f5_4", "e4", "f5_12", ...(h1 ? ["bio4", "clu4", "ice4", "rain4", "big4"] : [])]; take(from, ["vN1B", "m1N1B", "m4N1B", "f5N1B", "e4N1B", "f5wN1B", "bioN1H", "cluN1H", "iceN1H", "rainN1H", "bigN1H"], features(b1, h1, null, null, from, only)); }
    if (useH) for (const [q, v] of Object.entries(planes)) { const o = (X[q] = cell()); for (let i = 0; i < o.length; i++) if (only[i]) o[i] = at[i]! < 0 ? NaN : v[at[i]!]!; }
    t = tick("features", t);
    // where anything could be drawn at all: echo within about 1 km, or the hole right over the radar
    const some = cell(), m4 = X.m4!, n4 = X.m4N1B; for (let a = 0; a < A; a++) for (let k = 0; k < K; k++) { const o = a * K + k; some[o] = vm[o]! > -9.99 || (k < 2 && Math.max(m4[o]!, n4 ? n4[o]! : -10) > -9.99) ? 1 : 0; }
    const none = cell().fill(NaN), ask = some.map((x, i) => (x || high1[i] ? 1 : 0)), P = likely(F, F.features.map((q) => X[q] ?? none), ask), again = some.map((x, i) => (x && P[i]! < F.p0 && Q[i]! >= 15 && !(process.env.SKIP && ha[i]! >= 50) ? 1 : 0)), P2 = likely(F2, F2.features.map((q) => X[q] ?? none), again); t = tick("trees", t);
    const piece = new Uint8Array(720 * GK), az = V.map((v) => (v ? azimuthIndex(v) : null)), slant = V.map((v) => { const o = new Int16Array(GK); if (v) { const el = v.elevation * D; for (let g = 0; g < GK; g++) { const ph = (g + 0.5) / 4 / KA; o[g] = Math.min(32000, ((KA * Math.sin(ph)) / Math.cos(el + ph) / 0.25) | 0); } } return o; });
    const tab = V.map((v) => (v ? Float32Array.from({ length: 256 }, (_, i) => (i < 2 ? -99 : v.table[i]!)) : null));
    for (let a = 0; a < 720; a++) for (let g = 0; g < GK; g++) { const k = g >> 2, i = a * K + k, j = tilt[i]!, o = a * GK + g; if (j === 255) { piece[o] = 255; continue; } const u = (a >> 1) * K + k, p = P[u]!; if (!(some[u]! > 0)) continue; const G = process.env.RAW || p >= F.p0 ? F : again[u]! > 0 && P2[u]! >= F2.p0 ? F2 : null; if (!G) continue; const q = az[j]![a * 5 + 2]!, v = V[j]!, gg = slant[j]![g]!; let x = q >= 0 && gg < v.nGates ? tab[j]![v.data[q * v.nGates + gg]!]! : -99; if (k < 2) x = Math.max(x, m4[u]!, n4 ? n4[u]! : -10); if (process.env.RAW) { if (x > -32) piece[o] = Math.min(254, Math.round((x + 32) * 2) + 2); continue; } x = Math.max(x, G.lift[((G === F ? p : P2[u]!) * 2000) | 0]!); piece[o] = Math.min(254, Math.round((x + 32) * 2) + 2); }
    const est = new Uint8Array(A * K); for (let i = 0; i < est.length; i++) est[i] = high1[i] && P[i]! >= EST ? 1 : 0;
    t = tick("draw", t); if (process.env.PIECES) { count++; continue; } R.push({ s, age: f.N0B![2], piece, est, P, tilt, h: high, p1, l1, c1, s1 });
  } catch (err) { console.log(s, String(err)); lost++; }
}
if (process.env.PIECES) { console.log("pieces only:", count, "radars; processor ms per scan:", Object.fromEntries(["decode", "features", "trees", "draw"].map((k) => [k, +(T[k]! / count).toFixed(1)])), "| most memory MB", (process.resourceUsage().maxRSS / 1e3).toFixed(0)); process.exit(0); }
t = cpu();
const GW = 14000, GH = 7000, S = 0.005, LAT0 = 55, LON0 = -130, W2 = GW / 2, H2 = GH / 2, own = new Uint8Array(W2 * H2).fill(255), best = new Float32Array(W2 * H2).fill(Infinity);
const where = (r: Radar, lat: number, lon: number, cl: number, sl: number): [number, number] => { const dl = lon - r.l1, sh = Math.sin(dl / 2), sp = Math.sin((lat - r.p1) / 2), km = 2 * R_EARTH_KM * Math.asin(Math.sqrt(sp * sp + r.c1 * cl * sh * sh)); let z = Math.atan2(Math.sin(dl) * cl, r.c1 * sl - r.s1 * cl * Math.cos(dl)) / D; if (z < 0) z += 360; return [km, Math.min(719, (z * 2) | 0)]; };
R.forEach((r, n) => { const la = r.p1 / D, lo = r.l1 / D, dla = 455 / 111.2; for (let y = Math.max(0, Math.floor((LAT0 - la - dla) / S / 2)); y <= Math.min(H2 - 1, Math.ceil((LAT0 - la + dla) / S / 2)); y++) { const lat = (LAT0 - (y + 0.5) * 2 * S) * D, cl = Math.cos(lat), sl = Math.sin(lat), dlo = Math.min(20, dla / cl / 0.96); for (let x = Math.max(0, Math.floor((lo - dlo - LON0) / S / 2)); x <= Math.min(W2 - 1, Math.ceil((lo + dlo - LON0) / S / 2)); x++) { const [km, a] = where(r, lat, (LON0 + (x + 0.5) * 2 * S) * D, cl, sl); if (km >= 455) continue; const h = r.h[a * K + (km | 0)]!, o = y * W2 + x; if (h < best[o]!) { best[o] = h; own[o] = n; } } } });
t = tick("who sees lowest", t);
const out = new Uint8Array(GW * GH).fill(255); for (let y = 0; y < GH; y++) { const lat = (LAT0 - (y + 0.5) * S) * D, cl = Math.cos(lat), sl = Math.sin(lat), q = (y >> 1) * W2; for (let x = 0; x < GW; x++) { const n = own[q + (x >> 1)]!; if (n === 255) continue; const r = R[n]!, [km, a] = where(r, lat, (LON0 + (x + 0.5) * S) * D, cl, sl), g = (km * 4) | 0; if (g < GK) out[y * GW + x] = r.piece[a * GK + g]!; } }
t = tick("join", t);
const eo = new Uint8Array(W2 * H2); for (let y = 0; y < H2; y++) { const lat = (LAT0 - (y + 0.5) * 2 * S) * D, cl = Math.cos(lat), sl = Math.sin(lat); for (let x = 0; x < W2; x++) { const n = own[y * W2 + x]!; if (n === 255) continue; const r = R[n]!, [km, a] = where(r, lat, (LON0 + (x + 0.5) * 2 * S) * D, cl, sl); eo[y * W2 + x] = r.est[(a >> 1) * K + (km | 0)]!; } } writeFileSync(outFile + ".est", eo); t = tick("estimate", t);
const age = new Uint8Array(350 * 700).fill(255); for (let y = 0; y < 350; y++) for (let x = 0; x < 700; x++) { const n = own[(y * 10 + 5) * W2 + x * 10 + 5]!; if (n < 255) age[y * 700 + x] = Math.min(254, Math.round(R[n]!.age / 5)); }
writeFileSync(outFile, out); writeFileSync(outFile + ".age", age); writeFileSync(outFile + ".h", Buffer.from(Float32Array.from({ length: 350 * 700 }, (_, i) => best[(((i / 700) | 0) * 10 + 5) * W2 + (i % 700) * 10 + 5]!).buffer));
const pts: Record<string, [number, number, string, number, number]> = {}; for (const [id, la, lo] of JSON.parse(readFileSync(points, "utf8")) as [string, number, number][]) { const lat = la * D, lon = lo * D, y = ((LAT0 - la) / S / 2) | 0, x = ((lo - LON0) / S / 2) | 0, n = own[y * W2 + x]!; if (n === 255) continue; const r = R[n]!, [km, a] = where(r, lat, lon, Math.cos(lat), Math.sin(lat)); pts[id] = [r.piece[a * GK + ((km * 4) | 0)]!, r.age, r.s, +r.P[(a >> 1) * K + (km | 0)]!.toFixed(4), r.est[(a >> 1) * K + (km | 0)]!]; }
writeFileSync(outFile + ".pts", JSON.stringify(pts));
console.log(R.length, "radars,", lost, "left out; processor ms per scan:", Object.fromEntries(["decode", "features", "trees", "draw"].map((k) => [k, +(T[k]! / R.length).toFixed(1)])), "| forecast s", (T.forecast! / 1e3).toFixed(1), "who sees lowest s", (T["who sees lowest"]! / 1e3).toFixed(1), "join s", (T.join! / 1e3).toFixed(1), "| most memory MB", (process.resourceUsage().maxRSS / 1e3).toFixed(0));
