// The sky all round, once: heaps of evening cloud with a low sun behind them, the storm's roof, rain on the far side. dome out.f32 sunaz sunel rainaz
#include "noise.h"
static V SUN; static F RAZ;
static inline F ang(F a, F b) { F d = a - b; return d - 6.2831853f * roundf(d / 6.2831853f); }
static inline F dens(V p, bool fine) { // km
  F g = sqrtf(p.x * p.x + p.y * p.y), a = atan2f(p.x, p.y), side = expf(-powf(ang(a, .25f) / 1.25f, 2.f)); // the open side
  F wx = tex(SOFT, p.x / 23, p.y / 23, p.z / 11) - .5f, wy = tex(SOFT, p.x / 23 + .5f, p.y / 23, p.z / 11 + .3f) - .5f; F x = p.x + wx * 3.2f, y = p.y + wy * 3.2f;
  F big = tex(SOFT, x / 17 + .13f, y / 17 + .37f, p.z / 13), n = tex(CLOUD, x / 6.1f, y / 6.1f, p.z / 4.2f), m = .5f, f = .5f; if (fine) { m = tex(CLOUD, x / 1.9f + .3f, y / 1.9f, p.z / 1.5f); f = tex(CLOUD, x / .57f, y / .57f + .6f, p.z / .5f); }
  F v = big * .36f + n * .36f + m * .19f + f * .09f; 
  F heaps = step(.9f, 1.3f, p.z) * (1 - step(3.4f, 6.2f, p.z + 1.2f * (big - .5f))); F c1 = sat((v - mix(.33f, .475f, side)) * 9) * heaps;           // heaps and layers, broken on the open side
  F roof = step(5.6f, 6.6f, p.z + 1.6f * (v - .5f)) * (1 - step(8.2f, 9, p.z)); F c2 = sat((v - mix(.30f, .47f, side * step(9, 16, g))) * 6) * roof;
  return c1 * 7.f + c2 * 3.2f; }
static V clear(V d) { F e = max(d.z, 0.f), s = max(0.f, dot(norm(V(d.x, d.y, 0)), norm(V(SUN.x, SUN.y, 0)))); V c = mix(V(.23f, .34f, .40f), V(.95f, .82f, .50f), expf(-e * 5.5f)); c = c * (.45f + .55f * s) + V(2.6f, 1.75f, .75f) * (powf(max(dot(d, SUN), 0.f), 7.f) * expf(-e * 3.f)); return c; }
int main(int n, char **a) { make_noise(); F z = atof(a[2]) * .01745329f, el = atof(a[3]) * .01745329f; RAZ = atof(a[4]) * .01745329f; SUN = V(sinf(z) * cosf(el), cosf(z) * cosf(el), sinf(el)); const int W = 4096, H = 1024; vector<F> o(W * H * 3);
#pragma omp parallel for schedule(dynamic, 4)
  for (int j = 0; j < H; j++) for (int i = 0; i < W; i++) { F A = (i + .5f) / W * 6.2831853f - 3.14159265f, E = (j + .5f) / H * 1.5707963f; V d(sinf(A) * cosf(E), cosf(A) * cosf(E), sinf(E)); V bg = clear(d), col(0); F tr = 1, t = max(.7f / max(d.z, .012f), 1.6f), end = min(9 / max(d.z, .001f), 46.f); int it = 0; F jit = rnd(j * W + i);
    while (t < end && tr > .012f && it++ < 260) { F st = max(.045f, t * .013f); V p = d * (t + st * jit); p.z += t * t / 12700; F k = dens(p, true); if (k > .001f) { F s = 0, l = .05f, last = 0; for (int q = 0; q < 6; q++) { V e = p + SUN * ((l + last) * .5f); s += dens(e, q < 2) * (l - last); last = l; l *= 2.3f; } F u = dens(p - V(0, 0, .22f), false) * .5f + dens(p - V(0, 0, .7f), false) * .8f; F cs = dot(d, SUN), ph = .55f + 1.6f * powf(max(cs, 0.f), 6.f); F deep = sat(1 - k / 9);
        V lamp = V(3.6f, 2.75f, 1.45f) * ((.72f * expf(-s) + .22f * expf(-s * .22f) + .06f * expf(-s * .05f)) * ph); V under = mix(V(.052f, .064f, .066f), clear(norm(V(d.x, d.y, .10f))) * .22f, .55f) * (.35f + .65f * expf(-u)); V L = lamp * .62f + under; (void)deep; F ab = 1 - expf(-k * st), h = expf(-t / 30); L = L * h + clear(norm(V(d.x, d.y, .03f))) * (.55f * (1 - h)); col = col + L * (tr * ab); tr *= 1 - ab; } t += st; }
    V c = col + bg * tr; { F q = expf(-powf(ang(A, RAZ) / .95f, 2.f)), w = tex(SOFT, A * .95f + E * .25f, E * .35f, .2f) * .55f + tex(CLOUD, A * 3.1f + E * .8f, E * .5f, .6f) * .30f + tex(CLOUD, A * 1.7f, E * 3.2f, .3f) * .15f, r = sat(q * 1.45f * (.55f + .9f * w)) * expf(-powf(E / .9f, 2.f)); F sh = tex(CLOUD, A * 2.3f + E * .55f, E * .30f, .8f), sh2 = tex(CLOUD, A * 6.7f + E * 1.6f, E * .35f, .1f); c = mix(c, V(.056f, .073f, .078f) * (.10f + 1.1f * step(.30f, .72f, w * .5f + sh * .35f + sh2 * .15f)) * (.75f + 2.3f * expf(-E * 7)), r * .92f); }
    F *q = &o[(j * W + i) * 3]; q[0] = c.x; q[1] = c.y; q[2] = c.z; }
  FILE *h = fopen(a[1], "wb"); fwrite(o.data(), 4, o.size(), h); fclose(h); }
