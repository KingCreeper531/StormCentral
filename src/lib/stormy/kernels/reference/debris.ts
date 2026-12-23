/** Only for tests: the probability of debris at one gate as it was in plain TypeScript, before Stormy. tds.ts explains it. */

/** 0 at or below a, 1 at or above b, linear between. */
const ramp = (x: number, a: number, b: number) => (x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a));

/** 0 outside (a, d), 1 on [b, c], linear on the sides. */
const trapezoid = (x: number, a: number, b: number, c: number, d: number) => (x <= a || x >= d ? 0 : x < b ? (x - a) / (b - a) : x <= c ? 1 : (d - x) / (d - c));

const PTDS_WEIGHTS = { ref: 0.3, cc: 0.4, zdr: 0.2, nrot: 0.06, sw: 0.04 } as const;

/** How debris-like each input is, 0–1. Spectrum width in m/s. */
const MEMBERSHIP = {
  ref: (dbz: number) => ramp(dbz, 25, 35),
  cc: (cc: number) => trapezoid(cc, 0, 0.2, 0.85, 0.92),
  zdr: (db: number) => trapezoid(db, -3.5, -2.0, 1.5, 2.5),
  nrot: (n: number) => ramp(Math.abs(n), 0.5, 1.5),
  sw: (ms: number) => ramp(ms, 4, 8),
} as const;

/** PTDS (%) at one gate; NaN without reflectivity, CC or ZDR. Missing NROT or spectrum width counts as 0. */
export function ptdsAt(dbz: number, cc: number, zdr: number, nrot = NaN, swMs = NaN): number {
  if (dbz !== dbz || cc !== cc || zdr !== zdr) return NaN;
  const W = PTDS_WEIGHTS;
  const M = MEMBERSHIP;
  let p = W.ref * M.ref(dbz) + W.cc * M.cc(cc) + W.zdr * M.zdr(zdr);
  if (nrot === nrot) p += W.nrot * M.nrot(nrot);
  if (swMs === swMs) p += W.sw * M.sw(swMs);
  return 100 * p;
}
