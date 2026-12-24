// The Andover tornado drawn as if filmed. MEASURED: place, height, width and sideways lean of the funnel (shape.txt).
// Everything else is drawn in: cloud, dust, light, spin. Metres; x east, y north, z up from the tornado's foot.
// film data shape.txt out.ppm|-  W H time camx camy camz tox toy toz hfov [seed]     or: film ... @shots frames on stdin
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <string>
#include <vector>
using namespace std;
typedef float F;
struct V { F x, y, z; V(F a = 0) : x(a), y(a), z(a) {} V(F a, F b, F c) : x(a), y(b), z(c) {} };
static inline V operator+(V a, V b) { return V(a.x + b.x, a.y + b.y, a.z + b.z); }
static inline V operator-(V a, V b) { return V(a.x - b.x, a.y - b.y, a.z - b.z); }
static inline V operator*(V a, V b) { return V(a.x * b.x, a.y * b.y, a.z * b.z); }
static inline V operator*(V a, F b) { return V(a.x * b, a.y * b, a.z * b); }
static inline F dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static inline V norm(V a) { return a * (1 / sqrtf(dot(a, a))); }
static inline V cross(V a, V b) { return V(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x); }
static inline F sat(F a) { return a < 0 ? 0 : a > 1 ? 1 : a; }
static inline F mix(F a, F b, F t) { return a + (b - a) * t; }
static inline V mix(V a, V b, F t) { return a + (b - a) * t; }
static inline F step(F a, F b, F x) { x = sat((x - a) / (b - a)); return x * x * (3 - 2 * x); }
static inline F fl(F a) { return floorf(a); }

// ---------------------------------------------------------------- noise: a cube that repeats, 0 to 1, about 0.5 on average
const int N = 128;
static vector<F> CLOUD(N *N *N), SOFT(N *N *N);
static uint32_t hsh(uint32_t a) { a = (a ^ 61) ^ (a >> 16); a *= 9; a ^= a >> 4; a *= 0x27d4eb2d; return a ^ (a >> 15); }
static F rnd(uint32_t a) { return hsh(a) / 4294967296.0f; }
static F perlin(F x, F y, F z, int per, int seed) {
  int X = fl(x), Y = fl(y), Z = fl(z); x -= X; y -= Y; z -= Z; F r = 0;
  auto q = [](F t) { return t * t * t * (t * (t * 6 - 15) + 10); }; F u = q(x), v = q(y), w = q(z);
  for (int i = 0; i < 8; i++) {
    int a = i & 1, b = i >> 1 & 1, c = i >> 2; uint32_t h = hsh(((X + a) % per) + 131 * ((Y + b) % per) + 17161 * ((Z + c) % per) + seed * 7919);
    F t = (h & 1023) * 0.0061359f, p = ((h >> 10) & 1023) / 511.5f - 1, s = sqrtf(max(0.f, 1 - p * p));
    r += (a ? u : 1 - u) * (b ? v : 1 - v) * (c ? w : 1 - w) * (cosf(t) * s * (x - a) + sinf(t) * s * (y - b) + p * (z - c));
  }
  return r;
}
static F worley(F x, F y, F z, int per, int seed) {
  int X = fl(x), Y = fl(y), Z = fl(z); F m = 9;
  for (int a = -1; a < 2; a++) for (int b = -1; b < 2; b++) for (int c = -1; c < 2; c++) {
    uint32_t h = ((X + a + per) % per) + 131 * ((Y + b + per) % per) + 17161 * ((Z + c + per) % per) + seed * 104729;
    F dx = X + a + rnd(h) - x, dy = Y + b + rnd(h + 77777) - y, dz = Z + c + rnd(h + 999331) - z; m = min(m, dx * dx + dy * dy + dz * dz);
  }
  return sqrtf(m);
}
static void make_noise() {
#pragma omp parallel for
  for (int k = 0; k < N; k++) for (int j = 0; j < N; j++) for (int i = 0; i < N; i++) {
    F x = i / (F)N, y = j / (F)N, z = k / (F)N, p = 0, w = 0, a = 1, s = 0;
    for (int o = 0, f = 4; o < 4; o++, f *= 2, a *= .55f) { p += a * perlin(x * f, y * f, z * f, f, o + 1); s += a; }
    a = 1; F t = 0; for (int o = 0, f = 5; o < 3; o++, f *= 2, a *= .5f) { w += a * (1 - worley(x * f, y * f, z * f, f, o + 9)); t += a; }
    SOFT[(k * N + j) * N + i] = sat(.5f + p / s * 1.15f); CLOUD[(k * N + j) * N + i] = sat(.5f + p / s * .75f + (w / t - .52f) * .85f);
  }
}
static inline F tex(const vector<F> &T, F x, F y, F z) {
  x *= N; y *= N; z *= N; F X = fl(x), Y = fl(y), Z = fl(z); F u = x - X, v = y - Y, w = z - Z; const int M = N - 1;
  int i = (int)X & M, j = (int)Y & M, k = (int)Z & M, i1 = (i + 1) & M, j1 = ((j + 1) & M) * N, k1 = ((k + 1) & M) * N * N; j *= N; k *= N * N; const F *t = T.data();
  F a = mix(mix(t[k + j + i], t[k + j + i1], u), mix(t[k + j1 + i], t[k + j1 + i1], u), v), b = mix(mix(t[k1 + j + i], t[k1 + j + i1], u), mix(t[k1 + j1 + i], t[k1 + j1 + i1], u), v);
  return mix(a, b, w);
}

// ---------------------------------------------------------------- the measured funnel
static vector<F> SZ, SR, SX, SY; // height, radius, axis; then drawn on upwards to the cloud
static F LOWEST, HIGHEST;
static void load_shape(const char *f) { ifstream in(f); F a, b, c, d; while (in >> a >> b >> c >> d) { SZ.push_back(a); SR.push_back(b); SX.push_back(c); SY.push_back(d); } LOWEST = SZ[0]; HIGHEST = SZ.back(); }
static inline void shape(F z, F &r, F &x, F &y) {
  if (z <= LOWEST) { r = SR[0]; x = SX[0] * z / LOWEST; y = SY[0] * z / LOWEST; return; }
  int n = SZ.size();
  if (z >= HIGHEST) { F u = z - HIGHEST; r = SR[n - 1] + u * .20f + u * u * .0021f; x = SX[n - 1] + (SX[n - 1] - SX[n - 3]) / (SZ[n - 1] - SZ[n - 3]) * u * .8f; y = SY[n - 1] + (SY[n - 1] - SY[n - 3]) / (SZ[n - 1] - SZ[n - 3]) * u * .8f; return; }
  int i = upper_bound(SZ.begin(), SZ.end(), z) - SZ.begin() - 1; F t = (z - SZ[i]) / (SZ[i + 1] - SZ[i]); r = mix(SR[i], SR[i + 1], t); x = mix(SX[i], SX[i + 1], t); y = mix(SY[i], SY[i + 1], t);
}

// ---------------------------------------------------------------- light and sky
static V SUN; // where the sun stands
static const V SUNLIGHT(1.55f, .92f, .52f);
static V sky(V d, bool plain = false) {
  F e = max(d.z, 0.f), s = max(0.f, dot(norm(V(d.x, d.y, 0)), norm(V(SUN.x, SUN.y, 0)))); F low = expf(-e * 9), g = powf(s, 5);
  V c = mix(V(.36f, .44f, .57f), V(.70f, .685f, .675f), low); c = mix(c, V(1.35f, .95f, .60f), g * expf(-e * 7) * .8f);
  if (plain) return c * .86f; F t = tex(SOFT, d.x / (e + .12f) * .10f + .3f, d.y / (e + .12f) * .10f, .2f) * .6f + tex(CLOUD, d.x / (e + .12f) * .31f, d.y / (e + .12f) * .31f, .7f) * .4f;
  F band = tex(SOFT, d.x * .55f + .1f, d.y * .55f, e * 3.2f) * .65f + tex(CLOUD, d.x * .8f, d.y * .8f, e * 6.5f) * .35f; c = c * mix(.72f, 1.f, step(0, .055f, e)); F calm = step(.012f, .12f, e); return c * mix(.93f, mix(.74f, 1.10f, step(.32f, .68f, t)), calm) * mix(.92f, mix(.72f, 1.06f, step(.28f, .70f, band)), .25f + .75f * calm);
}
static F T; // time (s)
#pragma omp threadprivate(T)

// ---------------------------------------------------------------- what's in the air: thickness per metre (1/m) of cloud, and of dust
static const F DECK = 1080;
static F SLOTAZ = 3.75f;
static inline F slot(F dx, F dy, F d) { // the clear slot: a bright crescent on the south-west side
  F a = atan2f(dx, dy) - SLOTAZ; a -= 6.2831853f * roundf(a / 6.2831853f); F q = (d - 1150 - a * 330) / 560; return expf(-q * q) * expf(-a * a * .75f); }
static inline F deck(V p, bool fine) {
  if (p.z < 560 || p.z > 2100) return 0;
  F r, cx, cy; shape(DECK, r, cx, cy); F dx = p.x - cx, dy = p.y - cy, d = sqrtf(dx * dx + dy * dy); if (d > 24000) return 0;
  F a = -.030f * T * expf(-d * d / 3.2e6f) - 1.5f * expf(-d / 900); F c = cosf(a), s = sinf(a), X = dx * c - dy * s, Y = dx * s + dy * c;
  F big = tex(SOFT, X / 9000 + .13f, Y / 9000 + .4f, .37f), mid = tex(SOFT, X / 2600, Y / 2600 + .2f, p.z / 5200);
  F base = DECK + 420 * (big - .5f) - 135 * (1 - step(330, 900 + 260 * (big - .5f), d)) - 110 * expf(-d * d / 3.2e6f) - 260 * (mid - .5f) * (1 - .45f * expf(-d * d / 600000)) - 300 * (tex(SOFT, X / 7600 + .3f, Y / 7600, .15f) - .5f) * step(1500, 4000, d);
  F h = p.z - base; if (h < -190) return 0;
  F th = atan2f(X, Y), ld = logf(d + 250); F band = tex(SOFT, ld * 1.35f + th * .159155f, .37f + p.z / 6000, ld * .4f); F n = tex(SOFT, X / 2100 + .7f, Y / 2100, p.z / 1500) * .34f + band * .30f + tex(SOFT, X / 1150, Y / 1150, p.z / 800) * .36f; if (fine) { F q = expf(-d / 5200); n = n * (1 - .17f * q) + (tex(CLOUD, X / 430 + .5f, Y / 430, p.z / 330 - T * .003f) * .13f + tex(CLOUD, X / 140, Y / 140 + .3f, p.z / 120 - T * .007f) * .04f) * q; }
  F v = sat((h + (n - .5f) * 420) / 230); if (v <= 0) return 0;
  F far = tex(SOFT, X / 7000 + .2f, Y / 7000, .81f), mi = tex(CLOUD, X / 9500, Y / 9500 + .6f, .33f); F ye = mix(-7600.f, -17500.f, step(-6200, 900, p.x)) + 9000 * (far - .5f) + 4200 * (mi - .5f); F edge = step(ye - 2600, ye + 1500, p.y + 3400 * (n - .5f)) * step(-14500, -9000, p.x + 9000 * (far - .5f) + 4000 * (mi - .5f) + 2600 * (n - .5f)); // clear sky beyond, to the south and west
  return v * .026f * edge * (1 - .93f * slot(dx, dy, d) * step(.25f, .6f, n * .5f + mid * .5f));
}
static inline F streak(V p, F dx, F dy, F r) { // fine threads wound round the funnel, turning with it
  F a = .72f * T + p.z * .012f + 1.6f * tex(SOFT, .3f, .6f, p.z / 700 - T * .008f), c = cosf(a), s = sinf(a), k = 1 / (r + 10), X = (dx * c + dy * s) * k, Y = (-dx * s + dy * c) * k;
  return tex(CLOUD, X * .62f + .1f, Y * .62f + .8f, p.z / 900 - T * .012f) * .55f + tex(CLOUD, X * 1.35f + .4f, Y * 1.35f, p.z / 480 - T * .022f) * .45f; }
static inline F funnel(V p, bool fine) {
  if (p.z < 60 || p.z > 1250) return 0;
  F r, cx, cy; shape(p.z, r, cx, cy); F dx = p.x - cx, dy = p.y - cy, d2 = dx * dx + dy * dy, out = r * 1.6f + 22; if (d2 > out * out) return 0;
  F d = sqrtf(d2), a = .72f * T + p.z * .010f, c = cosf(a), s = sinf(a), k = 1 / (r + 26), X = (dx * c + dy * s) * k, Y = (-dx * s + dy * c) * k, Z = p.z / 210 - T * .045f;
  F n = tex(CLOUD, X * .34f + .5f, Y * .34f + .5f, Z * .5f);
  if (fine) n = n * .68f + tex(CLOUD, X * .75f, Y * .75f + .3f, Z * .95f) * .26f + tex(CLOUD, X * 1.7f + .2f, Y * 1.7f, Z * 2.2f) * .06f; F fray = fine ? (streak(p, dx, dy, r) - .5f) * 2 : 0;
  F rag = mix(.42f, .15f, step(LOWEST, LOWEST + 330, p.z)) + .42f * step(HIGHEST + 10, HIGHEST + 230, p.z); // more ragged where it's thin
  F e = r * (1 + (n - .5f) * 2 * rag) + (n - .5f) * 8 + fray * (2.5f + r * .12f); F soft = 4.f + r * .16f; F v = sat((e - d) / soft + .5f); v = v * v * (3 - 2 * v) * (1 - .6f * step(HIGHEST + 120, HIGHEST + 330, p.z) * step(.62f, .40f, n));
  v *= step(LOWEST - 45, LOWEST + 30, p.z + (n - .5f) * 90); // fades out where no edge was seen
  F shred = 0; if (p.z < LOWEST + 30 && p.z > 105) { F k2 = 1 / 80.f, U = (dx * c + dy * s) * k2, W = (-dx * s + dy * c) * k2; F m = tex(CLOUD, U + .7f, W + .2f, p.z / 170 - T * .06f); if (fine) m = m * .7f + tex(CLOUD, U * 2.6f, W * 2.6f, p.z / 60 - T * .12f) * .3f;
    F g = step(105, LOWEST, p.z); shred = .030f * sat((m - mix(.66f, .48f, g)) * 4.5f) * sat((10 + 9 * g - d) / 8 + .5f) * step(LOWEST + 30, LOWEST - 15, p.z); }
  return shred + v * mix(.050f, .016f, step(.80f, .35f, d / (r + 1)) * step(16, 40, r)) * mix(.55f, 1.f, step(LOWEST, LOWEST + 200, p.z)) * mix(.80f, 1.12f, n);
}
static inline F dust(V p, bool fine) { // drawn in: the whirl of dust at the foot, and the thin column up to the funnel
  if (p.z < -30 || p.z > 420) return 0;
  F d2 = p.x * p.x + p.y * p.y; if (d2 > 330 * 330) return 0;
  F d = sqrtf(d2), z = max(p.z, 0.f), a = .72f * T - d * .011f + z * .010f, c = cosf(a), s = sinf(a), X = p.x * c + p.y * s, Y = -p.x * s + p.y * c, out = d * .0035f - T * .030f;
  F n = tex(CLOUD, X / 300 + .5f, Y / 300 + .5f, z / 260 - T * .025f + out); if (fine) n = n * .56f + tex(CLOUD, X / 115, Y / 115, z / 110 - T * .05f + out * 2) * .30f + tex(CLOUD, X / 41, Y / 41, z / 40 - T * .10f) * .14f;
  F R = 62 + 46 * step(0, 90, z) - 78 * step(105, 270, z), v = sat((R * (1 + (n - .5f) * 2.0f) - d) / (R * .7f)); F bowl = v * v * .021f * (1 - step(80, 215, z + (n - .5f) * 120)) * sat(n * 1.5f - .1f) * mix(1.9f, 1.f, step(0, 70, z));
  F h = 26 + (n - .5f) * 34, S = 190, w = sat((S * (1 + (n - .5f) * 1.5f) - d) / 110) * sat((h - z) / 16 + .5f); F skirt = w * .010f * sat(n * 1.8f - .3f); // low and wide, blown outward
  F q = 17 + 22 * step(215, 90, z), hx = z * .020f, c2 = cosf(hx), s2 = sinf(hx), U = X * c2 + Y * s2, W = -X * s2 + Y * c2; // rotating streaks, drawn up into the funnel's foot
  if (z > LOWEST) { F r, ax, ay; shape(z, r, ax, ay); q = min(q, r * .8f); d = hypotf(p.x - ax, p.y - ay); }
  F m = fine ? tex(CLOUD, U / 95 + .3f, W / 95 + .1f, z / 300 - T * .055f) * .72f + tex(CLOUD, U / 42, W / 42 + .6f, z / 110 - T * .11f) * .28f : n;
  F t = sat((q * (1 + (m - .5f) * 1.9f) - d) / (q * .95f)); F col = t * .034f * mix(.40f, 1.f, step(90, 190, z)) * sat(m * 2.2f - .55f) * step(20, 90, z) * (1 - step(LOWEST + 10, LOWEST + 85, z));
  return bowl + skirt + col; }
static const F HAZE = 1 / 38000.f;

// ---------------------------------------------------------------- the ground
struct Grid { int n; F half; vector<F> v; F at(F x, F y) const { F i = (x + half) / (2 * half) * n - .5f, j = (half - y) / (2 * half) * n - .5f; i = min(max(i, 0.f), n - 1.001f); j = min(max(j, 0.f), n - 1.001f); int a = i, b = j; F u = i - a, w = j - b; const F *t = &v[b * n + a]; return mix(mix(t[0], t[1], u), mix(t[n], t[n + 1], u), w); } };
struct Pic { int n; F half; vector<uint8_t> v; V at(F x, F y) const { F i = (x + half) / (2 * half) * n - .5f, j = (half - y) / (2 * half) * n - .5f; i = min(max(i, 0.f), n - 1.001f); j = min(max(j, 0.f), n - 1.001f); int a = i, b = j; F u = i - a, w = j - b; const uint8_t *t = &v[(b * n + a) * 3], *q = t + n * 3; F r[3]; for (int k = 0; k < 3; k++) r[k] = mix(mix(t[k], t[k + 3], u), mix(q[k], q[k + 3], u), w) / 255; return V(r[0], r[1], r[2]); } };
template <class A> static void rd(string f, vector<A> &v, size_t n) { v.resize(n); FILE *h = fopen(f.c_str(), "rb"); if (!h || fread(v.data(), sizeof(A), n, h) != n) { fprintf(stderr, "can't read %s\n", f.c_str()); exit(1); } fclose(h); }
static Grid hFar, hNear, top; static Pic pFar, pNear; static vector<uint8_t> kind; static vector<F> TOPS; static const int B = 16, NB = 256; // highest thing in each block of 32 m
static void load_ground(string d) {
  hFar.n = 1536; hFar.half = 24576; rd(d + "/far.hgt", hFar.v, 1536 * 1536); hNear.n = 1024; hNear.half = 4096; rd(d + "/near.hgt", hNear.v, 1024 * 1024); top.n = 4096; top.half = 4096; rd(d + "/top.hgt", top.v, 4096 * 4096);
  pFar.n = 1536; pFar.half = 24576; rd(d + "/far.rgb", pFar.v, 1536 * 1536 * 3); pNear.n = 4096; pNear.half = 4096; rd(d + "/near.rgb", pNear.v, (size_t)4096 * 4096 * 3); rd(d + "/kind.u8", kind, 4096 * 4096);
  TOPS.assign(NB * NB, 0); for (int j = 0; j < 4096; j++) for (int i = 0; i < 4096; i++) { F &t = TOPS[(j / B) * NB + i / B]; t = max(t, top.v[j * 4096 + i]); }
}
static inline F bare(F x, F y) { F m = max(fabsf(x), fabsf(y)); return m < 3700 ? hNear.at(x, y) : m > 4050 ? hFar.at(x, y) : mix(hNear.at(x, y), hFar.at(x, y), (m - 3700) / 350); }
static inline F things(F x, F y) { // trees and houses; far out, woods are only suggested
  F m = max(fabsf(x), fabsf(y)); { F a = x - 317, b = y - 2404; F q = a * a + b * b; if (q < 260 * 260) return 0; if (q < 900 * 900 && m < 4050 && kind[min(max((int)((4096 - y) / 2), 0), 4095) * 4096 + min(max((int)((x + 4096) / 2), 0), 4095)] == 2) return 0; } if (m < 4050) return top.at(x, y);
  V c = pFar.at(x, y); F l = c.x + c.y + c.z; return l < .92f ? 9 * sat((.92f - l) * 9) * (.45f + tex(CLOUD, x / 170, y / 170, .5f)) : 0; }
static V CAM; static F GRASS = 0;
static inline F leaf(F x, F y, F z) { return tex(CLOUD, x / 23, y / 23, z / 17) * .6f + tex(CLOUD, x / 7.3f, y / 7.3f, z / 6.1f) * .4f; }
static bool hit(V o, V d, F far, F &t, F &bh, F &th) { // first thing the line meets
  t = .5f; F last = 0;
  for (int i = 0; i < 6000 && t < far; i++) {
    V p = o + d * t; F g = bare(p.x, p.y), up = p.z - g;
    if (up > 17) { if (d.z > .02f && up > 60) return false; last = t; t += max((up - 14) / max(.05f, .05f - d.z) * .55f, t * .004f); continue; }
    F m = max(fabsf(p.x), fabsf(p.y)), h = 0;
    if (up <= 0) { th = 0; bh = g; for (int k = 0; k < 6; k++) { F q = (last + t) * .5f; V e = o + d * q; if (e.z < bare(e.x, e.y)) t = q; else last = q; } return true; }
    if (m < 4050) { int a = min(max((int)((p.x + 4096) / 32), 0), NB - 1), b = min(max((int)((4096 - p.y) / 32), 0), NB - 1); if (up > TOPS[b * NB + a] * 1.25f + .4f) { F ex = 32; if (d.x > 1e-4f) ex = min(ex, ((a + 1) * 32 - 4096 - p.x) / d.x); else if (d.x < -1e-4f) ex = min(ex, (a * 32 - 4096 - p.x) / d.x); if (d.y > 1e-4f) ex = min(ex, (4096 - b * 32 - p.y) / d.y); else if (d.y < -1e-4f) ex = min(ex, (4096 - (b + 1) * 32 - p.y) / d.y); if (d.z < 0) ex = min(ex, max(.05f, up * .7f) / -d.z); last = t; t += max(ex, 0.f) + .05f + t * .0004f; continue; } }
    h = things(p.x, p.y);
    if (h > .3f) { int kd = 1; if (m < 4050) { int a = min(max((int)((p.x + 4096) / 2), 0), 4095), b = min(max((int)((4096 - p.y) / 2), 0), 4095); kd = kind[b * 4096 + a]; }
      F q = kd == 2 ? h : h * (.76f + .40f * leaf(p.x, p.y, 0)) + (t < 500 ? .7f * (tex(CLOUD, p.x / 2.9f, p.y / 2.9f, .4f) - .5f) : 0); if (up < q && (kd == 2 || up > 1.3f || leaf(p.x * 3, p.y * 3, 3) > .45f)) { th = h; bh = g; return true; } }
    if (GRASS > 0 && t < 70) { F q = GRASS * (.25f + .75f * tex(SOFT, p.x * .9f, p.y * .9f, .3f)) * (.4f + .8f * tex(SOFT, p.x * .06f, p.y * .06f, .6f)); if (up < q) { th = -q; bh = g; return true; } }
    last = t; t += min(max(.10f, t * .0011f) + (t > 400 ? t * .0006f : 0), 14.f);
  }
  return false;
}

// ---------------------------------------------------------------- one line of sight
static inline F through(V p, F reach) { // how much sunlight gets to p
  F s = 0, a = reach * .12f, last = 0; for (int i = 0; i < 5; i++) { V q = p + SUN * ((a + last) * .5f); s += (deck(q, false) * .5f + funnel(q, i < 2) + dust(q, i < 1)) * (a - last); last = a; a *= 1.9f; } return expf(-s * .8f); }
static V air(F far, V d) { V e = norm(V(d.x, d.y, max(d.z, .012f))); return sky(e, true) * mix(.80f, .34f, step(.03f, .16f, d.z)); }
static V behind(V o, V d, bool g, F t, F bh, F th) { // ground, or sky
  V back;
  if (g) {
    V p = o + d * t; F m = max(fabsf(p.x), fabsf(p.y)); V c = m < 4050 ? pNear.at(p.x, p.y) : pFar.at(p.x, p.y); if (m < 4050) { V q = (pNear.at(p.x - 9, p.y) + pNear.at(p.x + 9, p.y) + pNear.at(p.x, p.y - 9) + pNear.at(p.x, p.y + 9)) * .25f; c = c + (c - q) * .75f; c = V(sat(c.x), sat(c.y), sat(c.z)); } c = c * c; F l = (c.x + c.y + c.z) / 3; c = mix(V(l), c, .8f) * (.72f / (1 + 2.6f * l)); { F w = 1 - step(150, 1300, t); F v = tex(SOFT, p.x / 210, p.y / 210, .4f); c = mix(c, mix(V(.060f, .075f, .028f), V(.115f, .108f, .052f), step(.35f, .65f, v)), w * .92f); }
    F e = 3 + t * .002f; V n = norm(V(bare(p.x - e, p.y) - bare(p.x + e, p.y), bare(p.x, p.y - e) - bare(p.x, p.y + e), 2 * e)); F ao = 1, lit = 1; int kd = 0;
    if (th > .3f) { if (m < 4050) { int a = min(max((int)((p.x + 4096) / 2), 0), 4095), b = min(max((int)((4096 - p.y) / 2), 0), 4095); kd = kind[b * 4096 + a]; } else kd = 1;
      F q = m < 4050 ? 2.f : 40.f; V w = norm(V(things(p.x - q, p.y) - things(p.x + q, p.y), things(p.x, p.y - q) - things(p.x, p.y + q), 2 * q)); n = w; F up = p.z - bh;
      if (kd == 2) { c = up > 2.7f ? mix(V(.085f, .078f, .076f), V(.245f, .212f, .182f), rnd((int)floorf(p.x / 26) * 71 + (int)floorf(p.y / 26) * 7)) * (.85f + .3f * tex(SOFT, p.x / 9, p.y / 9, .5f)) : V(.115f, .105f, .095f) * (.6f + .5f * rnd((int)(p.x / 24) * 31 + (int)(p.y / 24))); }
      else { F lf = leaf(p.x, p.y, p.z); c = mix(V(.012f, .016f, .009f), V(.036f, .044f, .022f), lf) * (.8f + .5f * tex(SOFT, p.x / 90, p.y / 90, .1f)); ao = .35f + .65f * sat(up / max(th, 1.f)); ao *= .55f + .9f * lf; } }
    else if (th < 0) { F up = sat((p.z - bh) / -th); c = mix(V(.030f, .040f, .014f), V(.105f, .120f, .050f), up * up) * (.7f + .7f * tex(SOFT, p.x * .5f, p.y * .5f, .2f)); ao = .3f + .7f * up; }
    else { if (m < 4050) { F q = 0; for (int k = 0; k < 4; k++) q += max(0.f, things(p.x + (k == 0) * 5 - (k == 1) * 5, p.y + (k == 2) * 5 - (k == 3) * 5) - 1); ao = 1 / (1 + q * .055f); } F near = expf(-t / 260); c = c * (1 + near * (tex(CLOUD, p.x / 5, p.y / 5, .3f) - .5f) * 1.6f) * (1 + (tex(CLOUD, p.x / 61, p.y / 61, .3f) - .5f) * .5f); }
    // the low sun: is anything in its way?
    { F q = 6; V S = norm(V(SUN.x, SUN.y, .055f)); for (int i = 0; i < 9 && lit > 0; i++, q *= 1.75f) { V e = p + S * q; if (things(e.x, e.y) + bare(e.x, e.y) > e.z + .4f) lit -= .5f; } lit = max(lit, 0.f); }
    V up = V(.30f, .32f, .37f), hor = sky(norm(V(n.x + SUN.x * .3f, n.y + SUN.y * .3f, .10f))); F w = 1 - sat(n.z); F dk = expf(-dot(p, p) / 5e6f);
    V L = up * (.62f * ao * (1 - .25f * dk)) + hor * ((.16f + .42f * w) * ao) + SUNLIGHT * (lit * sat(dot(n, norm(V(SUN.x, SUN.y, .10f)))) * .50f);
    back = c * L * 1.35f; F hz = expf(-t * HAZE * 1.0f - powf(t / 17000, 2.5f)); back = back * hz + air(t, d) * (1 - hz);
  } else {
    back = sky(d); // rain far behind: grey curtains hanging from the cloud
    F az = atan2f(d.x, d.y); if (az < 0) az += 6.2831853f; F e = d.z, sl = az + e * .55f; // leaning a little with the wind
    F w1 = tex(SOFT, sl * .83f + .11f, e * .30f + .5f, .37f), w2 = tex(SOFT, sl * 2.37f, e * .55f + T * .004f, .71f);
    F left = step(2.35f, 2.75f, az) * (1 - step(3.02f, 3.34f, sl + (w1 - .5f) * .25f));
    F r = left * (.35f + .65f * step(.22f, .62f, w1 * .45f + w2 * .55f)) ;
    if (e < .5f) back = back * mix(V(1), V(.38f, .405f, .46f), sat(r));
  }
  return back;
}
static V render(V o, V d, F jit, const V *more, int nm) {
  F t, bh = 0, th = 0; bool g = hit(o, d, 23000, t, bh, th); F end = g ? t : 1e9f; V col(0); F tr = 1;
  // funnel and dust: a fine walk through the box round them; cloud: a coarser one through its layer
  F a0 = 1e9f, a1 = -1; { F q0 = 0, q1 = end; for (int k = 0; k < 3; k++) { F O = k == 0 ? o.x : k == 1 ? o.y : o.z, D = k == 0 ? d.x : k == 1 ? d.y : d.z, l = k == 2 ? -30 : -480, h = k == 2 ? 1250 : 480; if (k == 0 && 0) l = 0; if (fabsf(D) < 1e-6f) D = 1e-6f; F u = (l - O) / D, v = (h - O) / D; if (u > v) swap(u, v); q0 = max(q0, u); q1 = min(q1, v); } if (q1 > q0) { a0 = q0; a1 = q1; } }
  F b0 = 1e9f, b1 = -1; if (fabsf(d.z) > 1e-5f) { F u = (560 - o.z) / d.z, v = (2100 - o.z) / d.z; if (u > v) swap(u, v); u = max(u, 0.f); v = min(v, min(end, 24000.f)); if (v > u) { b0 = u; b1 = v; } }
  F ksun = 1, kund = 1; int kc = 0; F s = min(a0, b0); int steps = 0; F seen = 0, seenw = 0;
  while (tr > .012f && steps++ < 420) {
    bool ia = s >= a0 - .01f && s < a1, ib = s >= b0 - .01f && s < b1; if (!ia && !ib) { F nx = 1e9f; if (s < a0) nx = min(nx, a0); if (s < b0) nx = min(nx, b0); if (nx > 1e8f) break; s = nx; continue; }
    F st = 1e9f; if (ib) st = max(24.f, s * .0105f); if (ia) { V m = o + d * s; F r, cx, cy; shape(max(m.z, 0.f), r, cx, cy); F q = hypotf(m.x - cx, m.y - cy), w = max(m.z < 60 ? 300.f : m.z < 330 ? 170.f : 0.f, r * 1.6f + 22); st = min(st, q > w + 14 ? max((q - w) * .8f, 9.f) : clamp(r * .075f, 1.6f, 6.f)); }
    if (!ib && s < b0) st = min(st, b0 - s + .01f); if (!ia && s < a0) st = min(st, a0 - s + .01f);
    V p = o + d * (s + st * jit); F k = ib ? deck(p, true) : 0, f = ia ? funnel(p, true) : 0, u = ia ? dust(p, true) : 0, x = k + f + u;
    if (x > 1e-6f) {
      F sun, under; bool big = k > f + u; if (!big) sun = through(p, 170);
      if (k > f + u) { if (kc++ % 2 == 0 || tr > .97f) { ksun = through(p, 700); F q = deck(V(p.x, p.y, p.z - 70), false) * 80 + deck(V(p.x, p.y, p.z - 190), false) * 130; kund = expf(-q * .62f); } sun = ksun; under = kund; }
      else { F r, cx, cy; shape(p.z, r, cx, cy); V out = V(p.x - cx, p.y - cy, 0); F q = funnel(p + out * .10f, true) * r * .10f + (funnel(p + out * .30f, false) + dust(p + out * .30f, false)) * max(8.f, r * .25f); under = .50f + .50f * expf(-q * .9f); }
      V side = sky(norm(V(p.x * .001f - d.x * .4f + SUN.x * .5f, p.y * .001f - d.y * .4f + SUN.y * .5f, .08f)));
      F cs = dot(d, SUN), ph = .62f + .75f * powf(max(cs, 0.f), 4) + .12f * cs * cs; V L;
      if (k > f + u) { F lowlit = under * (.55f + .45f * step(2100, 700, p.z)); F sl; { F r, cx, cy; shape(DECK, r, cx, cy); F dx = p.x - cx, dy = p.y - cy; sl = slot(dx, dy, hypotf(dx, dy)); } L = V(.100f, .106f, .122f) * (.42f + .80f * lowlit * lowlit) + side * (.050f * lowlit * lowlit) + V(.62f, .64f, .69f) * sl * .56f + SUNLIGHT * (sun * ph * .035f * lowlit); }
      else { F r, cx, cy; shape(p.z, r, cx, cy); F mid = hypotf(p.x - cx, p.y - cy) / (r + 1); if (f >= u) { under *= mix(.42f, 1.f, step(.30f, .88f, mid)); F ox = p.x - cx, oy = p.y - cy, to = (ox * SUN.x + oy * SUN.y) / (hypotf(ox, oy) + 1), bk = step(-.2f, .5f, cs); /* looking toward the sun */ under *= mix(1.f, mix(mix(.52f, .36f, bk), 1.16f, step(-.75f, .85f, to)), step(.2f, .7f, mid)) * (1 + (streak(p, ox, oy, r) - .5f) * mix(1.5f, 3.0f, bk) * mix(mix(0.f, .4f, bk), 1.f, step(.30f, .68f, tex(SOFT, ox / 260 + .2f, oy / 260 + T * .01f, p.z / 420 - T * .015f)))); sun *= mix(1.f, mix(.30f, 1.f, step(-.7f, .6f, to)), bk * step(.3f, .8f, mid)); } V body = u > f ? V(.345f, .285f, .235f) : V(.93f, .94f, 1.0f); F z = sat(p.z / 1000); L = body * (V(.17f, .183f, .214f) * under * (1 - .45f * z) + side * (.13f * under) + SUNLIGHT * (sun * sun * ph * (u > f ? .20f : .40f) * (1 - .5f * z))); }
      F ab = 1 - expf(-x * st); F hz = expf(-(s + st * .5f) * HAZE); L = L * hz + air(s, d) * (1 - hz); col = col + L * (tr * ab); tr *= 1 - ab; seen += s * ab; seenw += ab;
    }
    s += st;
  }
  if (tr <= .012f) return col;
  V back = behind(o, d, g, t, bh, th);
  if (g || d.z < .07f) { for (int i = 0; i < nm; i++) { F a = 0, b = 0, c = 0; bool q = hit(o, more[i], 23000, a, b, c); back = back + behind(o, more[i], q, a, b, c); } back = back * (1.f / (nm + 1)); }
  return col + back * tr;
}

// The soft, ragged edge must not change the size: the width at which half the light gets through is measured in the drawing
// itself, seen from the real camera's side, and the radius is corrected until it's the measured one.
static F drawn_width(F z) {
  V look = norm(V(-1022, -2352, 0)), side(look.y, -look.x, 0); F r, cx, cy, sum = 0; shape(z, r, cx, cy); V c(cx, cy, z); if (side.x < 0) side = side * -1;
  for (int k = 0; k < 12; k++) { T = k * 1.7f; F e[2]; for (int h = 0; h < 2; h++) { F w = r * 2 + 40; for (; w > 0; w -= .5f) { F x = 0; for (F q = -r * 2 - 40; q < r * 2 + 40; q += 2) x += funnel(c + side * (h ? w : -w) + look * q, true) * 2; if (x > .693f) break; } e[h] = w; } sum += e[0] + e[1]; }
  return sum / 12; }
static void true_size() {
  vector<F> want = SR; for (int i = 0; i < 5; i++) { vector<F> now(SR.size());
#pragma omp parallel for schedule(dynamic)
    for (size_t k = 0; k < SR.size(); k++) { now[k] = drawn_width(max(SZ[k], LOWEST + 36)); } for (size_t k = 0; k < SR.size(); k++) SR[k] = clamp(SR[k] * powf(want[k] * 2 / max(now[k], 4.f), .8f), want[k] * .7f, want[k] * 1.6f);
    SR[0] = want[0] * SR[1] / want[1];
    if (i == 4) for (size_t k = 1; k < SR.size(); k++) fprintf(stderr, "height %4.0f m: measured %4.0f m wide, drawn %4.0f m\n", SZ[k], want[k] * 2, now[k]); }
}

struct Shot { F t, cx, cy, cz, tx, ty, tz, fov; int seed; F mx, my, mz; }; // mx, my, mz: how far the camera moves while the shutter is open
static void frame(const Shot &s, int W, int H, vector<F> &out) {
  CAM = V(s.cx, s.cy, s.cz); GRASS = s.cz - bare(s.cx, s.cy) < 4 ? .55f : 0; F k = tanf(s.fov * .5f * 3.14159265f / 180); out.assign(W * H * 3, 0);
#pragma omp parallel for schedule(dynamic, 4)
  for (int j = 0; j < H; j++) for (int i = 0; i < W; i++) { T = s.t; uint32_t q = (j * W + i) * 3 + s.seed * 7001; F a = (i + rnd(q)) / W * 2 - 1, b = (1 - (j + rnd(q + 1)) / H * 2) * H / W; V O = CAM + V(s.mx, s.my, s.mz) * (rnd(q + 9) - .5f), g = norm(V(s.tx, s.ty, s.tz) - O), h = norm(cross(g, V(0, 0, 1))), w = cross(h, g), D[4]; auto ray = [&](F a, F b) { return norm(g + h * (a * k) + w * (b * k)); };
    for (int m = 0; m < 4; m++) { F a = (i + ((m & 1) + rnd(q + 11 + m * 2)) * .5f) / W * 2 - 1, b = (1 - (j + ((m >> 1) + rnd(q + 12 + m * 2)) * .5f) / H * 2) * H / W; D[m] = ray(a, b); }
    V c = render(O, ray(a, b), rnd(q + 2), D, 4); F *o = &out[(j * W + i) * 3]; o[0] = c.x; o[1] = c.y; o[2] = c.z; }
}
int main(int n, char **a) { // film data shape sunaz sunel W H < lines "file t cx cy cz tx ty tz fov seed mx my mz"; writes raw float pictures
  if (n < 7) return 1; make_noise(); load_ground(a[1]); load_shape(a[2]); true_size(); F z = atof(a[3]) * .01745329f, e = atof(a[4]) * .01745329f; SUN = V(sinf(z) * cosf(e), cosf(z) * cosf(e), sinf(e)); int W = atoi(a[5]), H = atoi(a[6]); char f[512]; Shot s; vector<F> o;
  while (scanf("%500s %f %f %f %f %f %f %f %f %d %f %f %f", f, &s.t, &s.cx, &s.cy, &s.cz, &s.tx, &s.ty, &s.tz, &s.fov, &s.seed, &s.mx, &s.my, &s.mz) == 13) { frame(s, W, H, o); FILE *h = fopen(f, "wb"); fwrite(o.data(), 4, o.size(), h); fclose(h); printf("%s\n", f); fflush(stdout); }
}
