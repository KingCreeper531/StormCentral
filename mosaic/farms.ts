import { DIRECTIONS } from "./area";
import { DIRS, KMS, strongestNear } from "./likely";
import { PER_KM, QUARTERS, type Judged } from "./rain";
import { BEAMS } from "./tables";

/**
 * Wind farms look like small, very strong storms that never move: turning blades give 45 to 75 dBZ, rain or no rain.
 * What gives them away is the next beam up. It passes over them, while a storm goes on for kilometres above the
 * ground: in 1,300 strong echoes over such places in dry weather the next beam was weaker by 20 dB and more in 99 of
 * 100, in storms it is about 5 dB.
 *
 * So over places that often echo (tables.ts), and wherever strong echo is of anything but rain, hail or snow and has
 * nothing above it, no more is shown than the next beam and the rain around allow. Light rain over a wind farm stays
 * light rain, and a storm that goes over one stays a storm.
 */
/**
 * With 30 dBZ and more in this share of the random scans, percent, it's the place: rain that strong falls a few percent
 * of the time. How often there is any echo says nothing, close to a radar that's most of the time.
 */
const OFTEN = 10;
/** Its surroundings are only asked where that is rarer. */
const SELDOM = 6;
/** Close to a radar its next beam sees the same farm. */
const SAME_FARM = { often: 40, km: 25 };
/**
 * What may be a farm the tables don't know: on humid mornings the beam bends down to the ground and finds one 125 km
 * away. From this strength on, dBZ, with a next beam so much weaker, dB, and drops this little alike.
 */
const STRONG = 20;
const WEAKER = 20;
const UNLIKE = 0.85;
/** A storm this strong with this much less above it, dB, needn't be so unlike: with rain around the farm its drops look more alike. In rain it's 0.97 and more. */
const NOTHING_ABOVE = { strong: 42, weaker: 35, unlike: 0.95 };
/** Where the next beam finds this much within a kilometre, dBZ, it's a storm, with hail or a tornado's debris in it, and no farm the tables don't know. */
const STORM_ABOVE = 40;
/** With less than this share of rain and snow among the radar's classes within 12 km there's no rain to show at all. */
const SOME_RAIN = 0.1;
/** Unless it goes on above like a storm: this strong there, under a top this high (thousands of feet), and not much weaker. */
const GOES_ON = { above: 25, top: 18 };
/** So much more than the next beam or the surroundings is still believed, dB. */
const MARGIN = 8;
/** Never less than this: weak echo does no harm. */
const HARMLESS = 10;
/** The surroundings, km to each side. */
const AROUND = 5;

export function withoutFarms({ dbz, beam, evidence: x }: Judged): Float32Array {
  const lowest = BEAMS.indexOf("N0B");
  const above = x.m1Up;
  const aboveNear = (i: number) => (above ? strongestNear(above, i) : -99);
  const echo = (i: number) => Math.max(x.v![i]!, x.m1![i]!);
  const unsupported = (i: number, strongest = echo(i)) => above != null && strongest - above[i]! >= WEAKER;
  const dry = (i: number) => x.rain12 != null && x.rain12[i]! + x.ice12![i]! < SOME_RAIN;
  const alike = (i: number) => x.cc4?.[i] ?? 1;
  const strange = (i: number, strongest: number) =>
    strongest >= STRONG && unsupported(i, strongest) && aboveNear(i) < STORM_ABOVE && (dry(i) || alike(i) < UNLIKE || (strongest >= NOTHING_ABOVE.strong && alike(i) < NOTHING_ABOVE.unlike && strongest - aboveNear(i) >= NOTHING_ABOVE.weaker));
  let out: Float32Array | null = null;
  const around: number[] = [];
  for (let a = 0; a < DIRS; a++) {
    for (let k = 0; k < KMS; k++) {
      const i = a * KMS + k;
      if (beam[2 * a * KMS + k] !== lowest) continue;
      const known = x.strong![i]! >= OFTEN;
      let strongest = -99;
      for (let d = 2 * a; d < 2 * a + 2; d++) for (let q = 0; q < PER_KM; q++) strongest = Math.max(strongest, dbz[d * QUARTERS + k * PER_KM + q]!);
      if (strongest < -90) continue;
      strongest = Math.max(strongest, x.m1![i]!);
      if (!(known || strange(i, strongest))) continue;
      const set = (change: (v: number) => number) => {
        out ??= dbz.slice();
        for (let d = 2 * a; d < 2 * a + 2; d++) {
          const o = (d % DIRECTIONS) * QUARTERS + k * PER_KM;
          for (let q = o; q < o + PER_KM; q++) out[q] = change(out[q]!);
        }
      };
      const next = aboveNear(i);
      const goesOn = next >= GOES_ON.above && (x.topx4?.[i] ?? 0) >= GOES_ON.top && strongest - next < WEAKER;
      if (unsupported(i, strongest) && dry(i) && !goesOn) {
        set(() => -99);
        continue;
      }
      if (strongest <= HARMLESS) continue;
      // The rain around: only what the next beam sees as well, or a farm's edge would speak for its middle.
      around.length = 0;
      const side = Math.min(30, Math.round(AROUND / (((k + 0.5) * Math.PI) / 180)));
      const every = Math.max(1, Math.round(side / AROUND));
      for (let da = -side; da <= side; da += every) {
        for (let dk = -AROUND; dk <= AROUND; dk++) {
          if (k + dk < 0 || k + dk >= KMS) continue;
          const j = ((a + da + DIRS) % DIRS) * KMS + k + dk;
          if (x.strong![j]! < SELDOM && !unsupported(j)) around.push(x.m1![j]!);
        }
      }
      around.sort((p, q) => p - q);
      const near = around.length >= 8 ? around[Math.floor(around.length * 0.75)]! : null;
      const trusted = near == null || k >= SAME_FARM.km || x.oftenAbove![i]! < SAME_FARM.often;
      const seen = trusted ? next : -99;
      // Nobody to ask: it stays as it is.
      if (near == null && seen <= -99) continue;
      const most = Math.max(HARMLESS, seen + MARGIN, (near ?? -99) + MARGIN);
      if (strongest > most) set((v) => (v > most ? most : v));
    }
  }
  return out ?? dbz;
}
