/*
 * What a Stormy program needs when it's compiled to machine code (src/lib/stormy/compiler/native.ts prints the C that
 * includes this). Every operation gives the bits WebAssembly gives. Vectors are 128 bits wide, as there: x86-64 with
 * SSE4.1 at least, or ARM64. For clang, or GCC 12 and newer.
 *
 * Compile with -ffp-contract=off -fno-strict-aliasing -fwrapv and never with -ffast-math.
 *
 * Memory: like WebAssembly's, one block that a program can't leave. An address has 32 bits, and the 4 GB it can reach
 * (and a little more, for the fixed offsets) are set aside, with nothing behind the part in use. A place outside ends the
 * process, whatever mistake a program or the compiler makes. Places in arrays are checked before that, by the program.
 */
#ifndef STORMY_H
#define STORMY_H
#include <math.h>
#include <setjmp.h>
#include <stddef.h>
#include <stdint.h>
#include <string.h>
#if defined(__x86_64__)
#include <smmintrin.h>
#elif defined(__aarch64__)
#include <arm_neon.h>
#else
#error "Stormy's native code is for x86-64 and ARM64."
#endif
#if __BYTE_ORDER__ != __ORDER_LITTLE_ENDIAN__
#error "Stormy's native code is for little-endian processors."
#endif
#ifdef __FAST_MATH__
#error "-ffast-math would change the answers."
#endif

#ifdef __cplusplus
extern "C" {
#endif

/* ── A running program ─────────────────────────────────────────────────── */

/** Free bytes kept after the last array: a loop's last lanes may read and write back there. The same as in wasm.ts. */
#define ST_PAD 1024u
#define ST_PAGE 65536u

typedef struct st_vm {
  uint8_t *mem;
  /** The first free byte. */
  uint32_t top;
  /** Why a program stopped, as in wasm.ts: a `fail` text's number + 1, or -(line * 4 + reason). */
  int32_t oops;
  /** Bytes in use, whole pages. */
  uint32_t size;
  jmp_buf *back;
} st_vm;

typedef struct st_fn {
  const char *name;
  int args, rets;
  /** Numbers in and out as 64-bit decimals, which hold every kind exactly. 0, or 1 when it stopped (`oops` says why). */
  int (*call)(st_vm *, const double *args, double *rets);
} st_fn;

typedef struct st_program {
  const char *name;
  /** Bytes of the program's own struct, which begins with an st_vm. */
  uint32_t bytes;
  /** The first free byte behind the tables. */
  uint32_t top;
  void (*init)(st_vm *);
  void (*reset)(st_vm *);
  const st_fn *fns;
  int count;
} st_program;

/* stormy.c */
st_vm *st_open(const st_program *);
void st_close(st_vm *);
/** Makes at least `bytes` usable. 0 when there's no memory. */
int st_grow(st_vm *, uint64_t bytes);
/** Room for `bytes`, on a 16-byte step, all zero. */
uint32_t st_alloc(st_vm *, uint32_t bytes);
_Noreturn void st_stop(st_vm *, int32_t code);

double cr_sin(double), cr_cos(double), cr_asin(double), cr_exp(double), cr_atan2(double, double);

#ifdef __cplusplus
}
#endif

/* ── Numbers ───────────────────────────────────────────────────────────── */

#define ST_FN static inline __attribute__((always_inline, unused))
/* A union would do as well; compilers make nothing of this memcpy. */
#define ST_LOAD(name, type, as) ST_FN as st_##name(const uint8_t *m, uint32_t at, uint32_t more) { type v; memcpy(&v, m + (uint64_t)at + more, sizeof v); return (as)v; }
#define ST_STORE(name, type, from) ST_FN void st_##name(uint8_t *m, uint32_t at, uint32_t more, from x) { type v = (type)x; memcpy(m + (uint64_t)at + more, &v, sizeof v); }
ST_LOAD(load_u8, uint8_t, uint32_t)
ST_LOAD(load_i8, int8_t, uint32_t)
ST_LOAD(load_u16, uint16_t, uint32_t)
ST_LOAD(load_i16, int16_t, uint32_t)
ST_LOAD(load_i32, uint32_t, uint32_t)
ST_LOAD(load_u32, uint32_t, uint32_t)
ST_LOAD(load_f32, float, float)
ST_LOAD(load_f64, double, double)
ST_LOAD(i32_load8_u, uint8_t, uint32_t)
ST_LOAD(i32_load8_s, int8_t, uint32_t)
ST_LOAD(i32_load16_u, uint16_t, uint32_t)
ST_LOAD(i32_load16_s, int16_t, uint32_t)
ST_LOAD(i32_load, uint32_t, uint32_t)
ST_LOAD(f32_load, float, float)
ST_LOAD(f64_load, double, double)
ST_STORE(i32_store8, uint8_t, uint32_t)
ST_STORE(i32_store16, uint16_t, uint32_t)
ST_STORE(i32_store, uint32_t, uint32_t)
ST_STORE(f32_store, float, float)
ST_STORE(f64_store, double, double)

ST_FN float st_f32_of(uint32_t b) { float f; memcpy(&f, &b, 4); return f; }
ST_FN double st_f64_of(uint64_t b) { double f; memcpy(&f, &b, 8); return f; }
ST_FN uint32_t st_bits(float f) { uint32_t b; memcpy(&b, &f, 4); return b; }
ST_FN uint32_t st_shr_s(uint32_t a, uint32_t n) { return (uint32_t)((int32_t)a >> (n & 31)); }
ST_FN uint32_t st_div_s(uint32_t a, uint32_t b) { return b == 0xffffffffu ? 0u - a : (uint32_t)((int32_t)a / (int32_t)b); }
ST_FN uint32_t st_rem_s(uint32_t a, uint32_t b) { return b == 0xffffffffu ? 0u : (uint32_t)((int32_t)a % (int32_t)b); }
ST_FN uint32_t st_clz(uint32_t a) { return a ? (uint32_t)__builtin_clz(a) : 32u; }
/* Cut off, kept in range; "not a number" is 0. */
ST_FN uint32_t st_i32_f64(double x) { return x >= 2147483647.0 ? 0x7fffffffu : x <= -2147483648.0 ? 0x80000000u : x != x ? 0u : (uint32_t)(int32_t)x; }
ST_FN uint32_t st_u32_f64(double x) { return x >= 4294967295.0 ? 0xffffffffu : x > 0 ? (uint32_t)x : 0u; }
ST_FN uint32_t st_i32_f32(float x) { return st_i32_f64((double)x); }
ST_FN uint32_t st_u32_f32(float x) { return st_u32_f64((double)x); }

/* ── Vectors ───────────────────────────────────────────────────────────── */

#define ST_VEC(name, type) typedef type name __attribute__((vector_size(16)))
ST_VEC(st_u8, uint8_t); ST_VEC(st_i8, int8_t); ST_VEC(st_u16, uint16_t); ST_VEC(st_i16, int16_t);
ST_VEC(st_u32, uint32_t); ST_VEC(st_i32, int32_t); ST_VEC(st_i64, int64_t); ST_VEC(st_u64, uint64_t); ST_VEC(st_f32, float); ST_VEC(st_f64, double);
typedef uint8_t st_half_u8 __attribute__((vector_size(8)));
typedef int8_t st_half_i8 __attribute__((vector_size(8)));
typedef uint16_t st_half_u16 __attribute__((vector_size(8)));
typedef int16_t st_half_i16 __attribute__((vector_size(8)));
typedef st_u32 v128;

ST_FN v128 st_v(uint32_t a, uint32_t b, uint32_t c, uint32_t d) { return (v128){a, b, c, d}; }

ST_FN v128 st_v128_load(const uint8_t *m, uint32_t at, uint32_t more) { v128 v; memcpy(&v, m + (uint64_t)at + more, 16); return v; }
ST_FN void st_v128_store(uint8_t *m, uint32_t at, uint32_t more, v128 v) { memcpy(m + (uint64_t)at + more, &v, 16); }
#define ST_WIDEN(name, half, full) ST_FN v128 st_v128_##name(const uint8_t *m, uint32_t at, uint32_t more) { half h; memcpy(&h, m + (uint64_t)at + more, 8); return (v128)__builtin_convertvector(h, full); }
ST_WIDEN(load8x8_s, st_half_i8, st_i16)
ST_WIDEN(load8x8_u, st_half_u8, st_u16)
ST_WIDEN(load16x4_s, st_half_i16, st_i32)
ST_WIDEN(load16x4_u, st_half_u16, st_u32)
ST_FN v128 st_v128_load32_zero(const uint8_t *m, uint32_t at, uint32_t more) { return (v128){st_load_u32(m, at, more), 0, 0, 0}; }
ST_FN v128 st_v128_load64_zero(const uint8_t *m, uint32_t at, uint32_t more) { uint64_t x; memcpy(&x, m + (uint64_t)at + more, 8); return (v128)(st_u64){x, 0}; }
#define ST_LANES(bits) \
  ST_FN v128 st_v128_load##bits##_lane(const uint8_t *m, uint32_t at, uint32_t more, v128 v, int lane) { st_u##bits x = (st_u##bits)v; uint##bits##_t y; memcpy(&y, m + (uint64_t)at + more, sizeof y); x[lane] = y; return (v128)x; } \
  ST_FN void st_v128_store##bits##_lane(uint8_t *m, uint32_t at, uint32_t more, v128 v, int lane) { uint##bits##_t y = ((st_u##bits)v)[lane]; memcpy(m + (uint64_t)at + more, &y, sizeof y); }
ST_LANES(8) ST_LANES(16) ST_LANES(32) ST_LANES(64)

#define st_i8x16_shuffle(a, b, ...) ((v128)__builtin_shufflevector((st_u8)(a), (st_u8)(b), __VA_ARGS__))
ST_FN v128 st_i8x16_splat(uint32_t x) { uint8_t b = (uint8_t)x; return (v128)(st_u8){b, b, b, b, b, b, b, b, b, b, b, b, b, b, b, b}; }
ST_FN v128 st_i32x4_splat(uint32_t x) { return (v128){x, x, x, x}; }
ST_FN v128 st_f32x4_splat(float x) { return (v128)(st_f32){x, x, x, x}; }
ST_FN v128 st_f64x2_splat(double x) { return (v128)(st_f64){x, x}; }
ST_FN uint32_t st_i32x4_extract_lane(v128 v, int k) { return v[k]; }
ST_FN float st_f32x4_extract_lane(v128 v, int k) { return ((st_f32)v)[k]; }
ST_FN double st_f64x2_extract_lane(v128 v, int k) { return ((st_f64)v)[k]; }
ST_FN v128 st_i32x4_replace_lane(v128 v, uint32_t x, int k) { v[k] = x; return v; }
ST_FN v128 st_f32x4_replace_lane(v128 v, float x, int k) { st_f32 r = (st_f32)v; r[k] = x; return (v128)r; }
ST_FN v128 st_f64x2_replace_lane(v128 v, double x, int k) { st_f64 r = (st_f64)v; r[k] = x; return (v128)r; }

#define ST_OP2(name, as, expr) ST_FN v128 st_##name(v128 p, v128 q) { as a = (as)p, b = (as)q; (void)b; return (v128)(expr); }
#define ST_OP1(name, as, expr) ST_FN v128 st_##name(v128 p) { as a = (as)p; return (v128)(expr); }
ST_OP2(i8x16_le_u, st_u8, a <= b)
#define ST_COMPARE(shape, tail, as) ST_OP2(shape##_lt##tail, as, a < b) ST_OP2(shape##_gt##tail, as, a > b) ST_OP2(shape##_le##tail, as, a <= b) ST_OP2(shape##_ge##tail, as, a >= b)
ST_COMPARE(i32x4, _s, st_i32) ST_COMPARE(i32x4, _u, st_u32) ST_COMPARE(f32x4, , st_f32) ST_COMPARE(f64x2, , st_f64)
ST_OP2(i32x4_eq, st_i32, a == b) ST_OP2(i32x4_ne, st_i32, a != b)
ST_OP2(f32x4_eq, st_f32, a == b) ST_OP2(f32x4_ne, st_f32, a != b)
ST_OP2(f64x2_eq, st_f64, a == b) ST_OP2(f64x2_ne, st_f64, a != b)
ST_OP1(v128_not, st_u32, ~a) ST_OP2(v128_and, st_u32, a & b) ST_OP2(v128_andnot, st_u32, a & ~b) ST_OP2(v128_or, st_u32, a | b) ST_OP2(v128_xor, st_u32, a ^ b)
ST_FN v128 st_v128_bitselect(v128 a, v128 b, v128 mask) { return (a & mask) | (b & ~mask); }
ST_FN uint32_t st_v128_any_true(v128 v) {
#if defined(__x86_64__)
  return !_mm_testz_si128((__m128i)v, (__m128i)v);
#else
  return vmaxvq_u32((uint32x4_t)v) != 0;
#endif
}
#define ST_ARITH(shape, as) ST_OP2(shape##_add, as, a + b) ST_OP2(shape##_sub, as, a - b) ST_OP2(shape##_mul, as, a * b)
ST_ARITH(i32x4, st_u32) ST_ARITH(f32x4, st_f32) ST_ARITH(f64x2, st_f64)
ST_OP2(f32x4_div, st_f32, a / b) ST_OP2(f64x2_div, st_f64, a / b)
ST_OP1(i32x4_neg, st_u32, 0u - a)
ST_OP1(f32x4_neg, st_u32, a ^ 0x80000000u) ST_OP1(f32x4_abs, st_u32, a & 0x7fffffffu)
ST_OP1(f64x2_neg, st_u64, a ^ 0x8000000000000000ull) ST_OP1(f64x2_abs, st_u64, a & 0x7fffffffffffffffull)
ST_FN v128 st_i32x4_shl(v128 a, uint32_t n) { return a << (n & 31); }
ST_FN v128 st_i32x4_shr_u(v128 a, uint32_t n) { return a >> (n & 31); }
ST_FN v128 st_i32x4_shr_s(v128 a, uint32_t n) { return (v128)((st_i32)a >> (int32_t)(n & 31)); }
#define ST_HALF(v, type, at) ({ type h_; memcpy(&h_, (const char *)&(v) + (at), 8); h_; })
ST_FN v128 st_i16x8_extend_low_i8x16_s(v128 v) { return (v128)__builtin_convertvector(ST_HALF(v, st_half_i8, 0), st_i16); }
ST_FN v128 st_i16x8_extend_low_i8x16_u(v128 v) { return (v128)__builtin_convertvector(ST_HALF(v, st_half_u8, 0), st_u16); }
ST_FN v128 st_i32x4_extend_low_i16x8_s(v128 v) { return (v128)__builtin_convertvector(ST_HALF(v, st_half_i16, 0), st_i32); }
ST_FN v128 st_i32x4_extend_high_i16x8_s(v128 v) { return (v128)__builtin_convertvector(ST_HALF(v, st_half_i16, 8), st_i32); }
ST_FN v128 st_i32x4_extend_low_i16x8_u(v128 v) { return (v128)__builtin_convertvector(ST_HALF(v, st_half_u16, 0), st_u32); }
ST_FN v128 st_i32x4_extend_high_i16x8_u(v128 v) { return (v128)__builtin_convertvector(ST_HALF(v, st_half_u16, 8), st_u32); }
ST_FN v128 st_i64x2_extend_low_i32x4_s(v128 v) { return (v128)(st_i64){(int32_t)v[0], (int32_t)v[1]}; }
ST_FN v128 st_i64x2_extend_high_i32x4_s(v128 v) { return (v128)(st_i64){(int32_t)v[2], (int32_t)v[3]}; }
ST_FN v128 st_f32x4_convert_i32x4_s(v128 v) { return (v128)__builtin_convertvector((st_i32)v, st_f32); }
ST_FN v128 st_f32x4_convert_i32x4_u(v128 v) { return (v128)(st_f32){(float)v[0], (float)v[1], (float)v[2], (float)v[3]}; }
ST_FN v128 st_f64x2_convert_low_i32x4_s(v128 v) { return (v128)(st_f64){(double)(int32_t)v[0], (double)(int32_t)v[1]}; }
ST_FN v128 st_f64x2_convert_low_i32x4_u(v128 v) { return (v128)(st_f64){(double)v[0], (double)v[1]}; }
ST_FN v128 st_i32x4_trunc_sat_f32x4_u(v128 v) { st_f32 a = (st_f32)v; return (v128){st_u32_f32(a[0]), st_u32_f32(a[1]), st_u32_f32(a[2]), st_u32_f32(a[3])}; }
ST_FN v128 st_i32x4_trunc_sat_f64x2_u_zero(v128 v) { st_f64 a = (st_f64)v; return (v128){st_u32_f64(a[0]), st_u32_f64(a[1]), 0, 0}; }

#if defined(__x86_64__)
#define ST_P(v) ((__m128)(v))
#define ST_D(v) ((__m128d)(v))
ST_FN v128 st_f32x4_demote_f64x2_zero(v128 v) { return (v128)_mm_cvtpd_ps(ST_D(v)); }
ST_FN v128 st_f64x2_promote_low_f32x4(v128 v) { return (v128)_mm_cvtps_pd(ST_P(v)); }
#define ST_ROUND(name, how) ST_FN v128 st_f32x4_##name(v128 v) { return (v128)_mm_round_ps(ST_P(v), how); } ST_FN v128 st_f64x2_##name(v128 v) { return (v128)_mm_round_pd(ST_D(v), how); }
ST_ROUND(ceil, _MM_FROUND_TO_POS_INF | _MM_FROUND_NO_EXC)
ST_ROUND(floor, _MM_FROUND_TO_NEG_INF | _MM_FROUND_NO_EXC)
ST_ROUND(trunc, _MM_FROUND_TO_ZERO | _MM_FROUND_NO_EXC)
ST_ROUND(nearest, _MM_FROUND_TO_NEAREST_INT | _MM_FROUND_NO_EXC)
ST_FN v128 st_f32x4_sqrt(v128 v) { return (v128)_mm_sqrt_ps(ST_P(v)); }
ST_FN v128 st_f64x2_sqrt(v128 v) { return (v128)_mm_sqrt_pd(ST_D(v)); }
ST_FN v128 st_i32x4_abs(v128 v) { return (v128)_mm_abs_epi32((__m128i)v); }
ST_FN v128 st_i32x4_min_s(v128 a, v128 b) { return (v128)_mm_min_epi32((__m128i)a, (__m128i)b); }
ST_FN v128 st_i32x4_max_s(v128 a, v128 b) { return (v128)_mm_max_epi32((__m128i)a, (__m128i)b); }
ST_FN v128 st_i32x4_min_u(v128 a, v128 b) { return (v128)_mm_min_epu32((__m128i)a, (__m128i)b); }
ST_FN v128 st_i32x4_max_u(v128 a, v128 b) { return (v128)_mm_max_epu32((__m128i)a, (__m128i)b); }
/* x86's min and max give their second number when one isn't a number, or for two zeros. Both ways around and joined, "not a number" stays and -0 is under 0. */
#define ST_MINMAX(shape, sfx, T, S) \
  ST_FN v128 st_##shape##_min(v128 a, v128 b) { return (v128)_mm_or_##sfx(_mm_min_##sfx(T(a), T(b)), _mm_min_##sfx(T(b), T(a))); } \
  ST_FN v128 st_##shape##_max(v128 a, v128 b) { S r = _mm_max_##sfx(T(a), T(b)), x = _mm_xor_##sfx(r, _mm_max_##sfx(T(b), T(a))); return (v128)_mm_sub_##sfx(_mm_or_##sfx(r, x), x); }
ST_MINMAX(f32x4, ps, ST_P, __m128) ST_MINMAX(f64x2, pd, ST_D, __m128d)
ST_FN v128 st_i32x4_trunc_sat_f32x4_s(v128 v) {
  __m128 x = _mm_and_ps(ST_P(v), _mm_cmpord_ps(ST_P(v), ST_P(v)));
  return (v128)_mm_xor_si128(_mm_cvttps_epi32(x), _mm_castps_si128(_mm_cmpge_ps(x, _mm_set1_ps(2147483648.0f))));
}
ST_FN v128 st_i32x4_trunc_sat_f64x2_s_zero(v128 v) {
  __m128d x = _mm_and_pd(ST_D(v), _mm_cmpord_pd(ST_D(v), ST_D(v)));
  return (v128)_mm_cvttpd_epi32(_mm_min_pd(x, _mm_set1_pd(2147483647.0)));
}
#else
#define ST_P(v) ((float32x4_t)(v))
#define ST_D(v) ((float64x2_t)(v))
ST_FN v128 st_f32x4_demote_f64x2_zero(v128 v) { return (v128)vcombine_f32(vcvt_f32_f64(ST_D(v)), vdup_n_f32(0)); }
ST_FN v128 st_f64x2_promote_low_f32x4(v128 v) { return (v128)vcvt_f64_f32(vget_low_f32(ST_P(v))); }
#define ST_ROUND(name, how) ST_FN v128 st_f32x4_##name(v128 v) { return (v128)how##q_f32(ST_P(v)); } ST_FN v128 st_f64x2_##name(v128 v) { return (v128)how##q_f64(ST_D(v)); }
ST_ROUND(ceil, vrndp) ST_ROUND(floor, vrndm) ST_ROUND(trunc, vrnd) ST_ROUND(nearest, vrndn) ST_ROUND(sqrt, vsqrt)
ST_FN v128 st_i32x4_abs(v128 v) { return (v128)vabsq_s32((int32x4_t)v); }
ST_FN v128 st_i32x4_min_s(v128 a, v128 b) { return (v128)vminq_s32((int32x4_t)a, (int32x4_t)b); }
ST_FN v128 st_i32x4_max_s(v128 a, v128 b) { return (v128)vmaxq_s32((int32x4_t)a, (int32x4_t)b); }
ST_FN v128 st_i32x4_min_u(v128 a, v128 b) { return (v128)vminq_u32((uint32x4_t)a, (uint32x4_t)b); }
ST_FN v128 st_i32x4_max_u(v128 a, v128 b) { return (v128)vmaxq_u32((uint32x4_t)a, (uint32x4_t)b); }
#define ST_MINMAX(shape, sfx, T) ST_FN v128 st_##shape##_min(v128 a, v128 b) { return (v128)vminq_##sfx(T(a), T(b)); } ST_FN v128 st_##shape##_max(v128 a, v128 b) { return (v128)vmaxq_##sfx(T(a), T(b)); }
ST_MINMAX(f32x4, f32, ST_P) ST_MINMAX(f64x2, f64, ST_D)
ST_FN v128 st_i32x4_trunc_sat_f32x4_s(v128 v) { return (v128)vcvtq_s32_f32(ST_P(v)); }
ST_FN v128 st_i32x4_trunc_sat_f64x2_s_zero(v128 v) { return (v128)vcombine_s32(vqmovn_s64(vcvtq_s64_f64(ST_D(v))), vdup_n_s32(0)); }
#endif

/* ── One number at a time, by the same rules ───────────────────────────── */

ST_FN float st_f32_min(float a, float b) { return st_f32x4_extract_lane(st_f32x4_min((v128)(st_f32){a}, (v128)(st_f32){b}), 0); }
ST_FN float st_f32_max(float a, float b) { return st_f32x4_extract_lane(st_f32x4_max((v128)(st_f32){a}, (v128)(st_f32){b}), 0); }
ST_FN double st_f64_min(double a, double b) { return st_f64x2_extract_lane(st_f64x2_min((v128)(st_f64){a}, (v128)(st_f64){b}), 0); }
ST_FN double st_f64_max(double a, double b) { return st_f64x2_extract_lane(st_f64x2_max((v128)(st_f64){a}, (v128)(st_f64){b}), 0); }
/* Math.round: halves go up, and what rounds to zero from below is -0. */
ST_FN double st_f64_round(double x) { double f = __builtin_floor(x); return __builtin_copysign(x - f >= 0.5 ? f + 1 : f, x); }
ST_FN float st_f32_round(float x) { float f = __builtin_floorf(x); return __builtin_copysignf(x - f >= 0.5f ? f + 1 : f, x); }

#endif
