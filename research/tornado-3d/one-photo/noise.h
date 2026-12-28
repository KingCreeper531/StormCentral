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

