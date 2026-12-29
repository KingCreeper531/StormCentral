#include "noise.h"
// ---------------------------------------------------------------- what the photo gave (shape.txt): per height the dense core's and the dust sheath's left and right edge
struct Row { F z, cl, cr, sl, sr; };
static vector<Row> ROWS; static F ZTOP, SIZE = 1;
static F T; static const F SPIN = .55f; // time (s); turns of the core (rad/s)
static void load_scene(const char *f); // cloud base and dust
static void load_shape(const char *f) { ifstream in(f); Row r; while (in >> r.z >> r.cl >> r.cr >> r.sl >> r.sr) ROWS.push_back(r); ZTOP = ROWS.back().z; }
static inline Row at(F z) {
  if (z <= ROWS[0].z) return ROWS[0]; int n = ROWS.size(); if (z >= ZTOP) { Row r = ROWS[n - 1], q = ROWS[n - 3]; F u = z - ZTOP, k = 1 / (r.z - q.z); F g = u * (1 + u * .004f); return {z, r.cl + min((r.cl - q.cl) * k, -.15f) * g, r.cr + max((r.cr - q.cr) * k, .15f) * g, r.sl + min((r.sl - q.sl) * k, -.2f) * g, r.sr + max((r.sr - q.sr) * k, .2f) * g}; }
  int i = 0; while (ROWS[i + 1].z < z) i++; F t = (z - ROWS[i].z) / (ROWS[i + 1].z - ROWS[i].z); const Row &a = ROWS[i], &b = ROWS[i + 1]; return {z, mix(a.cl, b.cl, t), mix(a.cr, b.cr, t), mix(a.sl, b.sl, t), mix(a.sr, b.sr, t)}; }
// noise that turns with the air: the inside faster than the outside. Two copies, each started anew before it's wound up, faded into each other.
static inline F whirl(const vector<F> &N3, F x, F y, F z, F d, F w, F k, F kz, F twist, F rise, F off) {
  F s = 0, vv = 0; const F P = 9; for (int i = 0; i < 2; i++) { F u = T / P + i * .5f; F ph = u - fl(u), a = w * (ph - .5f) * P + SPIN * .35f * T + z * twist, c = cosf(a), q = sinf(a), g = 1 - fabsf(2 * ph - 1); F e = fl(u) * .37f + i * .5f + off; vv += g * g; s += g * tex(N3, (x * c + y * q) * k + e, (-x * q + y * c) * k + e * .7f, z * kz - T * rise + e * .3f); }
  return .5f + (s - .5f) / sqrtf(vv); }
static inline F spin(F d, F r) { return SPIN * (d < r ? 1 : powf(r / d, 1.6f)); }
struct Air { F cloud, dust, roof = 0; };
static F DZ[8], DL[8], DR[8]; // the dust at the foot: height, how far out to the left and to the right
static F KK = 1, DECK = 1, DECKNOW = 1, DUST = 1, BITS_N = 46, FADE = 0, FS = 1, SHEATH = 1, WHITE = 1; static V LT(1.17f, .97f, .62f); // grid size, how much of our own cloud base, how thick the foot's dust, things in the air, where the funnel fades into the cloud, size of the foot, the light's colour
static V TINT(1, 1, 1); // the cloud's colour, when the film gave it one
static F ZOOM = 1; // 1 = a picture 46 degrees wide; less when the photo shows a narrower piece: haze and far trees get lower with it
static F FROM = 0, HAZE0 = 0, HAZE1 = 0, LEAVE = .997f, FULL = .9999f, UP = 0; static V DLT(1, 1, 1); // the funnel ends at this height, below it there's only dust; how light that dust is; LEAVE, FULL: between which directions our own sky takes over (cosines)
static F BASE = 640; // the cloud's lower side, near the tornado
static void load_scene(const char *f) { ifstream in(f); in >> BASE; for (int i = 0; i < 8; i++) in >> DZ[i] >> DL[i] >> DR[i]; in >> KK >> DECK >> DUST >> BITS_N >> FADE >> LT.x >> LT.y >> LT.z >> SHEATH >> WHITE; FS = 0; for (int i = 0; i < 8; i++) FS += (DL[i] + DR[i]) / 16 / 137.5f; for (int i = 0; i < 8; i++) { DZ[i] /= FS; DL[i] /= FS; DR[i] /= FS; } if (!in) { fprintf(stderr, "scene.txt: cloud base, then 8 rows of dust, then the settings\n"); exit(1); } F q; if (in >> q) ZOOM = q; V c; if (in >> c.x >> c.y >> c.z) TINT = c; if (in >> q >> c.x >> c.y >> c.z) { FROM = q; DLT = c; if (in >> q >> c.x) { HAZE0 = q; HAZE1 = c.x; if (in >> q >> c.x) { LEAVE = q; FULL = c.x; } } } }
static inline F ridge(F n) { return 1 - fabsf(2 * n - 1); }
static Air near(V p) { // everything that turns with the tornado
  Air o{0, 0}; if (p.z < -5) return o; F z = max(p.z, 0.f); Row r = at(z); F cx = (r.cl + r.cr) * .5f, cr = (r.cr - r.cl) * .5f, sx = (r.sl + r.sr) * .5f, sr = (r.sr - r.sl) * .5f;
  F x = p.x - cx, y = p.y, d = sqrtf(x * x + y * y), X = p.x - sx, D = sqrtf(X * X + y * y);
  // the core: cloud, dense; its skin drawn out into streaks that climb and wind
  if (d < cr * 1.5f + 30) {
    F w = spin(d, cr), n = whirl(CLOUD, x, y, z, d, w, .0042f, .0016f, .0035f, .010f, 0), a = whirl(CLOUD, x, y, z, d, w, .0135f, .0034f, .0055f, .022f, .3f), b = whirl(CLOUD, x, y, z, d, w, .043f, .0100f, .0068f, .045f, .6f);
    F thin = min(1.f, cr / 60), e = (n - .5f) * .9f + (a - .5f) * .8f + (b - .5f) * .42f, edge = cr * (1 + e * .30f) + e * 7 * thin, v = sat((edge - d) / (4 * max(thin, .5f) + cr * .05f) + .5f); o.cloud = v * .055f * powf(thin, -.75f) * sat(.35f + 1.1f * a); if (FADE > 0) o.cloud *= 1 - step(ZTOP - FADE, ZTOP + FADE * .3f, z); if (FROM > 0) o.cloud *= step(FROM - 22, FROM + 14, z + 40 * (a - .5f));
  }
  // the sheath: dust and thin cloud round it, in veils, see-through at the rim
  if (D < sr * 1.35f + 30) {
    F w = spin(D, sr * .6f), n = whirl(SOFT, X, y, z, D, w, .0036f, .0012f, .0050f, .012f, .2f), a = whirl(CLOUD, X, y, z, D, w, .0115f, .0022f, .0068f, .026f, .4f), b = whirl(CLOUD, X, y, z, D, w, .036f, .0064f, .0080f, .055f, .8f);
    F m = n * .34f + ridge(a) * .30f + a * .16f + b * .20f, e = (n - .5f) * .9f + (a - .5f) * .8f + (b - .5f) * .4f, q = D / (sr * (1 + e * .20f) + 1), v = 1 - step(.62f, 1.08f, q); v *= .22f + 1.05f * step(.36f, .72f, m); o.dust += SHEATH * v * .0220f * mix(1.15f, .75f, step(0, 420, z)) * (HAZE1 > 0 ? 1 - step(HAZE0 + UP, HAZE1 + UP, z + 50 * (n - .5f)) : 1); // open at the top: the dust fades into the cloud
  }
  // at the foot: earth that's torn loose, thrown out and carried round, in plumes that each have their own size
  if (z < 330 * FS && DUST > 0) { V P = p * (1 / FS); F z = P.z > 0 ? P.z : 0.f, got = 0;
    F g = sqrtf(P.x * P.x + P.y * P.y); if (g < 440) {
      F w0 = spin(g, 105) * .8f, zz = z * (1 + 1.5f * (whirl(SOFT, P.x, P.y, 0, g, w0, .0026f, 0, 0, .008f, .7f) - .5f)); int i = 0; while (i < 6 && DZ[i + 1] < zz) i++; F t = sat((zz - DZ[i]) / (DZ[i + 1] - DZ[i])), cs = P.x / (g + 1), Rd = mix(mix(DL[i], DL[i + 1], t), mix(DR[i], DR[i + 1], t), .5f + .5f * cs); // the photo's outline of the dust, left and right; round in between
      { F az = atan2f(P.y, P.x) - .10f * T, k = 1 - cs * cs * cs * cs; Rd *= 1 + k * (.15f * sinf(2 * az + 1.1f + z * .006f) + .10f * sinf(3 * az + 4.0f - z * .011f) + .07f * sinf(5 * az + 2.2f + z * .017f)); } // lobes of our own where the photo tells nothing
      F w = spin(g, 105) * .8f, tw = -.0052f * g; F c0 = cosf(tw), s0 = sinf(tw), U = P.x * c0 + P.y * s0, W = -P.x * s0 + P.y * c0;
      F big = whirl(SOFT, U, W, z, g, w, .0022f, .0020f, .004f, .012f, .15f), n = whirl(CLOUD, U, W, z, g, w, .0046f, .0056f, .003f, .030f, .1f), a = whirl(CLOUD, U, W, z, g, w, .0125f, .0120f, .004f, .060f, .5f), b = whirl(CLOUD, U, W, z, g, w, .038f, .034f, .005f, .11f, .9f);
      F e = (big - .5f) * 1.9f + (n - .5f) * 1.35f + (a - .5f) * .62f + (b - .5f) * .34f, q = g / Rd, v = step(0, 1, (1.04f + e * .62f - q) / .30f), hole = sat(n * 1.7f + a * .9f + b * .5f - 1.02f); // torn into plumes at the rim
      got += v * mix(.050f, .060f * hole, step(.45f, .85f, q)) * mix(1.f, .30f, step(70, 215, z + 60 * (n - .5f)));
      F low = sat((22 + 60 * (n - .5f) + 40 * (a - .5f) - z) / 14) * step(2.4f, .9f, g / 165) * sat(a * 2.2f + n * 1.2f - 1.35f); got += low * .024f; } o.dust += got * DUST / FS; }
  return o; }
static inline F deck(V p, bool fine) { // the cloud it hangs from: a ragged, lowered base, wound round the funnel
  if (DECKNOW <= 0 || p.z < BASE - 300 || p.z > 1700) return 0;
  F g = sqrtf(p.x * p.x + p.y * p.y), a = -2.3f * expf(-g / 800) - .035f * T * expf(-g * g / 1.2e6f), c = cosf(a), s = sinf(a), U = p.x * c - p.y * s, W = p.x * s + p.y * c;
  F big = tex(SOFT, U / 5200 + .2f, W / 5200, .3f), n = tex(SOFT, U / 1500, W / 1500 + .4f, p.z / 1300) , m = tex(CLOUD, U / 620 + .7f, W / 620, p.z / 480 - T * .004f), f = .5f; if (fine) { F lg = logf(g + 150), th = atan2f(U, W); f = tex(CLOUD, U / 210, W / 210 + .2f, p.z / 170 - T * .010f) * .52f + tex(CLOUD, U / 68, W / 68, p.z / 60 - T * .02f) * .24f + tex(SOFT, lg * 2.2f + th * .32f, p.z / 420, .4f) * .24f; }
  F base = BASE + 420 * step(250, 1500, g) + 300 * (big - .5f) * step(300, 1500, g) + 260 * (n - .5f) + 170 * (m - .5f) + 100 * (f - .5f); F v = sat((p.z - base) / 95); if (v <= 0) return 0;
  F far = mix(3000.f, 900.f, step(-.3f, .5f, p.y / (g + 1))); F out = 1 - step(far, far * 1.5f, g + 700 * (n - .5f) + 500 * (m - .5f)); return v * out * .022f * DECKNOW; } // towards the open sky it ends soon, as in the photo
// the near air on a fine grid, once per picture
static const int NX = 376, NZ = 324; static F NC = 2.5f; static vector<F> NA, ND;
static inline bool cell(V p, int &q, F &u, F &v, F &w) { F i = p.x / NC + NX * .5f - .5f, j = p.y / NC + NX * .5f - .5f, k = p.z / NC - .5f; if (!(i > 0 && j > 0 && i < NX - 1.01f && j < NX - 1.01f && k < NZ - 1.01f)) return false; k = max(k, 0.f); int a = i, b = j, c = k; u = i - a; v = j - b; w = k - c; q = (c * NX + b) * NX + a; return true; }
static inline F tri(const vector<F> &g, int q, F u, F v, F w) { const F *t = &g[q]; const int B = NX, C = NX * NX; return mix(mix(mix(t[0], t[1], u), mix(t[B], t[B + 1], u), v), mix(mix(t[C], t[C + 1], u), mix(t[C + B], t[C + B + 1], u), v), w); }
static void fill_near() { NA.resize((size_t)NX * NX * NZ); ND.resize(NA.size());
#pragma omp parallel for schedule(dynamic, 2)
  for (int k = 0; k < NZ; k++) for (int j = 0; j < NX; j++) for (int i = 0; i < NX; i++) { Air a = near(V((i + .5f - NX * .5f) * NC, (j + .5f - NX * .5f) * NC, (k + .5f) * NC)); F rim = min(min(i, NX - 1 - i), min(j, NX - 1 - j)) / 14.f, tp = (NZ - 1 - k) / 30.f; F q = sat(rim) * sat(tp); NA[((size_t)k * NX + j) * NX + i] = a.cloud * q; ND[((size_t)k * NX + j) * NX + i] = a.dust * q; } }
static inline Air air(V p, bool fine) { Air o{deck(p, fine), 0}; o.roof = o.cloud; int q; F u, v, w; if (cell(p, q, u, v, w)) { o.cloud += tri(NA, q, u, v, w); o.dust += tri(ND, q, u, v, w); } return o; }
static inline F thick(V p) { int q; F u, v, w, o = 0; if (cell(p, q, u, v, w)) o = tri(NA, q, u, v, w) + tri(ND, q, u, v, w); return o; }

// ---------------------------------------------------------------- light: the photo's own sky, from all sides
static const int SW = 4096, SH = 1024; static vector<V> KD, KC; static const int KX = 188, KZ = 162; static F KS = 5; static vector<V> KEY; // the bright part of the sky, sharper
static vector<V> HOR; static vector<F> SKY; static vector<V> LD, LC; static V SUN; static F SUNK = 0;
static vector<F> SKY2; static vector<V> HOR2; static F AWAY = 0; // the sky without what hangs near the tornado in the photo, and how far we've left the photo's side
static inline V sky(V d, const vector<F> &S_ = SKY) { F a = atan2f(d.x, d.y) / 6.2831853f + .5f, e = asinf(min(max(d.z, 0.f), 1.f)) / 1.5707963f; F i = a * SW - .5f, j = min(max(e * SH - .5f, 0.f), SH - 1.001f); int i0 = (int)fl(i), j0 = j; F u = i - i0, v = j - j0; i0 = (i0 + SW) % SW; int i1 = (i0 + 1) % SW; const F *A = &S_[(j0 * SW) * 3], *B = A + SW * 3; F r[3]; for (int k = 0; k < 3; k++) r[k] = mix(mix(A[i0 * 3 + k], A[i1 * 3 + k], u), mix(B[i0 * 3 + k], B[i1 * 3 + k], u), v); return V(r[0], r[1], r[2]); }
static void load_sky(const char *f) { SKY.resize(SW * SH * 3); FILE *h = fopen(f, "rb"); if (!h || fread(SKY.data(), 4, SKY.size(), h) != SKY.size()) { fprintf(stderr, "no sky\n"); exit(1); } fclose(h);
  SKY2 = SKY; if (FILE *g = fopen("sky-far.f32", "rb")) { if (fread(SKY2.data(), 4, SKY2.size(), g) != SKY2.size()) SKY2 = SKY; fclose(g); }
  for (int w = 0; w < 2; w++) for (int i = 0; i < 72; i++) { V s(0); for (int k = 0; k < 40; k++) for (int j = 0; j < 6; j++) { F A = ((i + .5f) / 72 * 2 - 1) * 3.14159265f + (k / 39.f - .5f) * .5f, E = .02f + j * .03f; s = s + sky(V(sinf(A) * cosf(E), cosf(A) * cosf(E), sinf(E)), w ? SKY2 : SKY); } s = s * (1 / 240.f); F y = s.x * .3f + s.y * .6f + s.z * .1f; (w ? HOR2 : HOR).push_back(mix(s, LT * (y * .4f) + V(y * .6f), .85f)); }
  const int na = 10; F el[] = {4, 14, 32, 62}; F e0[] = {0, 8, 21, 46, 90}; for (int k = 0; k < 4; k++) for (int a = 0; a < (k == 3 ? 4 : na); a++) { int nn = k == 3 ? 4 : na; F az = (a + .5f * (k & 1)) / nn * 6.2831853f, e = el[k] * .01745329f; V s(0); F w = 0; for (int i = 0; i < 24; i++) for (int j = 0; j < 12; j++) { F A = az + ((i + .5f) / 24 - .5f) * 6.2831853f / nn, E = mix(e0[k], e0[k + 1], (j + .5f) / 12) * .01745329f; V c = sky(V(sinf(A) * cosf(E), cosf(A) * cosf(E), sinf(E))); s = s + c * cosf(E); w += cosf(E); }
    F om = 6.2831853f / nn * (sinf(e0[k + 1] * .01745329f) - sinf(e0[k] * .01745329f)); V D(sinf(az) * cosf(e), cosf(az) * cosf(e), sinf(e)), C = s * (om / w); bool br = (C.x + C.y + C.z) / om > .9f && k < 3; if (br) { KD.push_back(D); F y = (C.x + C.y + C.z) / 3; KC.push_back(mix(C, LT * (y * .45f) + V(y * .55f), .85f)); } F yl = (C.x + C.y + C.z) / 3; LD.push_back(D); LC.push_back(br ? V(0) : mix(C, V(yl * .99f, yl, yl), .6f)); // the film's strong tint isn't the light's own colour
    } fprintf(stderr, "%d bright directions\n", (int)KD.size()); }
// how thick the air is, and how much light reaches it, on a grid round the tornado: worked out once per picture
static const int GX = 112, GZ = 84; static F CX = 11, CZ = 11; static vector<F> THICK; static vector<V> GLOW, GLOW2; static vector<F> OPEN;
static inline F grid(const vector<F> &g, V p) { F i = p.x / CX + GX * .5f - .5f, j = p.y / CX + GX * .5f - .5f, k = p.z / CZ - .5f; if (i < 0 || j < 0 || i >= GX - 1 || j >= GX - 1 || k >= GZ - 1) return 0; k = max(k, 0.f); int a = i, b = j, c = k; F u = i - a, v = j - b, w = k - c; const F *t = &g[(c * GX + b) * GX + a]; const int B = GX, C = GX * GX; return mix(mix(mix(t[0], t[1], u), mix(t[B], t[B + 1], u), v), mix(mix(t[C], t[C + 1], u), mix(t[C + B], t[C + B + 1], u), v), w); }
static inline V grid(const vector<V> &g, V p) { F i = min(max(p.x / CX + GX * .5f - .5f, 0.f), GX - 1.01f), j = min(max(p.y / CX + GX * .5f - .5f, 0.f), GX - 1.01f), k = min(max(p.z / CZ - .5f, 0.f), GZ - 1.01f); int a = i, b = j, c = k; F u = i - a, v = j - b, w = k - c; const V *t = &g[(c * GX + b) * GX + a]; const int B = GX, C = GX * GX; return mix(mix(mix(t[0], t[1], u), mix(t[B], t[B + 1], u), v), mix(mix(t[C], t[C + 1], u), mix(t[C + B], t[C + B + 1], u), v), w); }
static V horizon(V d) { F a = (atan2f(d.x, d.y) / 6.2831853f + .5f) * 72 - .5f; int i = (int)fl(a); F u = a - i; return mix(mix(HOR[(i + 72) % 72], HOR[(i + 73) % 72], u), mix(HOR2[(i + 72) % 72], HOR2[(i + 73) % 72], u), AWAY); }
static V GROUNDLIGHT(.030f, .026f, .016f);
static inline V key(V p) { F i = min(max(p.x / KS + KX * .5f - .5f, 0.f), KX - 1.01f), j = min(max(p.y / KS + KX * .5f - .5f, 0.f), KX - 1.01f), k = min(max(p.z / KS - .5f, 0.f), KZ - 1.01f); int a = i, b = j, c = k; F u = i - a, v = j - b, w = k - c; const V *t = &KEY[(c * KX + b) * KX + a]; const int B = KX, C = KX * KX; return mix(mix(mix(t[0], t[1], u), mix(t[B], t[B + 1], u), v), mix(mix(t[C], t[C + 1], u), mix(t[C + B], t[C + B + 1], u), v), w); }
static void light(F time) {
  fill_near();
  int n = GX * GX * GZ; THICK.resize(n); GLOW.assign(n, V(0)); OPEN.assign(n, 0);
#pragma omp parallel for schedule(dynamic)
  for (int k = 0; k < GZ; k++) for (int j = 0; j < GX; j++) for (int i = 0; i < GX; i++) { Air a = air(V((i + .5f - GX * .5f) * CX, (j + .5f - GX * .5f) * CX, (k + .5f) * CZ), false); THICK[(k * GX + j) * GX + i] = a.cloud + a.dust; }
#pragma omp parallel for schedule(dynamic)
  for (int k = 0; k < GZ; k++) for (int j = 0; j < GX; j++) for (int i = 0; i < GX; i++) { V p((i + .5f - GX * .5f) * CX, (j + .5f - GX * .5f) * CX, (k + .5f) * CZ); V s(0); 
    for (size_t q = 0; q < LD.size(); q++) { F x = 0, t = 5, st = 11; for (int m = 0; m < 26; m++) { V e = p + LD[q] * t; if (e.z > GZ * CZ || fabsf(e.x) > GX * CX * .5f || fabsf(e.y) > GX * CX * .5f) break; x += grid(THICK, e) * st; t += st; st *= 1.09f; }
      if (LD[q].z > .5f && p.z < BASE) x += 3; // the storm's roof beyond the grid
      s = s + LC[q] * (.74f * expf(-x) + .20f * expf(-x * .25f) + .06f * expf(-x * .06f)); } // light that has bounced gets further
    F x = 0, t = 5, st = 11; for (int m = 0; m < 20; m++) { V e = p - V(0, 0, 1) * t; if (e.z < 0) break; x += grid(THICK, e) * st; t += st; st *= 1.12f; } s = s + GROUNDLIGHT * (2.2f * (.7f * expf(-x) + .3f * expf(-x * .15f)));
    GLOW[(k * GX + j) * GX + i] = s * .0796f; }
  KEY.assign(KX * KX * KZ, V(0));
#pragma omp parallel for schedule(dynamic)
  for (int k = 0; k < KZ; k++) for (int j = 0; j < KX; j++) for (int i = 0; i < KX; i++) { V p((i + .5f - KX * .5f) * KS, (j + .5f - KX * .5f) * KS, (k + .5f) * KS), s(0); for (size_t q = 0; q < KD.size(); q++) { F x = 0, t = 2.5f, st = 3.2f; for (int m = 0; m < 34; m++) { V e = p + KD[q] * t; if (e.z > NZ * NC || fabsf(e.x) > NX * NC * .5f || fabsf(e.y) > NX * NC * .5f) break; x += thick(e) * st; if (x > 9) break; t += st; st *= 1.075f; } if (p.z > BASE - 220) x += (deck(p + KD[q] * 90, false) * 160 + deck(p + KD[q] * 260, false) * 260) * step(BASE - 220, BASE + 60, p.z); s = s + KC[q] * (.80f * expf(-x) + .16f * expf(-x * .25f) + .04f * expf(-x * .06f)); } KEY[(k * KX + j) * KX + i] = s * .0796f; } }

// ---------------------------------------------------------------- the ground: flat fields, drawn in
static F EYE_G = 0; static vector<F> POLES; // x y height, then wires
static inline F gh(F x, F y) { return 2.5f * (tex(SOFT, x / 2300, y / 2300, .2f) - .5f) + .5f * (tex(SOFT, x / 190, y / 190, .6f) - .5f); }
static vector<vector<V>> FIELDS; static const int FW = 3072; static const F FM = 1.9686f; // the aerial photo, and smaller and smaller copies of it for what's far away; metres per pixel
static void load_fields() { FILE *h = fopen("fields.f32", "rb"); if (!h) return; FIELDS.push_back(vector<V>(FW * FW)); size_t n = fread((void *)FIELDS[0].data(), sizeof(V), FW * FW, h); fclose(h); if (sizeof(V) != 12 || n != (size_t)FW * FW) { fprintf(stderr, "fields.f32: wrong size\n"); exit(1); }
  for (int w = FW / 2; w >= 12; w /= 2) { const vector<V> &a = FIELDS.back(); vector<V> b(w * w); for (int j = 0; j < w; j++) for (int i = 0; i < w; i++) b[j * w + i] = (a[(2 * j) * 2 * w + 2 * i] + a[(2 * j) * 2 * w + 2 * i + 1] + a[(2 * j + 1) * 2 * w + 2 * i] + a[(2 * j + 1) * 2 * w + 2 * i + 1]) * .25f; FIELDS.push_back(b); } }
static V fields(F x, F y, F size) { int n = FIELDS.size(); F l = min(max(log2f(max(size / FM, 1.f)), 0.f), n - 1.01f); int k = l; V r[2]; for (int m = 0; m < 2; m++) { int w = FW >> (k + m); F i = (x / (FM * FW) + .5f) * w - .5f, j = (.5f - y / (FM * FW)) * w - .5f; int a = (int)fl(i), b = (int)fl(j); F u = i - a, v = j - b; auto q = [w](int c) { c = ((c % (2 * w)) + 2 * w) % (2 * w); return c < w ? c : 2 * w - 1 - c; }; const vector<V> &t = FIELDS[k + m]; r[m] = mix(mix(t[q(b) * w + q(a)], t[q(b) * w + q(a + 1)], u), mix(t[q(b + 1) * w + q(a)], t[q(b + 1) * w + q(a + 1)], u), v); } return mix(r[0], r[1], l - k); } // past its edge it's mirrored
static V ground(V p, V d, F t, V n0) {
  if (!FIELDS.empty()) { F seen = t * .0007f, deep = seen / max(-d.z, .002f); V c = fields(p.x, p.y, sqrtf(seen * deep)); auto left = [deep](F w) { return 1 / (1 + deep * deep / (w * w) * 4); }; F q = (tex(CLOUD, p.x / 3.1f, p.y / 3.1f, .2f) - .5f) * left(3.1f / 4), q2 = (tex(CLOUD, p.x / 23, p.y / 23, .4f) - .5f) * left(23 / 4.f), q4 = (tex(CLOUD, p.x / .52f, p.y / .52f, .3f) - .5f) * left(.13f); return c * max(.2f, 1 + q * 1.1f + q2 * .45f + q4 * 1.5f); } // what's finer than the aerial photo shows: clods and tufts

  F X = p.x * .966f + p.y * .259f, Y = -p.x * .259f + p.y * .966f; int fx = fl(X / 410), fy = fl(Y / 310); uint32_t h = hsh(fx * 7349 + fy * 9151 + 77); F kind = rnd(h);
  V c = kind < .42f ? V(.115f, .088f, .058f) : kind < .72f ? V(.070f, .088f, .034f) : V(.165f, .142f, .078f); // bare earth, young crop, stubble
  F row = X * (h & 1 ? 1 : 0) + Y * (h & 1 ? 0 : 1); F rows = .5f + .5f * sinf(row * 6.2832f / 1.0f + 2 * tex(SOFT, X / 40, Y / 40, .1f)); F ft = expf(-t / 85); c = c * (1 + ft * (kind < .72f ? .55f : .25f) * (rows - .5f) * 2);
  F q = tex(CLOUD, X / 3.1f, Y / 3.1f, .2f) - .5f, q2 = tex(CLOUD, X / 47, Y / 47, .4f) - .5f, q3 = tex(SOFT, X / 260, Y / 260, .7f) - .5f, q4 = tex(CLOUD, X / .52f, Y / .52f, .3f) - .5f; c = c * max(.15f, 1 + q * 1.1f * expf(-t / 190) + q2 * .75f + q3 * .8f + q4 * 1.5f * expf(-t / 28));
  F bx = fabsf(X / 410 - fl(X / 410 + .5f)) * 410, by = fabsf(Y / 310 - fl(Y / 310 + .5f)) * 310, b = min(bx, by); if (b < 7) c = mix(V(.085f, .092f, .045f) * (1 + q), c, step(2.5f, 7, b));
  return c; }
static bool pole(V o, V d, F &t, V &c) { bool any = false; for (size_t i = 0; i + 2 < POLES.size(); i += 3) { F px = POLES[i], py = POLES[i + 1], ht = POLES[i + 2]; F ox = o.x - px, oy = o.y - py, A = d.x * d.x + d.y * d.y, B = ox * d.x + oy * d.y, R = .16f, C = ox * ox + oy * oy - R * R, D = B * B - A * C; if (D > 0) { F s = (-B - sqrtf(D)) / A, z = o.z + d.z * s; if (s > .5f && s < t && z < ht) { t = s; c = V(.045f, .036f, .028f); any = true; } }
    // the cross-arm: along the line of poles' normal
    if (fabsf(d.y * .966f - d.x * -.259f) > 1e-4f) { F ny = .966f, nx = -.259f; F s = ((px - o.x) * nx + (py - o.y) * ny) / (d.x * nx + d.y * ny); if (s > .5f && s < t) { V e = o + d * s; F u = (e.x - px) * ny - (e.y - py) * nx; if (fabsf(u) < 1.25f && fabsf(e.z - ht + .55f) < .07f) { t = s; c = V(.045f, .036f, .028f); any = true; } } } }
  return any; }
static F HAZE = 1 / 26000.f;
static F woods(V d) { F a = atan2f(d.x, d.y) / ZOOM; return ZOOM * (.0006f + .0030f * powf(tex(SOFT, a * 1.7f, .3f, .4f), 2.f) + .0040f * step(.50f, .75f, tex(SOFT, a * 6.1f, .1f, .8f)) * (.2f + .9f * tex(CLOUD, a * 43, .7f, .2f) * (.5f + tex(CLOUD, a * 171, .2f, .5f)))); } // far trees and farms on the horizon
static V back(V o, V d, F &t, bool &g) { // what's behind the air: ground, a pole, the sky
  t = 1e9f; g = false; V c(0); if (d.z < -1e-4f) { F s = -o.z / d.z; for (int i = 0; i < 4; i++) { V p = o + d * s; s += (p.z - gh(p.x, p.y)) / -d.z * .8f; } if (s < 30000) { t = s; g = true; } }
  V pc; F tp = t; bool ip = pole(o, d, tp, pc); if (ip) { t = tp; g = true; }
  V hz = horizon(d);
  if (!g) { F lo = .55f * expf(-d.z * 38 / ZOOM); if (d.z < woods(d)) return hz * .20f + V(.006f, .008f, .006f); V s = AWAY <= 0 ? sky(d) : AWAY >= 1 ? sky(d, SKY2) : mix(sky(d), sky(d, SKY2), AWAY); return s * (1 - lo) + hz * (.85f * lo); }
  V p = o + d * t; V alb = ip ? pc : ground(p, d, t, V(0, 0, 1)); V L(0); F dt = hypotf(p.x, p.y);
  for (size_t q = 0; q < LD.size(); q++) L = L + LC[q] * (ip ? .5f : LD[q].z) * (LD[q].z > .5f ? .3f : 1); for (size_t q = 0; q < KD.size(); q++) { F x = 0; if (dt < 1600) for (int m = 0; m < 14; m++) x += thick(p + KD[q] * (20.f + m * 62)) * 62; L = L + KC[q] * ((ip ? .5f : KD[q].z + .04f) * (.12f + .88f * expf(-x))); } 
  c = alb * L * .3183f; if (!ip) { F fr = powf(1 + d.z, 5.f); c = c + hz * (.015f * fr); }
  F h = expf(-t * HAZE - max(t - 1500, 0.f) / 9000); return c * h + hz * .26f * (1 - h); }

// ---------------------------------------------------------------- things in the air: boards and branches, a few, small
struct Bit { F r, a, z, w, s, tum; }; static vector<Bit> BITS;
static void bits() { for (int i = 0; i < BITS_N; i++) { F u = rnd(i * 13 + 5), v = rnd(i * 13 + 6); BITS.push_back({90 + 210 * sqrtf(u), rnd(i * 13 + 7) * 6.2832f, 12 + 330 * v * v, 0, .5f + 2.4f * powf(rnd(i * 13 + 8), 3.f), rnd(i * 13 + 9) * 6.28f}); } }

static bool bit(V o, V d, F &t) { bool any = false; for (const Bit &b : BITS) { F a = b.a + .30f * powf(105 / b.r, 1.1f) * T * 1.6f, z = b.z + 9 * sinf(T * .7f + b.tum); V c = V(b.r * cosf(a), b.r * sinf(a), z) - o; F s = dot(c, d); if (s < 5 || s > t) continue; V e = c - d * s; F q = b.tum + T * (2 + b.s); V l(cosf(q) * .9f, sinf(q * .7f) * .5f, sinf(q)); l = norm(l); F al = dot(e, l), r2 = dot(e, e) - al * al * .8f; if (r2 < b.s * b.s * .16f) { t = s; any = true; } } return any; }
static inline V plain(V c) { F y = c.x * .3f + c.y * .6f + c.z * .1f; return LT * y; }
static V render(V o, V d, F jit) {
  F end; bool g; V bg = back(o, d, end, g); if (bit(o, d, end)) { g = true; bg = V(.004f, .004f, .004f); } V col(0); F tr = 1;
  F top = 1650, q0 = 0, q1 = min(end, 7000.f); if (fabsf(d.z) > 1e-6f) { F u = (0 - o.z) / d.z, v = (top - o.z) / d.z; if (u > v) swap(u, v); q0 = max(q0, u); q1 = min(q1, v); }
  F s = q0; int it = 0; V hz = horizon(d);
  F b = o.x * d.x + o.y * d.y, a2 = max(d.x * d.x + d.y * d.y, 1e-6f), tc = -b / a2; F near = sqrtf(max(0.f, o.x * o.x + o.y * o.y - b * b / a2)); // how close the line passes the axis
  while (s < q1 && tr > .008f && it++ < 700) {
    V p = o + d * s; F gx = sqrtf(p.x * p.x + p.y * p.y); Row r = at(max(p.z, 0.f)); F w = max(max(fabsf(r.sl), r.sr) * 1.35f + 30, p.z < 330 * FS ? 380.f * FS : 0.f), st; w = min(w, 640.f * KK); if (p.z > 820 * KK) w = 0;
    if (gx > w) { st = max(7.f, (gx - w) * .8f); if (p.z > BASE - 300) st = min(st, min(max(14.f, s * .012f), 20.f)); else if (d.z > 0) st = min(st, max(8.f, (BASE - 300 - p.z) / d.z)); } else st = 3.4f;
    F j = s + st * jit; V m = o + d * j; Air k = air(m, true); F x = k.cloud + k.dust;
    if (x > 1e-6f) { V L = grid(GLOW, V(m.x, m.y, min(m.z, 760.f * KK))) * mix(1.f, .25f, step(700 * KK, 1100 * KK, m.z)); bool in = fabsf(m.x) < NX * NC * .5f && fabsf(m.y) < NX * NC * .5f && m.z < NZ * NC;
      V kl(0); F ph = .75f; if (in) kl = key(m); else { for (size_t q = 0; q < KD.size(); q++) { F y = deck(m + KD[q] * 70, false) * 120 + deck(m + KD[q] * 230, false) * 260; kl = kl + KC[q] * (.0796f * (.8f * expf(-y) + .16f * expf(-y * .25f))); } } { F cs = 0, bk = 0, bw = 0; for (size_t q = 0; q < KD.size(); q++) { F g_ = dot(d, KD[q]), y_ = KC[q].y; cs = max(cs, g_); bk += y_ * max(-g_, 0.f); bw += y_; } ph = .62f + .95f * powf(max(cs, 0.f), 9.f) + .9f * bk / max(bw, 1e-4f); } // thin dust in front of the light glows
      L = L + kl * ph; if (in) { F h = thick(m + V(m.x, m.y, 0) * (7.f / max(gx, 20.f))) * 12; L = L * (.62f + .50f * expf(-h * 1.6f)); }
      V alb = (V(.80f * TINT.x, .82f * TINT.y, .84f * TINT.z) * (WHITE * (k.cloud - k.roof) + k.roof) + V(.50f * DLT.x, .40f * DLT.y, .30f * DLT.z) * k.dust) * (1 / x); F ab = 1 - expf(-x * st), hf = expf(-j * HAZE); V S = alb * L * .62f; col = col + (S * hf + hz * .10f * (1 - hf)) * (tr * ab); tr *= 1 - ab; }
    s += st; }
  tr = max(0.f, tr - .008f) / .992f; if (!g) bg = mix(plain(bg), bg, tr); // what's dimmed by dust shows the light's colour, not the film's
  return col + bg * tr; }

int main(int n, char **a) { // one shape sky W H spp < "file t cx cy cz tx ty tz fov seed"; writes raw light
  make_noise(); load_shape(a[1]); load_scene("scene.txt"); NC *= KK; KS *= KK; CX *= KK; CZ *= KK; load_sky(a[2]); load_fields(); bits(); int W = atoi(a[3]), H = atoi(a[4]), spp = atoi(a[5]); if (n > 6) { ifstream in(a[6]); F v; while (in >> v) POLES.push_back(v); } char f[512]; F t, c[3], g[3], fov; int seed; vector<F> out(W * H * 3); F last = -1e9f;
  while (scanf("%500s %f %f %f %f %f %f %f %f %d", f, &t, c, c + 1, c + 2, g, g + 1, g + 2, &fov, &seed) == 10) { T = t; { F front = -c[1] / (hypotf(c[0], c[1]) + .01f), dn = DECK >= 1 ? 1 : DECK * (1 - (ZOOM < 1 ? step(LEAVE, FULL, front) : step(.55f, .92f, front))); if (dn != DECKNOW) last = -1e9f; DECKNOW = dn; AWAY = 1 - (ZOOM < 1 ? step(LEAVE, FULL, front) : step(.78f, .985f, front)); } UP = LEAVE < .99f ? 45 * AWAY : 0; if (t != last) { light(t); last = t; } V O(c[0], c[1], c[2]), fw = norm(V(g[0], g[1], g[2]) - O), rt = norm(cross(fw, V(0, 0, 1))), up = cross(rt, fw); F k = tanf(fov * .00872665f);
#pragma omp parallel for schedule(dynamic, 2)
    for (int j = 0; j < H; j++) for (int i = 0; i < W; i++) { V s(0); for (int q = 0; q < spp; q++) { uint32_t h = (j * W + i) * 11 + q * 3 + seed * 91711; F x = (i + (spp > 1 ? ((q & 1) + rnd(h)) * .5f : .5f)) / W * 2 - 1, y = (1 - (j + (spp > 1 ? ((q >> 1 & 1) + rnd(h + 1)) * .5f : .5f)) / H * 2) * H / W; s = s + render(O, norm(fw + rt * (x * k) + up * (y * k)), rnd(h + 2)); } F *o = &out[(j * W + i) * 3]; o[0] = s.x / spp; o[1] = s.y / spp; o[2] = s.z / spp; }
    FILE *h = fopen(f, "wb"); fwrite(out.data(), 4, out.size(), h); fclose(h); printf("%s\n", f); fflush(stdout); } }
